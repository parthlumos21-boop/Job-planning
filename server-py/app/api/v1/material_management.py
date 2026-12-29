from datetime import datetime, timezone
from decimal import Decimal
import hashlib
import io
import json
import re
import uuid
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from pydantic import BaseModel, Field
from sqlalchemy import and_, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db, require_admin
from app.models import Job
from app.models.warehouse import (
    JobBom,
    Material,
    MaterialActivityLog,
    MaterialAllocation,
    MaterialImport,
    MaterialTransaction,
    PurchaseRequirement,
    Warehouse,
    WarehouseInventory,
    WarehouseTransfer,
)
from app.schemas import UserPayload

router = APIRouter(prefix="/material-management", tags=["Material Management"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _to_float(val: Any) -> float:
    if val is None:
        return 0.0
    try:
        return float(Decimal(str(val)))
    except Exception:
        return 0.0


def _norm(val: Any) -> str:
    return re.sub(r"\s+", " ", str(val or "").strip()).lower()


def _generate_sku(name: str, existing_skus: set[str]) -> str:
    slug = re.sub(r"[^A-Z0-9]+", "", (name or "MAT").upper())[:6] or "MAT"
    for _ in range(25):
        candidate = f"MAT-{slug}-{uuid.uuid4().hex[:4].upper()}"
        if candidate.upper() not in existing_skus:
            existing_skus.add(candidate.upper())
            return candidate
    fallback = f"MAT-{uuid.uuid4().hex[:8].upper()}"
    existing_skus.add(fallback.upper())
    return fallback


async def _log_activity(
    db: AsyncSession,
    *,
    event_type: str,
    description: str,
    user: UserPayload,
    entity_type: str = "",
    entity_id: Optional[int] = None,
    job_number: str = "",
    panel_type: str = "",
    warehouse_id: Optional[int] = None,
    material_id: Optional[int] = None,
    quantity: Optional[Decimal] = None,
    metadata: Optional[dict] = None,
):
    db.add(
        MaterialActivityLog(
            event_type=event_type,
            entity_type=entity_type,
            entity_id=entity_id,
            job_number=job_number or "",
            panel_type=panel_type or "",
            warehouse_id=warehouse_id,
            material_id=material_id,
            quantity=quantity,
            description=description,
            actor_user_id=user.id,
            actor_name=user.name or user.username,
            metadata_json=metadata or {},
        )
    )


def _compute_file_hash(file_name: str, rows: list[dict], client_hash: Optional[str] = None) -> str:
    if client_hash and len(client_hash.strip()) == 64:
        return client_hash.strip().lower()
    canonical = json.dumps(
        {
            "fileName": file_name.strip().lower(),
            "rows": [
                {
                    "code": _norm(r.get("materialCode")),
                    "name": _norm(r.get("materialName")),
                    "spec": _norm(r.get("specification")),
                    "qty": str(r.get("requiredQty", "")),
                    "panel": _norm(r.get("panelType")),
                    "job": _norm(r.get("jobNumber")),
                }
                for r in rows
            ],
        },
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class BomImportRowIn(BaseModel):
    materialCode: str = ""
    materialName: str = ""
    category: str = "Others"
    specification: str = ""
    unit: str = "pcs"
    requiredQty: Any = 0
    panelType: str = ""
    jobNumber: str = ""
    skip: bool = False


class BomPreviewRequest(BaseModel):
    fileName: str = Field(..., min_length=1, max_length=255)
    fileHash: Optional[str] = None
    jobNumber: str = ""
    panelType: str = "GENERAL"
    warehouseId: Optional[int] = None
    rows: List[BomImportRowIn] = Field(default_factory=list)


class PreviewRowsUpdateRequest(BaseModel):
    jobNumber: Optional[str] = None
    panelType: Optional[str] = None
    warehouseId: Optional[int] = None
    rows: List[BomImportRowIn] = Field(default_factory=list)


class ApproveReserveRequest(BaseModel):
    jobNumber: Optional[str] = None
    panelType: Optional[str] = None
    warehouseId: Optional[int] = None
    allowIncremental: bool = False


# ---------------------------------------------------------------------------
# Internal Validation Helper
# ---------------------------------------------------------------------------

async def _validate_and_enrich_rows(
    db: AsyncSession,
    rows: List[BomImportRowIn],
    default_job_no: str,
    default_panel_type: str,
    warehouse_id: Optional[int],
) -> tuple[list[dict], dict]:
    materials = (await db.execute(select(Material).where(Material.is_active.is_(True)))).scalars().all()
    by_sku = {_norm(m.sku): m for m in materials if m.sku}
    by_name_spec = {(_norm(m.name), _norm(m.specification)): m for m in materials if m.name}
    by_name = {_norm(m.name): m for m in materials if m.name}

    inv_map: dict[int, WarehouseInventory] = {}
    if warehouse_id:
        invs = (
            await db.execute(
                select(WarehouseInventory).where(WarehouseInventory.warehouse_id == warehouse_id)
            )
        ).scalars().all()
        inv_map = {inv.material_id: inv for inv in invs}

    seen_codes: set[str] = set()
    seen_name_panel: set[tuple[str, str]] = set()
    enriched: list[dict] = []
    counts = {"total": 0, "existing": 0, "new": 0, "duplicate": 0, "invalid": 0, "skipped": 0}

    for idx, r in enumerate(rows, start=1):
        code = str(r.materialCode or "").strip()
        name = str(r.materialName or "").strip()
        spec = str(r.specification or "").strip()
        cat = str(r.category or "Others").strip() or "Others"
        unit = str(r.unit or "pcs").strip() or "pcs"
        panel = str(r.panelType or default_panel_type or "GENERAL").strip() or "GENERAL"
        job_no = str(r.jobNumber or default_job_no or "").strip()

        errors: list[str] = []
        qty_val = Decimal("0")
        try:
            raw_qty = r.requiredQty if r.requiredQty is not None else "0"
            cleaned_qty = re.sub(r"[^0-9.\-]", "", str(raw_qty))
            qty_val = Decimal(cleaned_qty or "0")
        except Exception:
            errors.append("Invalid quantity")

        if not name:
            errors.append("Missing material name")
        if qty_val <= 0:
            errors.append("Quantity must be > 0")

        is_dup = False
        if not r.skip:
            code_key = _norm(code)
            name_panel_key = (_norm(name), _norm(panel))
            if code_key and code_key in seen_codes:
                is_dup = True
            elif name and name_panel_key in seen_name_panel:
                is_dup = True
            if code_key:
                seen_codes.add(code_key)
            if name:
                seen_name_panel.add(name_panel_key)

        matched: Optional[Material] = None
        if code and _norm(code) in by_sku:
            matched = by_sku[_norm(code)]
        elif name and (_norm(name), _norm(spec)) in by_name_spec:
            matched = by_name_spec[(_norm(name), _norm(spec))]
        elif name and _norm(name) in by_name:
            matched = by_name[_norm(name)]

        available = Decimal("0")
        if matched and matched.id in inv_map:
            inv = inv_map[matched.id]
            available = max(
                Decimal("0"),
                Decimal(str(inv.quantity))
                - Decimal(str(inv.reserved_quantity))
                - Decimal(str(inv.blocked_quantity)),
            )

        if r.skip:
            row_status = "SKIPPED"
            counts["skipped"] += 1
        elif errors:
            row_status = "INVALID"
            counts["invalid"] += 1
        elif is_dup:
            row_status = "DUPLICATE"
            errors.append("Duplicate row in file")
            counts["duplicate"] += 1
        elif matched:
            row_status = "EXISTING"
            counts["existing"] += 1
        else:
            row_status = "NEW"
            counts["new"] += 1

        will_reserve = Decimal("0")
        shortage = Decimal("0")
        if row_status in ("EXISTING", "NEW"):
            will_reserve = min(qty_val, available)
            shortage = max(Decimal("0"), qty_val - will_reserve)

        counts["total"] += 1
        enriched.append(
            {
                "rowNo": idx,
                "materialCode": code or (matched.sku if matched else ""),
                "materialName": name or (matched.name if matched else ""),
                "matchedMaterialId": matched.id if matched else None,
                "category": cat if cat != "Others" or not matched else (matched.category or "Others"),
                "specification": spec or (matched.specification if matched else ""),
                "unit": unit if unit != "pcs" or not matched else (matched.unit or "pcs"),
                "requiredQty": _to_float(qty_val),
                "availableStock": _to_float(available),
                "willReserveQty": _to_float(will_reserve),
                "shortageQty": _to_float(shortage),
                "panelType": panel,
                "jobNumber": job_no,
                "status": row_status,
                "errors": errors,
                "skip": bool(r.skip),
            }
        )

    return enriched, counts


# ---------------------------------------------------------------------------
# 1. Dashboard Summary, Warehouse Stock Overview & Recent Activities
# ---------------------------------------------------------------------------

@router.get("/dashboard")
async def get_dashboard(
    eventType: str = Query(default="ALL"),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    total_materials = (
        await db.execute(select(func.count(Material.id)).where(Material.is_active.is_(True)))
    ).scalar() or 0

    total_warehouses = (
        await db.execute(select(func.count(Warehouse.id)).where(Warehouse.is_active.is_(True)))
    ).scalar() or 0

    total_reserved = (
        await db.execute(select(func.coalesce(func.sum(WarehouseInventory.reserved_quantity), 0)))
    ).scalar() or 0

    shortage_qty = (
        await db.execute(
            select(func.coalesce(func.sum(PurchaseRequirement.shortage_qty), 0)).where(
                PurchaseRequirement.status == "PENDING"
            )
        )
    ).scalar() or 0

    shortage_items = (
        await db.execute(
            select(func.count(PurchaseRequirement.id)).where(PurchaseRequirement.status == "PENDING")
        )
    ).scalar() or 0

    # Warehouse Stock Overview
    wh_rows = (
        await db.execute(
            select(
                Warehouse.id,
                Warehouse.name,
                Warehouse.code,
                Warehouse.city,
                func.coalesce(func.sum(WarehouseInventory.quantity), 0).label("total_stock"),
                func.coalesce(func.sum(WarehouseInventory.reserved_quantity), 0).label("reserved_stock"),
                func.coalesce(func.sum(WarehouseInventory.blocked_quantity), 0).label("blocked_stock"),
                func.coalesce(func.sum(WarehouseInventory.in_transit_quantity), 0).label("in_transit_stock"),
            )
            .outerjoin(WarehouseInventory, WarehouseInventory.warehouse_id == Warehouse.id)
            .where(Warehouse.is_active.is_(True))
            .group_by(Warehouse.id)
            .order_by(Warehouse.id.asc())
        )
    ).all()

    warehouse_overview = []
    for w in wh_rows:
        tot = Decimal(str(w.total_stock or 0))
        res = Decimal(str(w.reserved_stock or 0))
        blk = Decimal(str(w.blocked_stock or 0))
        avail = max(Decimal("0"), tot - res - blk)
        warehouse_overview.append(
            {
                "warehouseId": w.id,
                "warehouseName": w.name,
                "warehouseCode": w.code,
                "city": w.city or "",
                "totalStock": _to_float(tot),
                "reservedStock": _to_float(res),
                "availableStock": _to_float(avail),
                "inTransitStock": _to_float(w.in_transit_stock),
            }
        )

    # Recent Activities
    act_q = select(MaterialActivityLog).order_by(desc(MaterialActivityLog.created_at)).limit(40)
    if eventType and eventType.upper() != "ALL":
        act_q = (
            select(MaterialActivityLog)
            .where(MaterialActivityLog.event_type == eventType.upper())
            .order_by(desc(MaterialActivityLog.created_at))
            .limit(40)
        )
    acts = (await db.execute(act_q)).scalars().all()

    activities = [
        {
            "id": a.id,
            "eventType": a.event_type,
            "entityType": a.entity_type,
            "entityId": a.entity_id,
            "jobNumber": a.job_number,
            "panelType": a.panel_type,
            "quantity": _to_float(a.quantity) if a.quantity is not None else None,
            "description": a.description,
            "actorName": a.actor_name,
            "createdAt": a.created_at.isoformat() if a.created_at else None,
        }
        for a in acts
    ]

    return {
        "kpis": {
            "totalMaterials": int(total_materials),
            "totalReserved": _to_float(total_reserved),
            "materialShortage": _to_float(shortage_qty),
            "shortageItemCount": int(shortage_items),
            "totalWarehouses": int(total_warehouses),
        },
        "warehouseOverview": warehouse_overview,
        "recentActivities": activities,
    }


# ---------------------------------------------------------------------------
# 2. Download Excel Template
# ---------------------------------------------------------------------------

@router.get("/template")
async def download_bom_template():
    wb = Workbook()
    ws = wb.active
    ws.title = "BOM Import Template"
    headers = [
        "Material Code",
        "Material Name",
        "Category",
        "Specification",
        "Unit",
        "Required Qty",
        "Panel Type",
        "Job No",
    ]
    ws.append(headers)
    ws.append(["MCB-32A-TP", "MCB 32A Triple Pole", "Switchgear", "415V 10kA C-Curve", "pcs", 12, "PCC Panel", "JOB-101"])
    ws.append(["BUS-CU-60X10", "Copper Busbar 60x10mm", "Busbar", "Electrolytic Copper 99.9%", "mtr", 25, "PCC Panel", "JOB-101"])
    ws.append(["", "Control Wire 1.5sqmm", "Wiring", "FRLS PVC Insulated Black", "mtr", 100, "MCC Panel", "JOB-101"])

    for col in ws.columns:
        max_len = max(len(str(c.value or "")) for c in col)
        ws.column_dimensions[col[0].column_letter].width = max(14, min(max_len + 4, 34))

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Swati_BOM_Import_Template.xlsx"'},
    )


# ---------------------------------------------------------------------------
# 3. Preview & Edit BOM Import (Duplicate Guard + Auto Match)
# ---------------------------------------------------------------------------

@router.post("/import/preview")
async def preview_bom_import(
    payload: BomPreviewRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    if not payload.rows:
        raise HTTPException(status_code=400, detail="Excel file contains no rows.")

    file_hash = _compute_file_hash(
        payload.fileName,
        [r.model_dump() for r in payload.rows],
        payload.fileHash,
    )

    dup_import = (
        await db.execute(
            select(MaterialImport).where(
                and_(
                    MaterialImport.file_hash == file_hash,
                    MaterialImport.status == "APPROVED",
                )
            )
        )
    ).scalars().first()
    if dup_import:
        approved_str = dup_import.approved_at.strftime("%Y-%m-%d %H:%M") if dup_import.approved_at else "earlier"
        raise HTTPException(
            status_code=409,
            detail=f"Duplicate import blocked: '{dup_import.file_name}' (Import #{dup_import.id}) with identical content was already approved on {approved_str}.",
        )

    job_id = None
    job_no = (payload.jobNumber or "").strip()
    if job_no:
        job = (await db.execute(select(Job).where(func.lower(Job.job_no) == job_no.lower()))).scalars().first()
        if job:
            job_id = job.id
            job_no = job.job_no

    wh_id = payload.warehouseId
    if wh_id:
        wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
        if not wh:
            raise HTTPException(status_code=404, detail="Selected warehouse not found.")

    enriched, counts = await _validate_and_enrich_rows(
        db, payload.rows, job_no, payload.panelType or "GENERAL", wh_id
    )

    imp = MaterialImport(
        file_name=payload.fileName.strip(),
        file_hash=file_hash,
        import_type="BOM",
        job_id=job_id,
        job_number=job_no,
        panel_type=(payload.panelType or "GENERAL").strip(),
        warehouse_id=wh_id,
        status="PREVIEW",
        total_rows=counts["total"],
        success_rows=counts["existing"] + counts["new"],
        failed_rows=counts["invalid"] + counts["duplicate"],
        preview_json=enriched,
        failed_rows_json=[r for r in enriched if r["status"] in ("INVALID", "DUPLICATE")],
        uploaded_by_user_id=user.id,
        uploaded_by_name=user.name or user.username,
    )
    db.add(imp)
    await db.flush()

    await _log_activity(
        db,
        event_type="EXCEL_UPLOADED",
        entity_type="material_import",
        entity_id=imp.id,
        job_number=job_no,
        panel_type=imp.panel_type,
        warehouse_id=wh_id,
        quantity=Decimal(str(counts["total"])),
        description=f"Uploaded BOM '{imp.file_name}' ({counts['total']} rows: {counts['existing']} existing, {counts['new']} new, {counts['duplicate']} duplicate, {counts['invalid']} invalid).",
        user=user,
    )
    await db.commit()
    await db.refresh(imp)

    return {
        "importId": imp.id,
        "fileName": imp.file_name,
        "fileHash": imp.file_hash,
        "jobNumber": imp.job_number,
        "panelType": imp.panel_type,
        "warehouseId": imp.warehouse_id,
        "status": imp.status,
        "counts": counts,
        "rows": enriched,
    }


@router.put("/import/{import_id}/preview-rows")
async def update_preview_rows(
    import_id: int,
    payload: PreviewRowsUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    imp = (await db.execute(select(MaterialImport).where(MaterialImport.id == import_id))).scalars().first()
    if not imp:
        raise HTTPException(status_code=404, detail="Import record not found.")
    if imp.status != "PREVIEW":
        raise HTTPException(status_code=400, detail=f"Cannot edit import with status '{imp.status}'.")

    job_no = (payload.jobNumber if payload.jobNumber is not None else imp.job_number or "").strip()
    panel = (payload.panelType if payload.panelType is not None else imp.panel_type or "GENERAL").strip() or "GENERAL"
    wh_id = payload.warehouseId if payload.warehouseId is not None else imp.warehouse_id

    job_id = imp.job_id
    if job_no:
        job = (await db.execute(select(Job).where(func.lower(Job.job_no) == job_no.lower()))).scalars().first()
        job_id = job.id if job else None

    enriched, counts = await _validate_and_enrich_rows(db, payload.rows, job_no, panel, wh_id)

    imp.job_id = job_id
    imp.job_number = job_no
    imp.panel_type = panel
    imp.warehouse_id = wh_id
    imp.total_rows = counts["total"]
    imp.success_rows = counts["existing"] + counts["new"]
    imp.failed_rows = counts["invalid"] + counts["duplicate"]
    imp.preview_json = enriched
    imp.failed_rows_json = [r for r in enriched if r["status"] in ("INVALID", "DUPLICATE")]
    await db.commit()

    return {
        "importId": imp.id,
        "jobNumber": imp.job_number,
        "panelType": imp.panel_type,
        "warehouseId": imp.warehouse_id,
        "status": imp.status,
        "counts": counts,
        "rows": enriched,
    }


# ---------------------------------------------------------------------------
# 4. Approve Import -> Auto Material Creation + Atomic Reservation
# ---------------------------------------------------------------------------

@router.post("/import/{import_id}/approve-reserve")
async def approve_and_reserve(
    import_id: int,
    payload: ApproveReserveRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    imp = (
        await db.execute(
            select(MaterialImport).where(MaterialImport.id == import_id).with_for_update()
        )
    ).scalars().first()
    if not imp:
        raise HTTPException(status_code=404, detail="Import record not found.")
    if imp.status != "PREVIEW":
        raise HTTPException(status_code=409, detail=f"Import #{import_id} is already '{imp.status}'.")

    wh_id = payload.warehouseId or imp.warehouse_id
    if not wh_id:
        raise HTTPException(status_code=400, detail="Please select a warehouse before approving.")
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Selected warehouse not found.")

    job_no = (payload.jobNumber if payload.jobNumber is not None else imp.job_number or "").strip()
    panel_default = (payload.panelType if payload.panelType is not None else imp.panel_type or "GENERAL").strip() or "GENERAL"

    job = None
    if job_no:
        job = (await db.execute(select(Job).where(func.lower(Job.job_no) == job_no.lower()))).scalars().first()
    job_id = job.id if job else None

    rows = [r for r in (imp.preview_json or []) if not r.get("skip")]
    if not rows:
        raise HTTPException(status_code=400, detail="No active rows to approve.")

    blocking = [r for r in rows if r.get("status") in ("INVALID", "DUPLICATE")]
    if blocking:
        raise HTTPException(
            status_code=400,
            detail=f"Please fix or skip {len(blocking)} invalid/duplicate row(s) before approving.",
        )

    all_skus_res = (await db.execute(select(Material.sku))).scalars().all()
    existing_skus = {str(s).upper() for s in all_skus_res if s}

    actor = user.name or user.username
    now = datetime.now(timezone.utc)
    created_materials = 0
    reserved_count = 0
    shortage_count = 0
    skipped_existing_res: list[str] = []
    summary_items: list[dict] = []

    for r in rows:
        req_qty = Decimal(str(r.get("requiredQty") or 0))
        if req_qty <= 0:
            continue
        code = str(r.get("materialCode") or "").strip()
        name = str(r.get("materialName") or "").strip()
        spec = str(r.get("specification") or "").strip()
        cat = str(r.get("category") or "Others").strip() or "Others"
        unit = str(r.get("unit") or "pcs").strip() or "pcs"
        row_panel = str(r.get("panelType") or panel_default).strip() or "GENERAL"
        row_job_no = str(r.get("jobNumber") or job_no).strip()

        mat = None
        if r.get("matchedMaterialId"):
            mat = (await db.execute(select(Material).where(Material.id == r["matchedMaterialId"]))).scalars().first()
        if not mat and code:
            mat = (await db.execute(select(Material).where(func.lower(Material.sku) == code.lower()))).scalars().first()
        if not mat and name:
            mat = (
                await db.execute(
                    select(Material).where(
                        and_(
                            func.lower(Material.name) == name.lower(),
                            func.lower(func.coalesce(Material.specification, "")) == spec.lower(),
                        )
                    )
                )
            ).scalars().first()

        # Auto-create new material master if validated & missing
        if not mat:
            sku_to_use = code if (code and code.upper() not in existing_skus) else _generate_sku(name, existing_skus)
            existing_skus.add(sku_to_use.upper())
            mat = Material(
                sku=sku_to_use,
                name=name,
                category=cat,
                specification=spec,
                unit=unit,
                minimum_stock=Decimal("0"),
                reorder_quantity=Decimal("0"),
                description=f"Auto-created from BOM import #{imp.id}" + (f" | JOB:{row_job_no}" if row_job_no else ""),
                is_active=True,
            )
            db.add(mat)
            await db.flush()
            created_materials += 1
            await _log_activity(
                db,
                event_type="MATERIAL_CREATED",
                entity_type="material",
                entity_id=mat.id,
                job_number=row_job_no,
                panel_type=row_panel,
                warehouse_id=wh.id,
                material_id=mat.id,
                description=f"Created material {mat.sku} — {mat.name} ({mat.unit}).",
                user=user,
            )

        # Upsert JobBom when job exists in jobs table
        if job_id:
            existing_bom = (
                await db.execute(
                    select(JobBom).where(
                        and_(
                            JobBom.job_id == job_id,
                            JobBom.panel_type == row_panel,
                            JobBom.material_id == mat.id,
                        )
                    )
                )
            ).scalars().first()
            if existing_bom:
                existing_bom.required_qty = Decimal(str(existing_bom.required_qty)) + req_qty
                existing_bom.status = "APPROVED"
            else:
                db.add(
                    JobBom(
                        job_id=job_id,
                        job_number=row_job_no,
                        panel_type=row_panel,
                        material_id=mat.id,
                        required_qty=req_qty,
                        source_file_name=imp.file_name,
                        uploaded_by=actor,
                        status="APPROVED",
                    )
                )

        # Check existing active reservation (never silently overwrite!)
        existing_alloc = (
            await db.execute(
                select(MaterialAllocation).where(
                    and_(
                        MaterialAllocation.job_number == row_job_no,
                        MaterialAllocation.panel_type == row_panel,
                        MaterialAllocation.warehouse_id == wh.id,
                        MaterialAllocation.material_id == mat.id,
                        MaterialAllocation.reservation_status != "RELEASED",
                    )
                )
            )
        ).scalars().first()

        if existing_alloc and not payload.allowIncremental:
            skipped_existing_res.append(f"{mat.sku} ({row_job_no} / {row_panel})")
            summary_items.append(
                {
                    "materialCode": mat.sku,
                    "materialName": mat.name,
                    "specification": mat.specification or "",
                    "requiredQty": _to_float(req_qty),
                    "availableStock": 0.0,
                    "reservedQty": _to_float(existing_alloc.allocated_qty),
                    "shortageQty": _to_float(existing_alloc.shortage_qty),
                    "reservationStatus": "EXISTING_PROTECTED",
                    "panelType": row_panel,
                    "jobNumber": row_job_no,
                }
            )
            continue

        # Lock inventory row to prevent race conditions / over-reservation
        inv = (
            await db.execute(
                select(WarehouseInventory)
                .where(
                    and_(
                        WarehouseInventory.warehouse_id == wh.id,
                        WarehouseInventory.material_id == mat.id,
                    )
                )
                .with_for_update()
            )
        ).scalars().first()

        if not inv:
            inv = WarehouseInventory(
                warehouse_id=wh.id,
                material_id=mat.id,
                quantity=Decimal("0"),
                reserved_quantity=Decimal("0"),
                blocked_quantity=Decimal("0"),
                in_transit_quantity=Decimal("0"),
            )
            db.add(inv)
            await db.flush()

        available = max(
            Decimal("0"),
            Decimal(str(inv.quantity))
            - Decimal(str(inv.reserved_quantity))
            - Decimal(str(inv.blocked_quantity)),
        )
        to_reserve = min(req_qty, available)
        shortage = max(Decimal("0"), req_qty - to_reserve)

        if to_reserve > 0:
            inv.reserved_quantity = Decimal(str(inv.reserved_quantity)) + to_reserve
            inv.last_movement_at = now
            reserved_count += 1

        if shortage == 0:
            res_status = "RESERVED"
        elif to_reserve > 0:
            res_status = "PARTIAL"
        else:
            res_status = "SHORTAGE"

        alloc = MaterialAllocation(
            job_id=job_id,
            job_number=row_job_no or "UNASSIGNED",
            project_name=job.project_name if job else "",
            customer_name=job.client_name if job else "",
            department="production",
            warehouse_id=wh.id,
            material_id=mat.id,
            panel_type=row_panel,
            required_qty=req_qty,
            allocated_qty=to_reserve,
            issued_qty=Decimal("0"),
            remaining_qty=to_reserve,
            shortage_qty=shortage,
            import_id=imp.id,
            reservation_status=res_status,
            status="ALLOCATED" if to_reserve > 0 else "SHORTAGE",
            allocated_by=actor,
        )
        db.add(alloc)
        await db.flush()

        if to_reserve > 0:
            await _log_activity(
                db,
                event_type="MATERIAL_RESERVED",
                entity_type="material_allocation",
                entity_id=alloc.id,
                job_number=alloc.job_number,
                panel_type=row_panel,
                warehouse_id=wh.id,
                material_id=mat.id,
                quantity=to_reserve,
                description=f"Reserved {to_reserve} {mat.unit} of {mat.name} for {alloc.job_number} ({row_panel}) from {wh.name}.",
                user=user,
            )

        if shortage > 0:
            shortage_count += 1
            pr_ref = f"PR-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
            db.add(
                PurchaseRequirement(
                    req_ref=pr_ref,
                    allocation_id=alloc.id,
                    import_id=imp.id,
                    job_id=job_id,
                    job_number=alloc.job_number,
                    panel_type=row_panel,
                    warehouse_id=wh.id,
                    material_id=mat.id,
                    required_qty=req_qty,
                    available_qty=available,
                    reserved_qty=to_reserve,
                    shortage_qty=shortage,
                    status="PENDING",
                    created_by=actor,
                )
            )
            await _log_activity(
                db,
                event_type="SHORTAGE_GENERATED",
                entity_type="purchase_requirement",
                entity_id=alloc.id,
                job_number=alloc.job_number,
                panel_type=row_panel,
                warehouse_id=wh.id,
                material_id=mat.id,
                quantity=shortage,
                description=f"Shortage {shortage} {mat.unit} for {mat.name} ({alloc.job_number} / {row_panel}) → Purchase Req {pr_ref}.",
                user=user,
            )

        summary_items.append(
            {
                "allocationId": alloc.id,
                "materialCode": mat.sku,
                "materialName": mat.name,
                "specification": mat.specification or "",
                "requiredQty": _to_float(req_qty),
                "availableStock": _to_float(available),
                "reservedQty": _to_float(to_reserve),
                "shortageQty": _to_float(shortage),
                "reservationStatus": res_status,
                "panelType": row_panel,
                "jobNumber": alloc.job_number,
            }
        )

    imp.status = "APPROVED"
    imp.job_id = job_id
    imp.job_number = job_no
    imp.panel_type = panel_default
    imp.warehouse_id = wh.id
    imp.approved_by_user_id = user.id
    imp.approved_by_name = actor
    imp.approved_at = now
    await db.commit()

    return {
        "ok": True,
        "importId": imp.id,
        "createdMaterials": created_materials,
        "reservedCount": reserved_count,
        "shortageCount": shortage_count,
        "skippedExistingReservations": skipped_existing_res,
        "summary": summary_items,
    }


# ---------------------------------------------------------------------------
# 5. Reservation Summary, Release & Shortages
# ---------------------------------------------------------------------------

@router.get("/reservations")
async def list_reservations(
    jobNumber: str = Query(default=""),
    panelType: str = Query(default=""),
    warehouseId: Optional[int] = Query(default=None),
    status: str = Query(default="ALL"),
    search: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    q = (
        select(MaterialAllocation, Material, Warehouse, WarehouseInventory)
        .join(Material, Material.id == MaterialAllocation.material_id)
        .join(Warehouse, Warehouse.id == MaterialAllocation.warehouse_id)
        .outerjoin(
            WarehouseInventory,
            and_(
                WarehouseInventory.warehouse_id == MaterialAllocation.warehouse_id,
                WarehouseInventory.material_id == MaterialAllocation.material_id,
            ),
        )
        .order_by(desc(MaterialAllocation.created_at))
        .limit(300)
    )

    filters = []
    if jobNumber.strip():
        filters.append(MaterialAllocation.job_number.ilike(f"%{jobNumber.strip()}%"))
    if panelType.strip():
        filters.append(MaterialAllocation.panel_type.ilike(f"%{panelType.strip()}%"))
    if warehouseId:
        filters.append(MaterialAllocation.warehouse_id == warehouseId)
    if status and status.upper() != "ALL":
        filters.append(MaterialAllocation.reservation_status == status.upper())
    if search.strip():
        s = f"%{search.strip()}%"
        filters.append(
            or_(
                Material.sku.ilike(s),
                Material.name.ilike(s),
                Material.specification.ilike(s),
                MaterialAllocation.job_number.ilike(s),
                MaterialAllocation.panel_type.ilike(s),
            )
        )
    if filters:
        q = q.where(and_(*filters))

    rows = (await db.execute(q)).all()
    items = []
    for alloc, mat, wh, inv in rows:
        avail = Decimal("0")
        if inv:
            avail = max(
                Decimal("0"),
                Decimal(str(inv.quantity))
                - Decimal(str(inv.reserved_quantity))
                - Decimal(str(inv.blocked_quantity)),
            )
        items.append(
            {
                "id": alloc.id,
                "materialId": mat.id,
                "materialCode": mat.sku,
                "materialName": mat.name,
                "specification": mat.specification or "",
                "unit": mat.unit or "pcs",
                "jobNumber": alloc.job_number,
                "panelType": alloc.panel_type or "GENERAL",
                "warehouseId": wh.id,
                "warehouseName": wh.name,
                "requiredQty": _to_float(alloc.required_qty or alloc.allocated_qty),
                "availableStock": _to_float(avail),
                "reservedQty": _to_float(alloc.allocated_qty),
                "shortageQty": _to_float(alloc.shortage_qty),
                "reservationStatus": alloc.reservation_status or alloc.status,
                "allocatedBy": alloc.allocated_by,
                "createdAt": alloc.created_at.isoformat() if alloc.created_at else None,
            }
        )
    return items


class ReleaseReservationIn(BaseModel):
    releaseQty: Optional[float] = None


@router.post("/reservations/{allocation_id}/release")
async def release_reservation(
    allocation_id: int,
    payload: Optional[ReleaseReservationIn] = None,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    alloc = (
        await db.execute(
            select(MaterialAllocation)
            .where(MaterialAllocation.id == allocation_id)
            .with_for_update()
        )
    ).scalars().first()
    if not alloc:
        raise HTTPException(status_code=404, detail="Reservation not found.")
    if alloc.reservation_status == "RELEASED":
        raise HTTPException(status_code=400, detail="Reservation is already released.")

    mat = (await db.execute(select(Material).where(Material.id == alloc.material_id))).scalars().first()
    max_release = Decimal(str(alloc.remaining_qty if alloc.remaining_qty is not None else alloc.allocated_qty or 0))
    if payload and payload.releaseQty is not None:
        release_qty = Decimal(str(payload.releaseQty))
        if release_qty <= 0 or release_qty > max_release:
            raise HTTPException(
                status_code=400,
                detail=f"Release quantity must be between 0.01 and {_to_float(max_release)}.",
            )
    else:
        release_qty = max_release

    if release_qty > 0:
        inv = (
            await db.execute(
                select(WarehouseInventory)
                .where(
                    and_(
                        WarehouseInventory.warehouse_id == alloc.warehouse_id,
                        WarehouseInventory.material_id == alloc.material_id,
                    )
                )
                .with_for_update()
            )
        ).scalars().first()
        if inv:
            inv.reserved_quantity = max(Decimal("0"), Decimal(str(inv.reserved_quantity)) - release_qty)

    new_rem = max(Decimal("0"), max_release - release_qty)
    alloc.remaining_qty = new_rem
    alloc.allocated_qty = max(Decimal("0"), Decimal(str(alloc.allocated_qty or 0)) - release_qty)
    if new_rem > 0:
        alloc.reservation_status = "PARTIAL"
        alloc.status = "PARTIAL"
    else:
        alloc.reservation_status = "RELEASED"
        alloc.status = "RELEASED"

    await _log_activity(
        db,
        event_type="RESERVATION_RELEASED",
        entity_type="material_allocation",
        entity_id=alloc.id,
        job_number=alloc.job_number,
        panel_type=alloc.panel_type or "",
        warehouse_id=alloc.warehouse_id,
        material_id=alloc.material_id,
        quantity=release_qty,
        description=f"Released {release_qty} of {mat.name if mat else 'material'} ({alloc.job_number} / {alloc.panel_type or 'GENERAL'}). Remaining: {new_rem}.",
        user=user,
    )
    await db.commit()
    return {"ok": True, "releasedQty": _to_float(release_qty), "remainingQty": _to_float(new_rem), "status": alloc.reservation_status}


@router.get("/shortages")
async def list_shortages(
    status: str = Query(default="PENDING"),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    q = (
        select(PurchaseRequirement, Material, Warehouse)
        .join(Material, Material.id == PurchaseRequirement.material_id)
        .join(Warehouse, Warehouse.id == PurchaseRequirement.warehouse_id)
        .order_by(desc(PurchaseRequirement.created_at))
        .limit(200)
    )
    if status and status.upper() != "ALL":
        q = q.where(PurchaseRequirement.status == status.upper())
    rows = (await db.execute(q)).all()
    return [
        {
            "id": pr.id,
            "reqRef": pr.req_ref,
            "jobNumber": pr.job_number,
            "panelType": pr.panel_type,
            "warehouseName": wh.name,
            "materialCode": mat.sku,
            "materialName": mat.name,
            "unit": mat.unit,
            "requiredQty": _to_float(pr.required_qty),
            "availableQty": _to_float(pr.available_qty),
            "reservedQty": _to_float(pr.reserved_qty),
            "shortageQty": _to_float(pr.shortage_qty),
            "status": pr.status,
            "createdBy": pr.created_by,
            "createdAt": pr.created_at.isoformat() if pr.created_at else None,
        }
        for pr, mat, wh in rows
    ]


@router.get("/imports")
async def list_bom_imports(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(MaterialImport)
            .where(MaterialImport.import_type == "BOM")
            .order_by(desc(MaterialImport.created_at))
            .limit(30)
        )
    ).scalars().all()
    return [
        {
            "id": i.id,
            "fileName": i.file_name,
            "jobNumber": i.job_number,
            "panelType": i.panel_type,
            "status": i.status,
            "totalRows": i.total_rows,
            "successRows": i.success_rows,
            "failedRows": i.failed_rows,
            "uploadedByName": i.uploaded_by_name,
            "approvedByName": i.approved_by_name,
            "createdAt": i.created_at.isoformat() if i.created_at else None,
        }
        for i in rows
    ]


# ---------------------------------------------------------------------------
# 6. Bulk Material Transfer Planning (Preserve Reservations, Zero Duplicates)
# ---------------------------------------------------------------------------

class TransferPlanItemIn(BaseModel):
    materialId: Optional[int] = None
    materialCode: str = ""
    transferQty: float = 0
    jobNumber: str = ""
    panelType: str = ""


class TransferPlanExecuteIn(BaseModel):
    fromWarehouseId: int
    toWarehouseId: int
    transferRef: str = ""
    transferDate: str = ""
    responsiblePerson: str = ""
    mode: str = "SUBMIT"  # DRAFT | SUBMIT | APPROVE_DISPATCH
    items: List[TransferPlanItemIn] = Field(default_factory=list)


@router.get("/transfer-planning/materials")
async def get_transfer_planning_materials(
    fromWarehouseId: int = Query(...),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(WarehouseInventory, Material)
            .join(Material, Material.id == WarehouseInventory.material_id)
            .where(
                and_(
                    WarehouseInventory.warehouse_id == fromWarehouseId,
                    Material.is_active.is_(True),
                )
            )
            .order_by(Material.name.asc())
        )
    ).all()

    allocs = (
        await db.execute(
            select(MaterialAllocation).where(
                and_(
                    MaterialAllocation.warehouse_id == fromWarehouseId,
                    MaterialAllocation.reservation_status != "RELEASED",
                )
            )
        )
    ).scalars().all()

    alloc_by_mat: dict[int, list[dict]] = {}
    for a in allocs:
        rem = _to_float(a.remaining_qty if a.remaining_qty is not None else a.allocated_qty)
        if rem <= 0:
            continue
        alloc_by_mat.setdefault(a.material_id, []).append(
            {
                "allocationId": a.id,
                "reservationId": f"RES-{a.id:05d}",
                "jobNumber": a.job_number or "",
                "panelType": a.panel_type or "GENERAL",
                "reservedQty": rem,
            }
        )

    items = []
    for inv, mat in rows:
        tot = Decimal(str(inv.quantity or 0))
        res = Decimal(str(inv.reserved_quantity or 0))
        blk = Decimal(str(inv.blocked_quantity or 0))
        avail = max(Decimal("0"), tot - res - blk)
        linked = alloc_by_mat.get(mat.id, [])
        items.append(
            {
                "materialId": mat.id,
                "materialCode": mat.sku,
                "materialName": mat.name,
                "specification": mat.specification or "",
                "unit": mat.unit or "pcs",
                "totalStock": _to_float(tot),
                "reservedQty": _to_float(res),
                "availableQty": _to_float(avail),
                "minimumStock": _to_float(mat.minimum_stock),
                "belowMinStock": bool(mat.minimum_stock and tot < Decimal(str(mat.minimum_stock))),
                "linkedReservations": linked,
                "jobNumber": linked[0]["jobNumber"] if linked else "",
                "panelType": linked[0]["panelType"] if linked else "",
            }
        )
    return items


@router.get("/transfer-planning/template")
async def download_bulk_transfer_template():
    wb = Workbook()
    ws = wb.active
    ws.title = "Bulk Transfer Template"
    ws.append(["Material Code", "Material Name", "Specification", "Transfer Qty", "Job No", "Panel Type"])
    ws.append(["SS-MCCB-001", "MCCB", "250A, 3P", 10, "SS-2026-105", "PCC Panel"])
    ws.append(["SS-CON-002", "Contactor", "32A", 20, "SS-2026-105", "PCC Panel"])
    for col in ws.columns:
        max_len = max(len(str(c.value or "")) for c in col)
        ws.column_dimensions[col[0].column_letter].width = max(14, min(max_len + 4, 34))
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Bulk_Transfer_Template.xlsx"'},
    )


@router.post("/transfer-planning/execute")
async def execute_bulk_transfer_plan(
    payload: TransferPlanExecuteIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    mode = (payload.mode or "SUBMIT").upper()
    if mode not in ("DRAFT", "SUBMIT", "APPROVE_DISPATCH"):
        raise HTTPException(status_code=400, detail="Invalid mode. Use DRAFT, SUBMIT, or APPROVE_DISPATCH.")
    if mode == "APPROVE_DISPATCH" and str(user.role or "").lower() not in ("admin", "executive"):
        raise HTTPException(status_code=403, detail="Only Admin users can approve and dispatch transfers.")
    if payload.fromWarehouseId == payload.toWarehouseId:
        raise HTTPException(status_code=400, detail="Source and destination warehouses must be different.")

    from_wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.fromWarehouseId))).scalars().first()
    to_wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.toWarehouseId))).scalars().first()
    if not from_wh or not to_wh:
        raise HTTPException(status_code=404, detail="Source or destination warehouse not found.")

    active_items = [i for i in payload.items if float(i.transferQty or 0) > 0]
    if not active_items:
        raise HTTPException(status_code=400, detail="Select at least one material with Transfer Qty > 0.")

    now = datetime.now(timezone.utc)
    actor = payload.responsiblePerson.strip() or user.name or user.username
    base_ref = (payload.transferRef or "").strip() or f"TRF-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    results = []

    for idx, item in enumerate(active_items, start=1):
        mat = None
        if item.materialId:
            mat = (await db.execute(select(Material).where(Material.id == item.materialId))).scalars().first()
        if not mat and item.materialCode.strip():
            mat = (
                await db.execute(select(Material).where(func.lower(Material.sku) == item.materialCode.strip().lower()))
            ).scalars().first()
        if not mat:
            raise HTTPException(status_code=404, detail=f"Material not found: {item.materialCode or item.materialId}")

        qty = Decimal(str(item.transferQty))
        line_ref = f"{base_ref}-{idx:02d}"

        if mode in ("DRAFT", "SUBMIT"):
            tr = WarehouseTransfer(
                transfer_ref=line_ref,
                direction="MAIN_TO_PROD",
                from_warehouse_id=from_wh.id,
                to_warehouse_id=to_wh.id,
                job_number=item.jobNumber or "",
                material_id=mat.id,
                requested_qty=qty,
                dispatched_qty=Decimal("0"),
                received_qty=Decimal("0"),
                status="DRAFT" if mode == "DRAFT" else "REQUESTED",
                requested_by=actor,
                notes=f"Bulk transfer plan {base_ref} ({payload.transferDate})",
            )
            db.add(tr)
            results.append({"transferRef": line_ref, "materialCode": mat.sku, "quantity": _to_float(qty), "status": tr.status})
            continue

        # Lock inventories in deterministic warehouse_id order to avoid deadlocks
        if from_wh.id < to_wh.id:
            from_inv = (
                await db.execute(
                    select(WarehouseInventory)
                    .where(and_(WarehouseInventory.warehouse_id == from_wh.id, WarehouseInventory.material_id == mat.id))
                    .with_for_update()
                )
            ).scalars().first()
            to_inv = (
                await db.execute(
                    select(WarehouseInventory)
                    .where(and_(WarehouseInventory.warehouse_id == to_wh.id, WarehouseInventory.material_id == mat.id))
                    .with_for_update()
                )
            ).scalars().first()
        else:
            to_inv = (
                await db.execute(
                    select(WarehouseInventory)
                    .where(and_(WarehouseInventory.warehouse_id == to_wh.id, WarehouseInventory.material_id == mat.id))
                    .with_for_update()
                )
            ).scalars().first()
            from_inv = (
                await db.execute(
                    select(WarehouseInventory)
                    .where(and_(WarehouseInventory.warehouse_id == from_wh.id, WarehouseInventory.material_id == mat.id))
                    .with_for_update()
                )
            ).scalars().first()

        if not from_inv or Decimal(str(from_inv.quantity or 0)) < qty:
            avail_tot = _to_float(from_inv.quantity if from_inv else 0)
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {mat.name} in {from_wh.name}. Total available: {avail_tot}",
            )

        if not to_inv:
            to_inv = WarehouseInventory(
                warehouse_id=to_wh.id,
                material_id=mat.id,
                quantity=Decimal("0"),
                reserved_quantity=Decimal("0"),
                blocked_quantity=Decimal("0"),
                in_transit_quantity=Decimal("0"),
            )
            db.add(to_inv)
            await db.flush()

        # Move reserved portion without creating duplicate reservations
        from_res = Decimal(str(from_inv.reserved_quantity or 0))
        move_res = min(from_res, qty)
        from_inv.quantity = Decimal(str(from_inv.quantity)) - qty
        from_inv.reserved_quantity = max(Decimal("0"), from_res - move_res)
        from_inv.last_movement_at = now

        to_inv.quantity = Decimal(str(to_inv.quantity)) + qty
        to_inv.reserved_quantity = Decimal(str(to_inv.reserved_quantity)) + move_res
        to_inv.last_movement_at = now

        # Re-point active allocations (preserving reservation IDs — zero duplication)
        if move_res > 0:
            rem_to_move = move_res
            alloc_rows = (
                await db.execute(
                    select(MaterialAllocation)
                    .where(
                        and_(
                            MaterialAllocation.warehouse_id == from_wh.id,
                            MaterialAllocation.material_id == mat.id,
                            MaterialAllocation.reservation_status != "RELEASED",
                        )
                    )
                    .order_by(MaterialAllocation.created_at.asc())
                    .with_for_update()
                )
            ).scalars().all()
            for a in alloc_rows:
                if rem_to_move <= 0:
                    break
                a_rem = Decimal(str(a.remaining_qty or a.allocated_qty or 0))
                if a_rem <= 0:
                    continue
                if a_rem <= rem_to_move:
                    a.warehouse_id = to_wh.id
                    rem_to_move -= a_rem

        db.add(
            MaterialTransaction(
                transaction_type="TRANSFER",
                material_id=mat.id,
                from_warehouse_id=from_wh.id,
                to_warehouse_id=to_wh.id,
                quantity=qty,
                balance_after_from=from_inv.quantity,
                balance_after_to=to_inv.quantity,
                job_number=item.jobNumber or "",
                reference_no=line_ref,
                notes=f"Bulk transfer {base_ref}: moved {qty} ({move_res} reserved preserved)",
                performed_by_user_id=user.id,
                performed_by_name=actor,
            )
        )
        db.add(
            WarehouseTransfer(
                transfer_ref=line_ref,
                direction="MAIN_TO_PROD",
                from_warehouse_id=from_wh.id,
                to_warehouse_id=to_wh.id,
                job_number=item.jobNumber or "",
                material_id=mat.id,
                requested_qty=qty,
                dispatched_qty=qty,
                received_qty=qty,
                status="RECEIVED",
                requested_by=actor,
                approved_by=actor,
                dispatched_by=actor,
                dispatched_at=now,
                received_by=actor,
                received_at=now,
                notes=f"Bulk transfer {base_ref} ({move_res} reserved preserved)",
            )
        )
        await _log_activity(
            db,
            event_type="STOCK_TRANSFERRED",
            entity_type="warehouse_transfer",
            job_number=item.jobNumber or "",
            panel_type=item.panelType or "",
            warehouse_id=to_wh.id,
            material_id=mat.id,
            quantity=qty,
            description=f"Bulk transferred {qty} {mat.unit or 'pcs'} of {mat.name} from {from_wh.name} to {to_wh.name} ({move_res} reserved preserved).",
            user=user,
        )
        results.append(
            {
                "transferRef": line_ref,
                "materialCode": mat.sku,
                "quantity": _to_float(qty),
                "reservedMoved": _to_float(move_res),
                "status": "RECEIVED",
            }
        )

    await db.commit()
    return {"ok": True, "mode": mode, "transferRef": base_ref, "count": len(results), "items": results}
