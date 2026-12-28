from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional, List
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func, desc, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, get_current_user, require_admin, is_admin_or_keval
from app.schemas import UserPayload
from app.models import Job
from app.models.warehouse import (
    Warehouse,
    Material,
    WarehouseInventory,
    MaterialTransaction,
    StockAlert,
    MaterialImport,
    JobBom,
    WarehouseTransfer,
    ProductionConsumption,
    MaterialReturn,
    JobReconciliation,
)

router = APIRouter(prefix="/warehouse", tags=["Warehouse Workflow"])


def _f(v) -> float:
    return float(v) if v is not None else 0.0


async def _get_main_and_prod_warehouses(db: AsyncSession):
    rows = (await db.execute(select(Warehouse).order_by(Warehouse.id))).scalars().all()
    main_wh = next((w for w in rows if w.is_default_main or w.warehouse_role == "MAIN" or w.code == "WH-MAIN"), None)
    prod_wh = next((w for w in rows if w.is_default_production or w.warehouse_role == "PRODUCTION" or w.code == "WH-PROD"), None)
    return main_wh, prod_wh


async def _get_or_lock_inv(db: AsyncSession, wh_id: int, mat_id: int, create_if_missing: bool = False):
    inv = (
        await db.execute(
            select(WarehouseInventory)
            .where(WarehouseInventory.warehouse_id == wh_id, WarehouseInventory.material_id == mat_id)
            .with_for_update()
        )
    ).scalars().first()
    if not inv and create_if_missing:
        inv = WarehouseInventory(
            warehouse_id=wh_id,
            material_id=mat_id,
            quantity=Decimal("0"),
            reserved_quantity=Decimal("0"),
            blocked_quantity=Decimal("0"),
            in_transit_quantity=Decimal("0"),
            returned_quantity=Decimal("0"),
        )
        db.add(inv)
        await db.flush()
    return inv


async def _upsert_reconciliation(db: AsyncSession, job_id: int, job_number: str, mat_id: int):
    rec = (
        await db.execute(
            select(JobReconciliation)
            .where(JobReconciliation.job_id == job_id, JobReconciliation.material_id == mat_id)
            .with_for_update()
        )
    ).scalars().first()
    if not rec:
        rec = JobReconciliation(
            job_id=job_id,
            job_number=job_number,
            material_id=mat_id,
            status="OPEN",
        )
        db.add(rec)
        await db.flush()
    return rec


def _recalc_variance(rec: JobReconciliation):
    issued = Decimal(str(rec.issued_qty or 0))
    consumed = Decimal(str(rec.consumed_qty or 0))
    returned = Decimal(str(rec.returned_qty or 0))
    scrap = Decimal(str(rec.scrap_qty or 0))
    rec.variance_qty = issued - (consumed + returned + scrap)


# ---------------------------------------------------------------------------
# 1. Direct Material Excel/CSV Import (Preview -> Approve)
# ---------------------------------------------------------------------------

class ImportRowIn(BaseModel):
    materialCode: str = ""
    materialName: str = ""
    category: str = "Others"
    unit: str = "pcs"
    warehouse: str = ""
    rack: str = ""
    shelf: str = ""
    bin: str = ""
    openingQty: float = 0


class ImportPreviewIn(BaseModel):
    fileName: str
    rows: List[ImportRowIn]


@router.post("/imports/preview")
async def preview_material_import(
    payload: ImportPreviewIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    mats = {m.sku.strip().upper(): m for m in (await db.execute(select(Material))).scalars().all()}
    main_wh, _ = await _get_main_and_prod_warehouses(db)
    wh_by_name = {w.name.strip().lower(): w for w in (await db.execute(select(Warehouse))).scalars().all()}

    seen_codes = set()
    valid_rows = []
    failed_rows = []

    for idx, r in enumerate(payload.rows, start=1):
        code = (r.materialCode or "").strip().upper()
        name = (r.materialName or "").strip()
        unit = (r.unit or "").strip()
        qty = float(r.openingQty or 0)
        errors = []

        if not code:
            errors.append("Missing Material Code")
        elif code in seen_codes:
            errors.append("Duplicate Material Code in file")
        if not name and code not in mats:
            errors.append("Missing Material Name for new SKU")
        if not unit:
            errors.append("Missing Unit")
        if qty < 0:
            errors.append("Opening Qty cannot be negative")

        seen_codes.add(code)
        target_wh = wh_by_name.get((r.warehouse or "").strip().lower()) or main_wh
        row_dict = {
            "rowNo": idx,
            "materialCode": code,
            "materialName": name or (mats[code].name if code in mats else ""),
            "category": r.category or "Others",
            "unit": unit or "pcs",
            "warehouseId": target_wh.id if target_wh else None,
            "warehouseName": target_wh.name if target_wh else "Main Warehouse 1",
            "rack": r.rack,
            "shelf": r.shelf,
            "bin": r.bin,
            "openingQty": qty,
            "matchedExisting": code in mats,
            "errors": errors,
        }
        if errors:
            failed_rows.append(row_dict)
        else:
            valid_rows.append(row_dict)

    imp = MaterialImport(
        file_name=payload.fileName,
        status="PREVIEW",
        total_rows=len(payload.rows),
        success_rows=len(valid_rows),
        failed_rows=len(failed_rows),
        preview_json=valid_rows,
        failed_rows_json=failed_rows,
        uploaded_by_user_id=user.id,
        uploaded_by_name=user.name or user.username,
    )
    db.add(imp)
    await db.commit()
    await db.refresh(imp)

    return {
        "importId": imp.id,
        "fileName": imp.file_name,
        "totalRows": imp.total_rows,
        "validCount": len(valid_rows),
        "failedCount": len(failed_rows),
        "validRows": valid_rows,
        "failedRows": failed_rows,
    }


@router.post("/imports/{import_id}/approve")
async def approve_material_import(
    import_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    imp = (await db.execute(select(MaterialImport).where(MaterialImport.id == import_id).with_for_update())).scalars().first()
    if not imp:
        raise HTTPException(status_code=404, detail="Import batch not found")
    if imp.status != "PREVIEW":
        raise HTTPException(status_code=400, detail=f"Import batch is already {imp.status}")

    main_wh, _ = await _get_main_and_prod_warehouses(db)
    if not main_wh:
        raise HTTPException(status_code=400, detail="Main Warehouse 1 is not configured")

    now = datetime.now(timezone.utc)
    for row in (imp.preview_json or []):
        code = row["materialCode"]
        mat = (await db.execute(select(Material).where(Material.sku == code))).scalars().first()
        if not mat:
            mat = Material(
                sku=code,
                name=row["materialName"],
                category=row.get("category") or "Others",
                unit=row.get("unit") or "pcs",
                minimum_stock=Decimal("10"),
                reorder_quantity=Decimal("25"),
                is_raw_material=True,
            )
            db.add(mat)
            await db.flush()

        wh_id = row.get("warehouseId") or main_wh.id
        inv = await _get_or_lock_inv(db, wh_id, mat.id, create_if_missing=True)
        add_qty = Decimal(str(row.get("openingQty") or 0))
        if add_qty > 0:
            inv.quantity = Decimal(str(inv.quantity)) + add_qty
            inv.rack_location = row.get("rack") or inv.rack_location
            inv.shelf = row.get("shelf") or inv.shelf
            inv.bin = row.get("bin") or inv.bin
            inv.last_movement_at = now
            db.add(MaterialTransaction(
                idempotency_key=f"imp-{imp.id}-{code}-{wh_id}",
                transaction_type="INWARD",
                material_id=mat.id,
                to_warehouse_id=wh_id,
                quantity=add_qty,
                balance_after_to=inv.quantity,
                reference_no=f"IMP-{imp.id:04d}",
                notes=f"Opening stock import from {imp.file_name}",
                performed_by_user_id=user.id,
                performed_by_name=user.name or user.username,
            ))

    imp.status = "APPROVED"
    imp.approved_by_user_id = user.id
    imp.approved_by_name = user.name or user.username
    imp.approved_at = now
    await db.commit()
    return {"ok": True, "importId": imp.id, "importedRows": len(imp.preview_json or [])}


@router.get("/imports/history")
async def import_history(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    rows = (await db.execute(select(MaterialImport).order_by(desc(MaterialImport.created_at)).limit(30))).scalars().all()
    return [
        {
            "id": r.id,
            "fileName": r.file_name,
            "status": r.status,
            "totalRows": r.total_rows,
            "successRows": r.success_rows,
            "failedRows": r.failed_rows,
            "failedRowsData": r.failed_rows_json or [],
            "uploadedByName": r.uploaded_by_name,
            "approvedByName": r.approved_by_name,
            "createdAt": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# 2. Job BOM Upload, Summary & Reconciliation (Job Detail Integration)
# ---------------------------------------------------------------------------

class BomItemIn(BaseModel):
    materialCode: str
    requiredQty: float = Field(..., gt=0)


class BomUploadIn(BaseModel):
    fileName: str = "BOM.xlsx"
    items: List[BomItemIn]


@router.post("/jobs/{job_id}/bom/upload")
async def upload_job_bom(
    job_id: int,
    payload: BomUploadIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    job = (await db.execute(select(Job).where(Job.id == job_id))).scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    mats = {m.sku.strip().upper(): m for m in (await db.execute(select(Material))).scalars().all()}
    matched = []
    unmatched = []

    for item in payload.items:
        code = item.materialCode.strip().upper()
        mat = mats.get(code)
        if not mat:
            unmatched.append({"materialCode": code, "requiredQty": item.requiredQty, "reason": "Not found in Material Master"})
            continue

        existing = (
            await db.execute(select(JobBom).where(JobBom.job_id == job_id, JobBom.material_id == mat.id))
        ).scalars().first()
        if existing:
            existing.required_qty = Decimal(str(item.requiredQty))
            existing.source_file_name = payload.fileName
            existing.uploaded_by = user.name or user.username
            existing.status = "APPROVED" if is_admin_or_keval(user) else "DRAFT"
        else:
            db.add(JobBom(
                job_id=job.id,
                job_number=job.job_no,
                material_id=mat.id,
                required_qty=Decimal(str(item.requiredQty)),
                source_file_name=payload.fileName,
                uploaded_by=user.name or user.username,
                status="APPROVED" if is_admin_or_keval(user) else "DRAFT",
            ))

        rec = await _upsert_reconciliation(db, job.id, job.job_no, mat.id)
        rec.bom_required_qty = Decimal(str(item.requiredQty))
        matched.append({"materialId": mat.id, "materialCode": mat.sku, "materialName": mat.name, "requiredQty": item.requiredQty})

    await db.commit()
    return {"ok": True, "matchedCount": len(matched), "unmatchedCount": len(unmatched), "matched": matched, "unmatched": unmatched}


@router.post("/jobs/{job_id}/bom/approve")
async def approve_job_bom(
    job_id: int,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    rows = (await db.execute(select(JobBom).where(JobBom.job_id == job_id))).scalars().all()
    if not rows:
        raise HTTPException(status_code=404, detail="No BOM items found for this job")
    for r in rows:
        r.status = "APPROVED"
    await db.commit()
    return {"ok": True, "approvedCount": len(rows)}


@router.get("/jobs/{job_id}/material-summary")
async def job_material_summary(
    job_id: int,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    job = (await db.execute(select(Job).where(Job.id == job_id))).scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    main_wh, prod_wh = await _get_main_and_prod_warehouses(db)
    boms = (
        await db.execute(
            select(JobBom, Material).join(Material, JobBom.material_id == Material.id).where(JobBom.job_id == job_id)
        )
    ).all()
    recs = {
        r.material_id: r
        for r in (await db.execute(select(JobReconciliation).where(JobReconciliation.job_id == job_id))).scalars().all()
    }
    transfers = (
        await db.execute(select(WarehouseTransfer).where(WarehouseTransfer.job_id == job_id))
    ).scalars().all()

    wh1_inv = {}
    wh2_inv = {}
    if main_wh:
        wh1_inv = {
            i.material_id: _f(i.quantity) - _f(i.reserved_quantity)
            for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == main_wh.id))).scalars().all()
        }
    if prod_wh:
        wh2_inv = {
            i.material_id: _f(i.quantity) - _f(i.reserved_quantity)
            for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == prod_wh.id))).scalars().all()
        }

    tr_sum = {}
    for t in transfers:
        if t.direction == "MAIN_TO_PROD" and t.status in ("IN_TRANSIT", "RECEIVED", "PARTIAL"):
            tr_sum[t.material_id] = tr_sum.get(t.material_id, 0.0) + _f(t.dispatched_qty)

    rows = []
    for bom, mat in boms:
        rec = recs.get(mat.id)
        rows.append({
            "materialId": mat.id,
            "materialCode": mat.sku,
            "materialName": mat.name,
            "unit": mat.unit,
            "bomStatus": bom.status,
            "bomRequiredQty": _f(bom.required_qty),
            "wh1AvailableQty": max(0.0, wh1_inv.get(mat.id, 0.0)),
            "wh2AvailableQty": max(0.0, wh2_inv.get(mat.id, 0.0)),
            "transferQty": tr_sum.get(mat.id, 0.0),
            "issuedQty": _f(rec.issued_qty) if rec else 0.0,
            "consumedQty": _f(rec.consumed_qty) if rec else 0.0,
            "unusedQty": max(0.0, (_f(rec.issued_qty) - _f(rec.consumed_qty) - _f(rec.returned_qty) - _f(rec.scrap_qty))) if rec else 0.0,
            "returnedQty": _f(rec.returned_qty) if rec else 0.0,
            "scrapQty": _f(rec.scrap_qty) if rec else 0.0,
            "varianceQty": _f(rec.variance_qty) if rec else 0.0,
            "reconciliationStatus": rec.status if rec else "OPEN",
        })

    txs = (
        await db.execute(
            select(MaterialTransaction, Material)
            .join(Material, MaterialTransaction.material_id == Material.id)
            .where(MaterialTransaction.job_id == job_id)
            .order_by(desc(MaterialTransaction.created_at))
            .limit(40)
        )
    ).all()

    return {
        "job": {
            "id": job.id,
            "jobNumber": job.job_no,
            "customerName": job.client_name,
            "projectName": job.project_name or job.panel_name,
            "qty": job.qty,
            "responsibleEngineer": job.responsible_engg_name,
        },
        "warehouses": {
            "mainName": main_wh.name if main_wh else "Main Warehouse 1",
            "prodName": prod_wh.name if prod_wh else "Production Warehouse 2",
        },
        "items": rows,
        "timeline": [
            {
                "id": t.id,
                "type": t.transaction_type,
                "materialName": m.name,
                "quantity": _f(t.quantity),
                "referenceNo": t.reference_no,
                "performedBy": t.performed_by_name,
                "createdAt": t.created_at.isoformat() if t.created_at else None,
            }
            for t, m in txs
        ],
    }


# ---------------------------------------------------------------------------
# 3. Two-Stage Transfer (WH1 -> WH2 with In-Transit)
# ---------------------------------------------------------------------------

class TransferReqIn(BaseModel):
    jobId: Optional[int] = None
    jobNumber: str = ""
    materialId: int
    requestedQty: float = Field(..., gt=0)
    notes: str = ""


class TransferReceiveIn(BaseModel):
    receivedQty: float = Field(..., gt=0)
    storageLocation: str = ""


@router.get("/transfers")
async def list_transfers(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(WarehouseTransfer, Material)
            .join(Material, WarehouseTransfer.material_id == Material.id)
            .order_by(desc(WarehouseTransfer.created_at))
            .limit(100)
        )
    ).all()
    wh_map = {w.id: w.name for w in (await db.execute(select(Warehouse))).scalars().all()}
    return [
        {
            "id": t.id,
            "transferRef": t.transfer_ref,
            "direction": t.direction,
            "fromWarehouse": wh_map.get(t.from_warehouse_id, ""),
            "toWarehouse": wh_map.get(t.to_warehouse_id, ""),
            "jobId": t.job_id,
            "jobNumber": t.job_number,
            "materialId": m.id,
            "materialCode": m.sku,
            "materialName": m.name,
            "unit": m.unit,
            "requestedQty": _f(t.requested_qty),
            "dispatchedQty": _f(t.dispatched_qty),
            "receivedQty": _f(t.received_qty),
            "status": t.status,
            "requestedBy": t.requested_by,
            "dispatchedBy": t.dispatched_by,
            "receivedBy": t.received_by,
            "storageLocation": t.storage_location,
            "createdAt": t.created_at.isoformat() if t.created_at else None,
        }
        for t, m in rows
    ]


@router.post("/transfers/request")
async def request_transfer_wh1_to_wh2(
    payload: TransferReqIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    main_wh, prod_wh = await _get_main_and_prod_warehouses(db)
    if not main_wh or not prod_wh:
        raise HTTPException(status_code=400, detail="Main Warehouse 1 and Production Warehouse 2 must be configured.")

    tr = WarehouseTransfer(
        transfer_ref=f"TR-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}",
        direction="MAIN_TO_PROD",
        from_warehouse_id=main_wh.id,
        to_warehouse_id=prod_wh.id,
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        material_id=payload.materialId,
        requested_qty=Decimal(str(payload.requestedQty)),
        status="REQUESTED",
        requested_by=user.name or user.username,
        notes=payload.notes,
    )
    db.add(tr)
    await db.commit()
    await db.refresh(tr)
    return {"ok": True, "id": tr.id, "transferRef": tr.transfer_ref}


@router.post("/transfers/{tr_id}/approve-dispatch")
async def approve_and_dispatch_transfer(
    tr_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    tr = (await db.execute(select(WarehouseTransfer).where(WarehouseTransfer.id == tr_id).with_for_update())).scalars().first()
    if not tr:
        raise HTTPException(status_code=404, detail="Transfer not found")
    if tr.status != "REQUESTED":
        raise HTTPException(status_code=400, detail=f"Transfer is already {tr.status}")

    qty = Decimal(str(tr.requested_qty))
    from_inv = await _get_or_lock_inv(db, tr.from_warehouse_id, tr.material_id, create_if_missing=False)
    avail = (Decimal(str(from_inv.quantity)) - Decimal(str(from_inv.reserved_quantity))) if from_inv else Decimal("0")
    if not from_inv or avail < qty:
        raise HTTPException(status_code=400, detail=f"Insufficient stock in Main Warehouse. Available: {_f(avail)}")

    to_inv = await _get_or_lock_inv(db, tr.to_warehouse_id, tr.material_id, create_if_missing=True)
    now = datetime.now(timezone.utc)
    from_inv.quantity = Decimal(str(from_inv.quantity)) - qty
    from_inv.last_movement_at = now
    to_inv.in_transit_quantity = Decimal(str(to_inv.in_transit_quantity)) + qty

    tr.dispatched_qty = qty
    tr.status = "IN_TRANSIT"
    tr.approved_by = user.name or user.username
    tr.dispatched_by = user.name or user.username
    tr.dispatched_at = now

    db.add(MaterialTransaction(
        idempotency_key=f"tr-disp-{tr.id}",
        transaction_type="TRANSFER",
        material_id=tr.material_id,
        from_warehouse_id=tr.from_warehouse_id,
        to_warehouse_id=tr.to_warehouse_id,
        quantity=qty,
        balance_after_from=from_inv.quantity,
        job_id=tr.job_id,
        job_number=tr.job_number,
        reference_no=tr.transfer_ref,
        notes="Dispatched to Production Warehouse 2 (In-Transit)",
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    ))
    await db.commit()
    return {"ok": True, "status": "IN_TRANSIT", "transferRef": tr.transfer_ref}


@router.post("/transfers/{tr_id}/receive")
async def receive_transfer_wh2(
    tr_id: int,
    payload: TransferReceiveIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    tr = (await db.execute(select(WarehouseTransfer).where(WarehouseTransfer.id == tr_id).with_for_update())).scalars().first()
    if not tr:
        raise HTTPException(status_code=404, detail="Transfer not found")
    if tr.status not in ("IN_TRANSIT", "PARTIAL"):
        raise HTTPException(status_code=400, detail="Transfer must be IN_TRANSIT before receiving")

    rec_qty = Decimal(str(payload.receivedQty))
    remaining_transit = Decimal(str(tr.dispatched_qty)) - Decimal(str(tr.received_qty))
    if rec_qty > remaining_transit:
        raise HTTPException(status_code=400, detail=f"Cannot receive more than in-transit quantity ({_f(remaining_transit)})")

    to_inv = await _get_or_lock_inv(db, tr.to_warehouse_id, tr.material_id, create_if_missing=True)
    now = datetime.now(timezone.utc)
    to_inv.in_transit_quantity = max(Decimal("0"), Decimal(str(to_inv.in_transit_quantity)) - rec_qty)
    to_inv.quantity = Decimal(str(to_inv.quantity)) + rec_qty
    to_inv.last_movement_at = now

    tr.received_qty = Decimal(str(tr.received_qty)) + rec_qty
    tr.received_by = user.name or user.username
    tr.received_at = now
    tr.storage_location = payload.storageLocation
    tr.status = "RECEIVED" if tr.received_qty >= tr.dispatched_qty else "PARTIAL"

    db.add(MaterialTransaction(
        idempotency_key=f"tr-recv-{tr.id}-{uuid.uuid4().hex[:6]}",
        transaction_type="TRANSFER",
        material_id=tr.material_id,
        from_warehouse_id=tr.from_warehouse_id,
        to_warehouse_id=tr.to_warehouse_id,
        quantity=rec_qty,
        balance_after_to=to_inv.quantity,
        job_id=tr.job_id,
        job_number=tr.job_number,
        reference_no=tr.transfer_ref,
        notes=f"Received at Production Warehouse 2 ({payload.storageLocation or 'Store'})",
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    ))
    await db.commit()
    return {"ok": True, "status": tr.status}


# ---------------------------------------------------------------------------
# 4. Production Issue & Consumption
# ---------------------------------------------------------------------------

class ProdIssueIn(BaseModel):
    jobId: int
    jobNumber: str
    materialId: int
    issueQty: float = Field(..., gt=0)
    adminOverride: bool = False
    notes: str = ""


class ProdConsumptionIn(BaseModel):
    jobId: int
    jobNumber: str
    materialId: int
    consumedQty: float = Field(..., ge=0)
    unusedQty: float = Field(0, ge=0)
    scrapQty: float = Field(0, ge=0)
    additionalRequiredQty: float = Field(0, ge=0)
    remarks: str = ""


@router.post("/production/issue")
async def production_issue(
    payload: ProdIssueIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _, prod_wh = await _get_main_and_prod_warehouses(db)
    if not prod_wh:
        raise HTTPException(status_code=400, detail="Production Warehouse 2 is not configured.")

    qty = Decimal(str(payload.issueQty))
    inv = await _get_or_lock_inv(db, prod_wh.id, payload.materialId, create_if_missing=False)
    avail = (Decimal(str(inv.quantity)) - Decimal(str(inv.reserved_quantity))) if inv else Decimal("0")
    if not inv or avail < qty:
        if not (payload.adminOverride and is_admin_or_keval(user)):
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock in Production Warehouse 2. Available: {_f(avail)}",
            )

    inv.quantity = max(Decimal("0"), Decimal(str(inv.quantity)) - qty)
    inv.last_movement_at = datetime.now(timezone.utc)

    rec = await _upsert_reconciliation(db, payload.jobId, payload.jobNumber, payload.materialId)
    rec.issued_qty = Decimal(str(rec.issued_qty or 0)) + qty
    _recalc_variance(rec)

    db.add(MaterialTransaction(
        idempotency_key=f"prod-iss-{payload.jobId}-{payload.materialId}-{uuid.uuid4().hex[:6]}",
        transaction_type="OUTWARD",
        material_id=payload.materialId,
        from_warehouse_id=prod_wh.id,
        quantity=qty,
        balance_after_from=inv.quantity,
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        department="Production",
        reference_no=f"ISS-{payload.jobNumber}",
        notes=payload.notes or "Production Issue from Warehouse 2",
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    ))
    await db.commit()
    return {"ok": True, "issuedTotal": _f(rec.issued_qty)}


@router.post("/production/consumption")
async def record_production_consumption(
    payload: ProdConsumptionIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _, prod_wh = await _get_main_and_prod_warehouses(db)
    if not prod_wh:
        raise HTTPException(status_code=400, detail="Production Warehouse 2 is not configured.")

    rec = await _upsert_reconciliation(db, payload.jobId, payload.jobNumber, payload.materialId)
    c_qty = Decimal(str(payload.consumedQty))
    s_qty = Decimal(str(payload.scrapQty))

    db.add(ProductionConsumption(
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        material_id=payload.materialId,
        warehouse_id=prod_wh.id,
        issued_qty=rec.issued_qty,
        consumed_qty=c_qty,
        unused_qty=Decimal(str(payload.unusedQty)),
        scrap_qty=s_qty,
        additional_required_qty=Decimal(str(payload.additionalRequiredQty)),
        remarks=payload.remarks,
        recorded_by=user.name or user.username,
    ))
    rec.consumed_qty = Decimal(str(rec.consumed_qty or 0)) + c_qty
    rec.scrap_qty = Decimal(str(rec.scrap_qty or 0)) + s_qty
    _recalc_variance(rec)

    await db.commit()
    return {"ok": True, "varianceQty": _f(rec.variance_qty)}


# ---------------------------------------------------------------------------
# 5. Unused Material Return (Auto WH2 -> WH1) & QC Inspection
# ---------------------------------------------------------------------------

class ReturnReqIn(BaseModel):
    jobId: Optional[int] = None
    jobNumber: str
    materialId: int
    returnQty: float = Field(..., gt=0)
    returnReason: str = "Unused after production"


class QcInspectIn(BaseModel):
    acceptedReusableQty: float = Field(..., ge=0)
    blockedInspectionQty: float = Field(0, ge=0)
    scrapRejectedQty: float = Field(0, ge=0)
    qcNotes: str = ""


@router.get("/returns")
async def list_returns(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(MaterialReturn, Material)
            .join(Material, MaterialReturn.material_id == Material.id)
            .order_by(desc(MaterialReturn.created_at))
            .limit(100)
        )
    ).all()
    wh_map = {w.id: w.name for w in (await db.execute(select(Warehouse))).scalars().all()}
    return [
        {
            "id": r.id,
            "returnRef": r.return_ref,
            "jobId": r.job_id,
            "jobNumber": r.job_number,
            "materialId": m.id,
            "materialCode": m.sku,
            "materialName": m.name,
            "unit": m.unit,
            "fromWarehouse": wh_map.get(r.from_warehouse_id, "Production Warehouse 2"),
            "toWarehouse": wh_map.get(r.to_warehouse_id, "Main Warehouse 1"),
            "returnQty": _f(r.return_qty),
            "acceptedReusableQty": _f(r.accepted_reusable_qty),
            "blockedInspectionQty": _f(r.blocked_inspection_qty),
            "scrapRejectedQty": _f(r.scrap_rejected_qty),
            "returnReason": r.return_reason,
            "status": r.status,
            "requestedBy": r.requested_by,
            "qcInspectedBy": r.qc_inspected_by,
            "createdAt": r.created_at.isoformat() if r.created_at else None,
        }
        for r, m in rows
    ]


@router.post("/returns/request")
async def request_unused_return(
    payload: ReturnReqIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    main_wh, prod_wh = await _get_main_and_prod_warehouses(db)
    if not main_wh or not prod_wh:
        raise HTTPException(status_code=400, detail="Main Warehouse 1 and Production Warehouse 2 must be configured.")

    ret = MaterialReturn(
        return_ref=f"RET-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}",
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        material_id=payload.materialId,
        from_warehouse_id=prod_wh.id,
        to_warehouse_id=main_wh.id,
        return_qty=Decimal(str(payload.returnQty)),
        return_reason=payload.returnReason,
        status="REQUESTED",
        requested_by=user.name or user.username,
    )
    db.add(ret)
    await db.commit()
    await db.refresh(ret)
    return {"ok": True, "id": ret.id, "returnRef": ret.return_ref}


@router.post("/returns/{ret_id}/verify-wh2")
async def verify_return_wh2(
    ret_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    ret = (await db.execute(select(MaterialReturn).where(MaterialReturn.id == ret_id).with_for_update())).scalars().first()
    if not ret:
        raise HTTPException(status_code=404, detail="Return not found")
    ret.status = "IN_TRANSIT"
    ret.verified_by = user.name or user.username
    await db.commit()
    return {"ok": True, "status": "IN_TRANSIT"}


@router.post("/returns/{ret_id}/receive-wh1")
async def receive_return_wh1(
    ret_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    ret = (await db.execute(select(MaterialReturn).where(MaterialReturn.id == ret_id).with_for_update())).scalars().first()
    if not ret:
        raise HTTPException(status_code=404, detail="Return not found")

    inv = await _get_or_lock_inv(db, ret.to_warehouse_id, ret.material_id, create_if_missing=True)
    qty = Decimal(str(ret.return_qty))
    inv.blocked_quantity = Decimal(str(inv.blocked_quantity)) + qty
    inv.returned_quantity = Decimal(str(inv.returned_quantity)) + qty
    inv.last_movement_at = datetime.now(timezone.utc)

    ret.status = "QC_PENDING"
    ret.received_by = user.name or user.username

    db.add(MaterialTransaction(
        idempotency_key=f"ret-recv-{ret.id}",
        transaction_type="INWARD",
        material_id=ret.material_id,
        from_warehouse_id=ret.from_warehouse_id,
        to_warehouse_id=ret.to_warehouse_id,
        quantity=qty,
        job_id=ret.job_id,
        job_number=ret.job_number,
        reference_no=ret.return_ref,
        notes="Unused material returned to Main Warehouse 1 (Pending QC)",
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    ))
    await db.commit()
    return {"ok": True, "status": "QC_PENDING"}


@router.post("/returns/{ret_id}/qc-inspect")
async def qc_inspect_return(
    ret_id: int,
    payload: QcInspectIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    ret = (await db.execute(select(MaterialReturn).where(MaterialReturn.id == ret_id).with_for_update())).scalars().first()
    if not ret:
        raise HTTPException(status_code=404, detail="Return not found")

    acc = Decimal(str(payload.acceptedReusableQty))
    blk = Decimal(str(payload.blockedInspectionQty))
    scr = Decimal(str(payload.scrapRejectedQty))
    if acc + blk + scr > Decimal(str(ret.return_qty)):
        raise HTTPException(status_code=400, detail="Inspected total exceeds return quantity")

    inv = await _get_or_lock_inv(db, ret.to_warehouse_id, ret.material_id, create_if_missing=True)
    inv.blocked_quantity = max(Decimal("0"), Decimal(str(inv.blocked_quantity)) - (acc + scr))
    inv.quantity = Decimal(str(inv.quantity)) + acc

    ret.accepted_reusable_qty = acc
    ret.blocked_inspection_qty = blk
    ret.scrap_rejected_qty = scr
    ret.qc_notes = payload.qcNotes
    ret.qc_inspected_by = user.name or user.username
    ret.status = "QC_COMPLETED"

    if ret.job_id:
        rec = await _upsert_reconciliation(db, ret.job_id, ret.job_number, ret.material_id)
        rec.returned_qty = Decimal(str(rec.returned_qty or 0)) + acc
        rec.scrap_qty = Decimal(str(rec.scrap_qty or 0)) + scr
        _recalc_variance(rec)

    await db.commit()
    return {"ok": True, "status": "QC_COMPLETED"}


# ---------------------------------------------------------------------------
# 6. Reconciliation, Global Material Search & Alerts
# ---------------------------------------------------------------------------

@router.post("/jobs/{job_id}/reconcile")
async def reconcile_job_materials(
    job_id: int,
    approvalNotes: str = "",
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    recs = (await db.execute(select(JobReconciliation).where(JobReconciliation.job_id == job_id).with_for_update())).scalars().all()
    if not recs:
        raise HTTPException(status_code=404, detail="No material reconciliation records for this job")

    has_variance = any(_f(r.variance_qty) != 0 for r in recs)
    if has_variance and not is_admin_or_keval(user):
        raise HTTPException(status_code=400, detail="Unexplained material variance exists. Authorized Admin approval required to close.")

    now = datetime.now(timezone.utc)
    for r in recs:
        r.status = "APPROVED_WITH_VARIANCE" if _f(r.variance_qty) != 0 else "BALANCED"
        r.approved_by = user.name or user.username
        r.approval_notes = approvalNotes
        r.closed_at = now
    await db.commit()
    return {"ok": True, "closedCount": len(recs)}


@router.get("/search")
async def global_material_search(
    q: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    stmt = (
        select(WarehouseInventory, Material, Warehouse)
        .join(Material, WarehouseInventory.material_id == Material.id)
        .join(Warehouse, WarehouseInventory.warehouse_id == Warehouse.id)
        .where(Material.is_active == True)
        .order_by(Material.name, Warehouse.id)
    )
    rows = (await db.execute(stmt)).all()
    term = q.strip().lower()

    results = []
    for inv, mat, wh in rows:
        rack = inv.rack_location or ""
        shelf = getattr(inv, "shelf", "") or ""
        bin_loc = getattr(inv, "bin", "") or ""
        barcode = getattr(mat, "barcode", "") or ""
        hay = f"{mat.sku} {mat.name} {mat.category} {wh.name} {rack} {shelf} {bin_loc} {barcode}".lower()
        if term and term not in hay:
            continue
        qty = _f(inv.quantity)
        res = _f(inv.reserved_quantity)
        results.append({
            "materialId": mat.id,
            "materialCode": mat.sku,
            "materialName": mat.name,
            "category": mat.category,
            "unit": mat.unit,
            "barcode": barcode,
            "warehouseId": wh.id,
            "warehouseName": wh.name,
            "warehouseRole": getattr(wh, "warehouse_role", "AUXILIARY"),
            "rack": rack or "—",
            "shelf": shelf or "—",
            "bin": bin_loc or "—",
            "totalQty": qty,
            "reservedQty": res,
            "availableQty": max(0.0, qty - res),
            "blockedQty": _f(getattr(inv, "blocked_quantity", 0)),
            "inTransitQty": _f(getattr(inv, "in_transit_quantity", 0)),
            "returnedQty": _f(getattr(inv, "returned_quantity", 0)),
        })
    return results


@router.get("/dashboard/alerts")
async def warehouse_dashboard_alerts(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    low_stock = int((await db.execute(select(func.count(func.distinct(StockAlert.material_id))).where(StockAlert.status == "OPEN"))).scalar() or 0)
    pending_tr = int((await db.execute(select(func.count(WarehouseTransfer.id)).where(WarehouseTransfer.status == "REQUESTED"))).scalar() or 0)
    awaiting_rec = int((await db.execute(select(func.count(WarehouseTransfer.id)).where(WarehouseTransfer.status == "IN_TRANSIT"))).scalar() or 0)
    uninspected_ret = int((await db.execute(select(func.count(MaterialReturn.id)).where(MaterialReturn.status == "QC_PENDING"))).scalar() or 0)
    scrap_pending = int((await db.execute(select(func.count(MaterialReturn.id)).where(MaterialReturn.scrap_rejected_qty > 0, MaterialReturn.status != "QC_COMPLETED"))).scalar() or 0)
    return {
        "lowStock": low_stock,
        "pendingTransferApproval": pending_tr,
        "awaitingWarehouseReceipt": awaiting_rec,
        "uninspectedReturns": uninspected_ret,
        "scrapApprovalPending": scrap_pending,
    }
