from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional, List
import asyncio
import json
import os
import re
import time
import urllib.parse
import urllib.request
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Header, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select, func, desc, or_, and_, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db, get_current_user, require_admin, is_admin_or_keval
from app.schemas import UserPayload
from app.models import Job, User
from app.models.warehouse import (
    Warehouse,
    Material,
    WarehouseInventory,
    MaterialTransaction,
    MaterialRequest,
    MaterialAllocation,
    StockAlert,
    WarehouseTransfer,
    MaterialReturn,
    MaterialImport,
    ProductionConsumption,
    JobBom,
    JobReconciliation,
    PurchaseRequirement,
    MaterialActivityLog,
)

router = APIRouter(prefix="/warehouse", tags=["Warehouse"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class WarehouseIn(BaseModel):
    code: Optional[str] = None
    name: str = Field(..., min_length=2, max_length=200)
    type: str = "General"
    address: str = ""
    city: str = ""
    state: str = "Gujarat"
    pincode: str = ""
    latitude: float
    longitude: float
    markerColor: str = "#C8102E"
    imageUrl: str = ""
    managerUserId: Optional[int] = None
    managerName: str = ""
    contactPhone: str = ""
    capacity: float = 1000
    capacityUnit: str = "units"
    isActive: bool = True
    warehouseRole: str = "AUXILIARY"


class WarehouseUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    markerColor: Optional[str] = None
    imageUrl: Optional[str] = None
    managerUserId: Optional[int] = None
    managerName: Optional[str] = None
    contactPhone: Optional[str] = None
    capacity: Optional[float] = None
    capacityUnit: Optional[str] = None
    isActive: Optional[bool] = None
    warehouseRole: Optional[str] = None


class MaterialIn(BaseModel):
    sku: Optional[str] = None
    name: str = Field(..., min_length=2, max_length=255)
    category: str = "Others"
    unit: str = "pcs"
    minimumStock: float = 10
    reorderQuantity: float = 25
    unitCost: float = 0
    defaultPurchaseLocation: str = ""
    description: str = ""
    jobNumber: str = ""
    warehouseId: Optional[int] = None
    openingQty: float = Field(default=0, ge=0)


class MaterialBulkRowIn(BaseModel):
    sku: Optional[str] = None
    name: str = ""
    jobNumber: str = ""
    category: str = "Others"
    unit: str = "pcs"
    minimumStock: float = 10
    openingQty: float = 0
    defaultPurchaseLocation: str = ""


class MaterialBulkAddIn(BaseModel):
    warehouseId: int
    rows: List[MaterialBulkRowIn]


class MaterialBulkDeleteIn(BaseModel):
    materialIds: List[int] = Field(..., min_length=1)


class InwardOutwardIn(BaseModel):
    warehouseId: int
    materialId: int
    quantity: float = Field(..., gt=0)
    jobId: Optional[int] = None
    jobNumber: str = ""
    projectName: str = ""
    department: str = ""
    referenceNo: str = ""
    purchaseLocation: str = ""
    vendorName: str = ""
    notes: str = ""
    idempotencyKey: Optional[str] = None


class TransferIn(BaseModel):
    fromWarehouseId: int
    toWarehouseId: int
    materialId: int
    quantity: float = Field(..., gt=0)
    jobNumber: str = ""
    referenceNo: str = ""
    purchaseLocation: str = ""
    vendorName: str = ""
    notes: str = ""
    idempotencyKey: Optional[str] = None


class AdjustmentIn(BaseModel):
    warehouseId: int
    materialId: int
    newQuantity: float = Field(..., ge=0)
    newReservedQuantity: Optional[float] = Field(default=None, ge=0)
    notes: str = Field(..., min_length=3)
    idempotencyKey: Optional[str] = None


class RequestItemIn(BaseModel):
    materialId: int
    requiredQty: float = Field(..., gt=0)


class MaterialRequestIn(BaseModel):
    jobId: Optional[int] = None
    jobNumber: str
    projectName: str = ""
    customerName: str = ""
    department: str
    warehouseId: int
    items: List[RequestItemIn]


class IssueItemIn(BaseModel):
    materialId: int
    issueQty: float = Field(..., gt=0)


class RequestIssueIn(BaseModel):
    items: List[IssueItemIn]
    notes: str = ""
    idempotencyKey: Optional[str] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _to_float(val) -> float:
    return float(val) if val is not None else 0.0


async def _sync_stock_alert(db: AsyncSession, warehouse_id: int, material: Material, current_qty: Decimal):
    """Ensure OPEN stock_alerts reflect current_qty vs material.minimum_stock."""
    min_stock = Decimal(str(material.minimum_stock or 0))
    existing = (
        await db.execute(
            select(StockAlert).where(
                StockAlert.warehouse_id == warehouse_id,
                StockAlert.material_id == material.id,
                StockAlert.status == "OPEN",
            )
        )
    ).scalars().first()

    if current_qty < min_stock:
        severity = (
            "OUT_OF_STOCK"
            if current_qty <= 0
            else ("CRITICAL" if current_qty <= min_stock * Decimal("0.5") else "LOW")
        )
        if existing:
            existing.current_stock = current_qty
            existing.minimum_stock = min_stock
            existing.severity = severity
        else:
            db.add(StockAlert(
                warehouse_id=warehouse_id,
                material_id=material.id,
                current_stock=current_qty,
                minimum_stock=min_stock,
                severity=severity,
                status="OPEN",
            ))
    elif existing:
        existing.status = "RESOLVED"
        existing.current_stock = current_qty
        existing.resolved_at = datetime.now(timezone.utc)


async def _get_or_lock_inventory(
    db: AsyncSession, warehouse_id: int, material_id: int, create_if_missing: bool = False
) -> WarehouseInventory | None:
    stmt = (
        select(WarehouseInventory)
        .where(
            WarehouseInventory.warehouse_id == warehouse_id,
            WarehouseInventory.material_id == material_id,
        )
        .with_for_update()
    )
    inv = (await db.execute(stmt)).scalars().first()
    if not inv and create_if_missing:
        inv = WarehouseInventory(
            warehouse_id=warehouse_id,
            material_id=material_id,
            quantity=Decimal("0"),
            reserved_quantity=Decimal("0"),
        )
        db.add(inv)
        await db.flush()
    return inv


async def _check_idempotency(db: AsyncSession, key: Optional[str]):
    if not key:
        return None
    return (
        await db.execute(
            select(MaterialTransaction).where(MaterialTransaction.idempotency_key == key)
        )
    ).scalars().first()


def _serialize_warehouse(
    w: Warehouse,
    total_stock: float = 0.0,
    reserved_stock: float = 0.0,
    low_stock_count: int = 0,
) -> dict:
    cap = _to_float(w.capacity)
    util = round((total_stock / cap) * 100, 1) if cap > 0 else 0.0
    return {
        "id": w.id,
        "code": w.code,
        "name": w.name,
        "type": w.type,
        "address": w.address,
        "city": w.city,
        "state": w.state,
        "pincode": w.pincode,
        "latitude": w.latitude,
        "longitude": w.longitude,
        "markerColor": w.marker_color,
        "imageUrl": w.image_url,
        "managerUserId": w.manager_user_id,
        "managerName": w.manager_name,
        "contactPhone": getattr(w, "contact_phone", "") or "",
        "capacity": cap,
        "capacityUnit": getattr(w, "capacity_unit", "units") or "units",
        "utilizationPct": min(100.0, util),
        "isActive": w.is_active,
        "warehouseRole": getattr(w, "warehouse_role", "AUXILIARY") or "AUXILIARY",
        "isDefaultMain": bool(getattr(w, "is_default_main", False)),
        "isDefaultProduction": bool(getattr(w, "is_default_production", False)),
        "totalStockQty": total_stock,
        "reservedStockQty": reserved_stock,
        "availableStockQty": max(0.0, total_stock - reserved_stock),
        "lowStockCount": low_stock_count,
        "status": (
            "Inactive"
            if not w.is_active
            else ("Low" if low_stock_count > 0 else "Healthy")
        ),
    }


# ---------------------------------------------------------------------------
# 1. Warehouse Locations (GPS & CRUD)
# ---------------------------------------------------------------------------

@router.get("/locations")
async def list_warehouses(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    warehouses = (await db.execute(select(Warehouse).order_by(Warehouse.id))).scalars().all()
    inv_rows = (
        await db.execute(
            select(
                WarehouseInventory.warehouse_id,
                func.coalesce(func.sum(WarehouseInventory.quantity), 0),
                func.coalesce(func.sum(WarehouseInventory.reserved_quantity), 0),
            ).group_by(WarehouseInventory.warehouse_id)
        )
    ).all()
    inv_sums = {wid: (qty, res) for wid, qty, res in inv_rows}
    alert_counts = dict(
        (
            await db.execute(
                select(StockAlert.warehouse_id, func.count(StockAlert.id))
                .where(StockAlert.status == "OPEN")
                .group_by(StockAlert.warehouse_id)
            )
        ).all()
    )
    return [
        _serialize_warehouse(
            w,
            total_stock=_to_float(inv_sums.get(w.id, (0, 0))[0]),
            reserved_stock=_to_float(inv_sums.get(w.id, (0, 0))[1]),
            low_stock_count=int(alert_counts.get(w.id, 0) or 0),
        )
        for w in warehouses
    ]


@router.get("/locations/{wh_id}/details")
async def warehouse_details(
    wh_id: int,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    w = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not w:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    inv_rows = (
        await db.execute(
            select(WarehouseInventory, Material)
            .join(Material, WarehouseInventory.material_id == Material.id)
            .where(WarehouseInventory.warehouse_id == wh_id)
            .order_by(Material.name)
        )
    ).all()

    total_stock = sum(_to_float(inv.quantity) for inv, _ in inv_rows)
    reserved_stock = sum(_to_float(inv.reserved_quantity) for inv, _ in inv_rows)
    low_count = sum(1 for inv, mat in inv_rows if _to_float(inv.quantity) < _to_float(mat.minimum_stock))

    tx_rows = (
        await db.execute(
            select(MaterialTransaction, Material)
            .join(Material, MaterialTransaction.material_id == Material.id)
            .where(
                or_(
                    MaterialTransaction.from_warehouse_id == wh_id,
                    MaterialTransaction.to_warehouse_id == wh_id,
                )
            )
            .order_by(desc(MaterialTransaction.created_at))
            .limit(20)
        )
    ).all()
    wh_map = {x.id: x.name for x in (await db.execute(select(Warehouse))).scalars().all()}

    # Resolve latest job number and sender name per material from incoming transactions at this warehouse
    inward_tx_rows = (
        await db.execute(
            select(MaterialTransaction)
            .where(
                MaterialTransaction.to_warehouse_id == wh_id,
                MaterialTransaction.transaction_type.in_(["INWARD", "TRANSFER"]),
            )
            .order_by(desc(MaterialTransaction.created_at))
        )
    ).scalars().all()
    job_by_mat = {}
    sender_by_mat = {}
    for tx in inward_tx_rows:
        if tx.material_id not in job_by_mat and getattr(tx, "job_number", ""):
            job_by_mat[tx.material_id] = tx.job_number
        if tx.material_id not in sender_by_mat and getattr(tx, "performed_by_name", ""):
            sender_by_mat[tx.material_id] = tx.performed_by_name

    def _resolve_job_no(mat_obj: Material) -> str:
        jn = job_by_mat.get(mat_obj.id, "")
        if not jn and mat_obj.description:
            m_job = re.search(r"JOB:([^\s\n]+)", mat_obj.description)
            if m_job:
                jn = m_job.group(1).strip()
        return jn

    return {
        "warehouse": _serialize_warehouse(w, total_stock, reserved_stock, low_count),
        "summary": {
            "totalMaterialTypes": len(inv_rows),
            "availableStock": max(0.0, total_stock - reserved_stock),
            "reservedStock": reserved_stock,
            "lowStockMaterials": low_count,
        },
        "materials": [
            {
                "materialId": mat.id,
                "sku": mat.sku,
                "jobNumber": _resolve_job_no(mat),
                "sentBy": sender_by_mat.get(mat.id, ""),
                "materialName": mat.name,
                "category": mat.category,
                "unit": mat.unit,
                "availableQty": max(0.0, _to_float(inv.quantity) - _to_float(inv.reserved_quantity)),
                "reservedQty": _to_float(inv.reserved_quantity),
                "totalQty": _to_float(inv.quantity),
                "minimumStock": _to_float(mat.minimum_stock),
                "lastUpdated": inv.updated_at.isoformat() if inv.updated_at else None,
            }
            for inv, mat in inv_rows
        ],
        "recentTransactions": [
            {
                "id": tx.id,
                "transactionType": tx.transaction_type,
                "materialName": mat.name,
                "quantity": _to_float(tx.quantity),
                "fromLocation": wh_map.get(tx.from_warehouse_id, tx.purchase_location or "External"),
                "toLocation": wh_map.get(tx.to_warehouse_id, tx.department or "Job Site"),
                "performedByName": tx.performed_by_name,
                "createdAt": tx.created_at.isoformat() if tx.created_at else None,
            }
            for tx, mat in tx_rows
        ],
    }


@router.post("/locations")
async def create_warehouse(
    payload: WarehouseIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    code_val = (payload.code or "").strip() or f"WH-{uuid.uuid4().hex[:6].upper()}"
    dup = (await db.execute(select(Warehouse).where(Warehouse.code == code_val))).scalars().first()
    if dup:
        raise HTTPException(status_code=400, detail=f"Warehouse code '{code_val}' already exists.")

    wh = Warehouse(
        code=code_val,
        name=payload.name.strip(),
        type=payload.type,
        address=payload.address,
        city=payload.city,
        state=payload.state,
        pincode=payload.pincode,
        latitude=payload.latitude,
        longitude=payload.longitude,
        marker_color=payload.markerColor,
        image_url=payload.imageUrl,
        manager_user_id=payload.managerUserId,
        manager_name=payload.managerName,
        contact_phone=payload.contactPhone,
        capacity=Decimal(str(payload.capacity)),
        capacity_unit=payload.capacityUnit or "units",
        is_active=payload.isActive,
        warehouse_role=payload.warehouseRole or "AUXILIARY",
    )
    db.add(wh)
    await db.commit()
    await db.refresh(wh)
    return _serialize_warehouse(wh)


@router.delete("/locations/{wh_id}")
async def delete_warehouse(
    wh_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    stock_sum = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)).where(
                    WarehouseInventory.warehouse_id == wh_id
                )
            )
        ).scalar()
    )
    open_reqs = int(
        (
            await db.execute(
                select(func.count(MaterialRequest.id)).where(
                    MaterialRequest.warehouse_id == wh_id,
                    MaterialRequest.status.in_(["PENDING", "APPROVED", "PARTIALLY_ISSUED"]),
                )
            )
        ).scalar() or 0
    )

    if not force and (stock_sum > 0 or open_reqs > 0):
        raise HTTPException(
            status_code=400,
            detail=f"Warehouse '{wh.name}' has {stock_sum} stock units and {open_reqs} open requests. Confirm force delete to proceed.",
        )

    await db.execute(delete(StockAlert).where(StockAlert.warehouse_id == wh_id))
    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.warehouse_id == wh_id))
    await db.execute(delete(MaterialRequest).where(MaterialRequest.warehouse_id == wh_id))
    await db.execute(delete(WarehouseInventory).where(WarehouseInventory.warehouse_id == wh_id))
    await db.delete(wh)
    await db.commit()
    return {"ok": True, "deletedId": wh_id}


@router.put("/locations/{wh_id}")
async def update_warehouse(
    wh_id: int,
    payload: WarehouseUpdate,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    field_map = {
        "name": "name",
        "type": "type",
        "address": "address",
        "city": "city",
        "state": "state",
        "pincode": "pincode",
        "latitude": "latitude",
        "longitude": "longitude",
        "markerColor": "marker_color",
        "imageUrl": "image_url",
        "managerUserId": "manager_user_id",
        "managerName": "manager_name",
        "contactPhone": "contact_phone",
        "capacityUnit": "capacity_unit",
        "isActive": "is_active",
        "warehouseRole": "warehouse_role",
    }
    data = payload.model_dump(exclude_unset=True)
    for k, col in field_map.items():
        if k in data:
            setattr(wh, col, data[k])
    if "capacity" in data and data["capacity"] is not None:
        wh.capacity = Decimal(str(data["capacity"]))

    await db.commit()
    await db.refresh(wh)
    return _serialize_warehouse(wh)


@router.delete("/locations/{wh_id}")
async def delete_warehouse(
    wh_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    stock_sum = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)).where(
                    WarehouseInventory.warehouse_id == wh_id
                )
            )
        ).scalar()
    )
    open_reqs = int(
        (
            await db.execute(
                select(func.count(MaterialRequest.id)).where(
                    MaterialRequest.warehouse_id == wh_id,
                    MaterialRequest.status.in_(["PENDING", "APPROVED", "PARTIALLY_ISSUED"]),
                )
            )
        ).scalar() or 0
    )

    if not force and (stock_sum > 0 or open_reqs > 0):
        raise HTTPException(
            status_code=400,
            detail=f"Warehouse '{wh.name}' has {stock_sum} stock units and {open_reqs} open requests. Confirm force delete to proceed.",
        )

    await db.execute(delete(StockAlert).where(StockAlert.warehouse_id == wh_id))
    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.warehouse_id == wh_id))
    await db.execute(delete(MaterialRequest).where(MaterialRequest.warehouse_id == wh_id))
    await db.execute(delete(WarehouseInventory).where(WarehouseInventory.warehouse_id == wh_id))
    await db.delete(wh)
    await db.commit()
    return {"ok": True, "deletedId": wh_id}


@router.patch("/locations/{wh_id}/status")
async def toggle_warehouse_status(
    wh_id: int,
    isActive: bool,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")
    wh.is_active = isActive
    await db.commit()
    await db.refresh(wh)
    return _serialize_warehouse(wh)


@router.delete("/locations/{wh_id}")
async def delete_warehouse(
    wh_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == wh_id))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    stock_sum = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)).where(
                    WarehouseInventory.warehouse_id == wh_id
                )
            )
        ).scalar()
    )
    open_reqs = int(
        (
            await db.execute(
                select(func.count(MaterialRequest.id)).where(
                    MaterialRequest.warehouse_id == wh_id,
                    MaterialRequest.status.in_(["PENDING", "APPROVED", "PARTIALLY_ISSUED"]),
                )
            )
        ).scalar() or 0
    )

    if not force and (stock_sum > 0 or open_reqs > 0):
        raise HTTPException(
            status_code=400,
            detail=f"Warehouse '{wh.name}' has {stock_sum} stock units and {open_reqs} open requests. Confirm force delete to proceed.",
        )

    await db.execute(delete(StockAlert).where(StockAlert.warehouse_id == wh_id))
    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.warehouse_id == wh_id))
    await db.execute(delete(MaterialRequest).where(MaterialRequest.warehouse_id == wh_id))
    await db.execute(delete(WarehouseInventory).where(WarehouseInventory.warehouse_id == wh_id))
    await db.delete(wh)
    await db.commit()
    return {"ok": True, "deletedId": wh_id}


# ---------------------------------------------------------------------------
# 2. Materials & Inventory
# ---------------------------------------------------------------------------

@router.get("/materials")
async def list_materials(
    category: Optional[str] = None,
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    stmt = select(Material).where(Material.is_active == True)
    if category and category != "All":
        stmt = stmt.where(Material.category == category)
    if search:
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(Material.name.ilike(q), Material.sku.ilike(q)))
    rows = (await db.execute(stmt.order_by(Material.name))).scalars().all()
    return [
        {
            "id": m.id,
            "sku": m.sku,
            "name": m.name,
            "category": m.category,
            "unit": m.unit,
            "minimumStock": _to_float(m.minimum_stock),
            "reorderQuantity": _to_float(m.reorder_quantity),
            "unitCost": _to_float(m.unit_cost),
            "defaultPurchaseLocation": getattr(m, "default_purchase_location", "") or "",
            "description": m.description,
        }
        for m in rows
    ]


def _generate_sku(name: str) -> str:
    slug = re.sub(r"[^A-Z0-9]+", "-", (name or "MAT").upper()).strip("-")[:10] or "MAT"
    return f"MAT-{slug}-{uuid.uuid4().hex[:5].upper()}"


@router.post("/materials")
async def create_material(
    payload: MaterialIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    raw_sku = (payload.sku or "").strip()
    sku_val = raw_sku if raw_sku else _generate_sku(payload.name)
    dup = (await db.execute(select(Material).where(Material.sku == sku_val))).scalars().first()
    if dup:
        if raw_sku:
            raise HTTPException(status_code=400, detail=f"SKU '{sku_val}' already exists.")
        sku_val = f"{sku_val}-{uuid.uuid4().hex[:3].upper()}"

    job_no = (payload.jobNumber or "").strip()
    desc_val = (payload.description or "").strip()
    if job_no and f"JOB:{job_no}" not in desc_val:
        desc_val = f"JOB:{job_no}\n{desc_val}".strip()

    mat = Material(
        sku=sku_val,
        name=payload.name.strip(),
        category=payload.category,
        unit=payload.unit or "pcs",
        minimum_stock=Decimal(str(payload.minimumStock)),
        reorder_quantity=Decimal(str(payload.reorderQuantity)),
        unit_cost=Decimal(str(payload.unitCost)),
        default_purchase_location=payload.defaultPurchaseLocation,
        description=desc_val,
    )
    db.add(mat)
    await db.flush()

    if payload.warehouseId:
        wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
        if not wh:
            raise HTTPException(status_code=404, detail="Selected warehouse not found.")
        inv = await _get_or_lock_inventory(db, wh.id, mat.id, create_if_missing=True)
        add_qty = Decimal(str(payload.openingQty or 0))
        if add_qty > 0:
            inv.quantity = Decimal(str(inv.quantity)) + add_qty
            inv.last_movement_at = datetime.now(timezone.utc)
            db.add(MaterialTransaction(
                idempotency_key=f"mat-add-{mat.id}-{wh.id}-{uuid.uuid4().hex[:6]}",
                transaction_type="INWARD",
                material_id=mat.id,
                to_warehouse_id=wh.id,
                quantity=add_qty,
                balance_after_to=inv.quantity,
                job_number=job_no,
                purchase_location=payload.defaultPurchaseLocation or "",
                notes=f"Opening stock added with new material in {wh.name}",
                performed_by_user_id=user.id,
                performed_by_name=user.name or user.username,
            ))
        await _sync_stock_alert(db, wh.id, mat, inv.quantity)

    await db.commit()
    await db.refresh(mat)
    return {"id": mat.id, "sku": mat.sku, "name": mat.name, "category": mat.category, "unit": mat.unit}


@router.post("/materials/bulk-add")
async def bulk_add_materials(
    payload: MaterialBulkAddIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Selected warehouse not found.")

    added = 0
    updated = 0
    skipped = 0
    now = datetime.now(timezone.utc)

    for row in payload.rows:
        job_no = (row.jobNumber or "").strip()
        name = (row.name or "").strip() or job_no
        if not name:
            skipped += 1
            continue

        raw_sku = (row.sku or "").strip()
        mat = None
        if raw_sku:
            mat = (await db.execute(select(Material).where(Material.sku == raw_sku))).scalars().first()
        if not mat:
            mat = (await db.execute(select(Material).where(func.lower(Material.name) == name.lower()))).scalars().first()

        if mat:
            if job_no and f"JOB:{job_no}" not in (mat.description or ""):
                mat.description = f"JOB:{job_no}\n{(mat.description or '').strip()}".strip()
            updated += 1
        else:
            sku_val = raw_sku if raw_sku else _generate_sku(name)
            mat = Material(
                sku=sku_val,
                name=name,
                category=(row.category or "Others").strip(),
                unit=(row.unit or "pcs").strip(),
                minimum_stock=Decimal(str(max(0.0, float(row.minimumStock or 10)))),
                reorder_quantity=Decimal("25"),
                unit_cost=Decimal("0"),
                default_purchase_location=(row.defaultPurchaseLocation or "").strip(),
                description=f"JOB:{job_no}" if job_no else "",
            )
            db.add(mat)
            await db.flush()
            added += 1

        inv = await _get_or_lock_inventory(db, wh.id, mat.id, create_if_missing=True)
        add_qty = Decimal(str(max(0.0, float(row.openingQty or 0))))
        if add_qty > 0:
            inv.quantity = Decimal(str(inv.quantity)) + add_qty
            inv.last_movement_at = now
            db.add(MaterialTransaction(
                idempotency_key=f"mat-bulk-{mat.id}-{wh.id}-{uuid.uuid4().hex[:6]}",
                transaction_type="INWARD",
                material_id=mat.id,
                to_warehouse_id=wh.id,
                quantity=add_qty,
                balance_after_to=inv.quantity,
                job_number=job_no,
                purchase_location=(row.defaultPurchaseLocation or "").strip(),
                notes=f"Direct Excel import into {wh.name}",
                performed_by_user_id=user.id,
                performed_by_name=user.name or user.username,
            ))
        await _sync_stock_alert(db, wh.id, mat, inv.quantity)

    await db.commit()
    return {"ok": True, "added": added, "updated": updated, "skipped": skipped, "warehouseName": wh.name}


@router.post("/materials/{material_id}/document")
async def upload_material_pdf(
    material_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    mat = (await db.execute(select(Material).where(Material.id == material_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")

    filename = file.filename or "document.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed.")

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", filename)
    uploads_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "uploads", "materials")
    os.makedirs(uploads_dir, exist_ok=True)
    stored_name = f"{material_id}_{uuid.uuid4().hex[:6]}_{safe_name}"
    dest_path = os.path.join(uploads_dir, stored_name)

    content = await file.read()
    with open(dest_path, "wb") as f:
        f.write(content)

    doc_url = f"/uploads/materials/{stored_name}"
    existing_desc = (mat.description or "").strip()
    if doc_url not in existing_desc:
        mat.description = f"{existing_desc}\nPDF: {doc_url}".strip()
        await db.commit()

    return {"ok": True, "materialId": material_id, "documentUrl": doc_url, "fileName": filename}


@router.delete("/materials/{material_id}")
async def delete_material(
    material_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    mat = (await db.execute(select(Material).where(Material.id == material_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")

    stock_sum = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)).where(
                    WarehouseInventory.material_id == material_id
                )
            )
        ).scalar()
    )
    if not force and stock_sum > 0:
        raise HTTPException(
            status_code=400,
            detail=f"Material '{mat.name}' still has {stock_sum} units in stock. Confirm force delete to remove it.",
        )

    await db.execute(delete(StockAlert).where(StockAlert.material_id == material_id))
    await db.execute(delete(PurchaseRequirement).where(PurchaseRequirement.material_id == material_id))
    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.material_id == material_id))
    await db.execute(delete(MaterialTransaction).where(MaterialTransaction.material_id == material_id))
    await db.execute(delete(WarehouseTransfer).where(WarehouseTransfer.material_id == material_id))
    await db.execute(delete(ProductionConsumption).where(ProductionConsumption.material_id == material_id))
    await db.execute(delete(MaterialReturn).where(MaterialReturn.material_id == material_id))
    await db.execute(delete(JobReconciliation).where(JobReconciliation.material_id == material_id))
    await db.execute(delete(JobBom).where(JobBom.material_id == material_id))
    await db.execute(delete(WarehouseInventory).where(WarehouseInventory.material_id == material_id))
    await db.delete(mat)
    await db.commit()
    return {"ok": True, "deletedId": material_id}


@router.post("/materials/bulk-delete")
async def bulk_delete_materials(
    payload: MaterialBulkDeleteIn,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(require_admin),
):
    ids = list({int(mid) for mid in payload.materialIds if mid is not None})
    if not ids:
        raise HTTPException(status_code=400, detail="No material IDs provided.")

    try:
        # Delete all dependent rows in single set-based SQL statements (fast & FK-safe)
        await db.execute(delete(StockAlert).where(StockAlert.material_id.in_(ids)))
        await db.execute(delete(PurchaseRequirement).where(PurchaseRequirement.material_id.in_(ids)))
        await db.execute(delete(MaterialAllocation).where(MaterialAllocation.material_id.in_(ids)))
        await db.execute(delete(MaterialTransaction).where(MaterialTransaction.material_id.in_(ids)))
        await db.execute(delete(WarehouseTransfer).where(WarehouseTransfer.material_id.in_(ids)))
        await db.execute(delete(ProductionConsumption).where(ProductionConsumption.material_id.in_(ids)))
        await db.execute(delete(MaterialReturn).where(MaterialReturn.material_id.in_(ids)))
        await db.execute(delete(JobReconciliation).where(JobReconciliation.material_id.in_(ids)))
        await db.execute(delete(JobBom).where(JobBom.material_id.in_(ids)))
        await db.execute(delete(WarehouseInventory).where(WarehouseInventory.material_id.in_(ids)))
        result = await db.execute(delete(Material).where(Material.id.in_(ids)))
        await db.commit()
        return {"ok": True, "deletedCount": result.rowcount or len(ids)}
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Bulk delete failed: {exc}")


@router.get("/inventory/locations")
async def inventory_locations_flat(
    search: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    """Flat location-wise material rows for Material Location Tracking & GPS filtering."""
    stmt = (
        select(Material, WarehouseInventory, Warehouse)
        .outerjoin(WarehouseInventory, WarehouseInventory.material_id == Material.id)
        .outerjoin(Warehouse, WarehouseInventory.warehouse_id == Warehouse.id)
        .where(Material.is_active == True)
        .order_by(Material.name, Warehouse.id)
    )
    if category and category != "All":
        stmt = stmt.where(Material.category == category)
    rows = (await db.execute(stmt)).all()

    # Latest inward purchase location & job number per material
    inward_rows = (
        await db.execute(
            select(MaterialTransaction)
            .where(MaterialTransaction.transaction_type == "INWARD")
            .order_by(desc(MaterialTransaction.created_at))
        )
    ).scalars().all()
    last_purchase_by_mat = {}
    last_job_by_mat = {}
    for tx in inward_rows:
        if tx.material_id not in last_purchase_by_mat:
            loc = getattr(tx, "purchase_location", "") or getattr(tx, "vendor_name", "")
            if loc:
                last_purchase_by_mat[tx.material_id] = loc
        if tx.material_id not in last_job_by_mat and getattr(tx, "job_number", ""):
            last_job_by_mat[tx.material_id] = tx.job_number

    q = (search or "").strip().lower()
    result = []
    in_stock_cnt = 0
    low_stock_cnt = 0
    out_of_stock_cnt = 0

    for mat, inv, wh in rows:
        total_qty = _to_float(inv.quantity) if inv else 0.0
        res_qty = _to_float(inv.reserved_quantity) if inv else 0.0
        avail_qty = max(0.0, total_qty - res_qty)
        min_stock = _to_float(mat.minimum_stock)
        purchase_loc = last_purchase_by_mat.get(mat.id) or getattr(mat, "default_purchase_location", "") or "—"
        job_no = last_job_by_mat.get(mat.id, "")
        if not job_no and mat.description:
            m_job = re.search(r"JOB:([^\s\n]+)", mat.description)
            if m_job:
                job_no = m_job.group(1).strip()
        wh_name = wh.name if wh else "Unassigned"
        wh_city = wh.city if wh else "—"

        if total_qty <= 0:
            st = "Out of Stock"
            out_of_stock_cnt += 1
        elif total_qty < min_stock:
            st = "Low Stock"
            low_stock_cnt += 1
        else:
            st = "In Stock"
            in_stock_cnt += 1

        if q:
            haystack = f"{job_no} {mat.sku} {mat.name} {mat.category} {wh_name} {wh_city} {purchase_loc}".lower()
            if q not in haystack:
                continue
        if status and status != "ALL" and st != status:
            continue

        result.append({
            "inventoryId": inv.id if inv else f"mat-{mat.id}",
            "materialId": mat.id,
            "sku": mat.sku,
            "jobNumber": job_no,
            "materialName": mat.name,
            "category": mat.category,
            "unit": mat.unit,
            "purchaseLocation": purchase_loc,
            "warehouseId": wh.id if wh else None,
            "warehouseName": wh_name,
            "city": wh_city,
            "latitude": wh.latitude if wh else None,
            "longitude": wh.longitude if wh else None,
            "availableQty": avail_qty,
            "reservedQty": res_qty,
            "totalQty": total_qty,
            "minimumStock": min_stock,
            "stockStatus": st,
            "lastUpdated": inv.updated_at.isoformat() if (inv and inv.updated_at) else None,
        })

    return {
        "summary": {
            "inStock": in_stock_cnt,
            "lowStock": low_stock_cnt,
            "outOfStock": out_of_stock_cnt,
        },
        "rows": result,
    }


@router.get("/inventory/by-location")
async def inventory_by_location(
    search: Optional[str] = None,
    category: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    warehouses = (await db.execute(select(Warehouse).where(Warehouse.is_active == True).order_by(Warehouse.id))).scalars().all()
    mat_stmt = select(Material).where(Material.is_active == True)
    if category and category != "All":
        mat_stmt = mat_stmt.where(Material.category == category)
    if search:
        q = f"%{search.strip()}%"
        mat_stmt = mat_stmt.where(or_(Material.name.ilike(q), Material.sku.ilike(q)))
    materials = (await db.execute(mat_stmt.order_by(Material.name))).scalars().all()

    inv_rows = (await db.execute(select(WarehouseInventory))).scalars().all()
    inv_map = {(r.material_id, r.warehouse_id): r for r in inv_rows}

    rows = []
    for m in materials:
        by_wh = {}
        total_qty = 0.0
        total_reserved = 0.0
        for w in warehouses:
            inv = inv_map.get((m.id, w.id))
            qty = _to_float(inv.quantity) if inv else 0.0
            res = _to_float(inv.reserved_quantity) if inv else 0.0
            by_wh[str(w.id)] = {"quantity": qty, "reserved": res, "available": max(0.0, qty - res)}
            total_qty += qty
            total_reserved += res
        rows.append({
            "materialId": m.id,
            "sku": m.sku,
            "materialName": m.name,
            "category": m.category,
            "unit": m.unit,
            "minimumStock": _to_float(m.minimum_stock),
            "totalQuantity": total_qty,
            "totalReserved": total_reserved,
            "byWarehouse": by_wh,
        })

    return {
        "warehouses": [{"id": w.id, "code": w.code, "name": w.name} for w in warehouses],
        "rows": rows,
    }


@router.get("/inventory/materials/{material_id}")
async def material_detail(
    material_id: int,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    mat = (await db.execute(select(Material).where(Material.id == material_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found")

    warehouses = {w.id: w for w in (await db.execute(select(Warehouse).order_by(Warehouse.id))).scalars().all()}
    invs = (
        await db.execute(select(WarehouseInventory).where(WarehouseInventory.material_id == material_id))
    ).scalars().all()
    txs = (
        await db.execute(
            select(MaterialTransaction)
            .where(MaterialTransaction.material_id == material_id)
            .order_by(desc(MaterialTransaction.created_at))
            .limit(25)
        )
    ).scalars().all()

    def _fmt_tx(t):
        if not t:
            return None
        return {
            "id": t.id,
            "transactionType": t.transaction_type,
            "quantity": _to_float(t.quantity),
            "fromWarehouse": warehouses[t.from_warehouse_id].name if t.from_warehouse_id in warehouses else (getattr(t, "purchase_location", "") or "External"),
            "toWarehouse": warehouses[t.to_warehouse_id].name if t.to_warehouse_id in warehouses else (t.department or "Job Site"),
            "purchaseLocation": getattr(t, "purchase_location", "") or "",
            "vendorName": getattr(t, "vendor_name", "") or "",
            "jobNumber": t.job_number,
            "referenceNo": t.reference_no,
            "performedByName": t.performed_by_name,
            "createdAt": t.created_at.isoformat() if t.created_at else None,
        }

    last_inward = next((t for t in txs if t.transaction_type == "INWARD"), None)
    last_outward = next((t for t in txs if t.transaction_type in ("OUTWARD", "ALLOCATION_ISSUE")), None)
    last_transfer = next((t for t in txs if t.transaction_type == "TRANSFER"), None)

    return {
        "material": {
            "id": mat.id,
            "sku": mat.sku,
            "name": mat.name,
            "category": mat.category,
            "unit": mat.unit,
            "minimumStock": _to_float(mat.minimum_stock),
            "reorderQuantity": _to_float(mat.reorder_quantity),
            "unitCost": _to_float(mat.unit_cost),
            "defaultPurchaseLocation": getattr(mat, "default_purchase_location", "") or "",
            "description": mat.description,
        },
        "lastInward": _fmt_tx(last_inward),
        "lastOutward": _fmt_tx(last_outward),
        "lastTransfer": _fmt_tx(last_transfer),
        "stockByWarehouse": [
            {
                "warehouseId": inv.warehouse_id,
                "warehouseName": warehouses[inv.warehouse_id].name if inv.warehouse_id in warehouses else "",
                "city": warehouses[inv.warehouse_id].city if inv.warehouse_id in warehouses else "",
                "quantity": _to_float(inv.quantity),
                "reservedQuantity": _to_float(inv.reserved_quantity),
                "availableQuantity": max(0.0, _to_float(inv.quantity) - _to_float(inv.reserved_quantity)),
                "rackLocation": inv.rack_location,
            }
            for inv in invs
        ],
        "recentTransactions": [_fmt_tx(t) for t in txs],
    }


# ---------------------------------------------------------------------------
# 3. Transactional Stock Movements (Inward, Outward, Transfer, Adjustment)
# ---------------------------------------------------------------------------

@router.post("/transactions/inward")
async def record_inward(
    payload: InwardOutwardIn,
    x_idempotency_key: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    idem_key = payload.idempotencyKey or x_idempotency_key
    existing_tx = await _check_idempotency(db, idem_key)
    if existing_tx:
        return {"ok": True, "duplicate": True, "transactionId": existing_tx.id}

    mat = (await db.execute(select(Material).where(Material.id == payload.materialId))).scalars().first()
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
    if not mat or not wh:
        raise HTTPException(status_code=404, detail="Material or Warehouse not found")

    qty = Decimal(str(payload.quantity))
    inv = await _get_or_lock_inventory(db, wh.id, mat.id, create_if_missing=True)
    inv.quantity = Decimal(str(inv.quantity)) + qty
    inv.last_movement_at = datetime.now(timezone.utc)

    tx = MaterialTransaction(
        idempotency_key=idem_key,
        transaction_type="INWARD",
        material_id=mat.id,
        to_warehouse_id=wh.id,
        quantity=qty,
        balance_after_to=inv.quantity,
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        project_name=payload.projectName,
        department=payload.department,
        reference_no=payload.referenceNo,
        purchase_location=payload.purchaseLocation,
        vendor_name=payload.vendorName,
        notes=payload.notes,
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    )
    db.add(tx)
    await _sync_stock_alert(db, wh.id, mat, inv.quantity)
    await db.commit()
    await db.refresh(tx)
    return {"ok": True, "transactionId": tx.id, "newQuantity": _to_float(inv.quantity)}


@router.post("/transactions/outward")
async def record_outward(
    payload: InwardOutwardIn,
    x_idempotency_key: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    idem_key = payload.idempotencyKey or x_idempotency_key
    existing_tx = await _check_idempotency(db, idem_key)
    if existing_tx:
        return {"ok": True, "duplicate": True, "transactionId": existing_tx.id}

    mat = (await db.execute(select(Material).where(Material.id == payload.materialId))).scalars().first()
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
    if not mat or not wh:
        raise HTTPException(status_code=404, detail="Material or Warehouse not found")

    qty = Decimal(str(payload.quantity))
    inv = await _get_or_lock_inventory(db, wh.id, mat.id, create_if_missing=False)
    current_qty = Decimal(str(inv.quantity)) if inv else Decimal("0")
    reserved = Decimal(str(inv.reserved_quantity)) if inv else Decimal("0")
    available = current_qty - reserved
    if not inv or available < qty:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient available stock in {wh.name}. Available: {_to_float(available)}, Requested: {_to_float(qty)}",
        )

    inv.quantity = current_qty - qty
    inv.last_movement_at = datetime.now(timezone.utc)

    tx = MaterialTransaction(
        idempotency_key=idem_key,
        transaction_type="OUTWARD",
        material_id=mat.id,
        from_warehouse_id=wh.id,
        quantity=qty,
        balance_after_from=inv.quantity,
        job_id=payload.jobId,
        job_number=payload.jobNumber,
        project_name=payload.projectName,
        department=payload.department,
        reference_no=payload.referenceNo,
        purchase_location=payload.purchaseLocation,
        vendor_name=payload.vendorName,
        notes=payload.notes,
        performed_by_user_id=user.id,
        performed_by_name=user.name or user.username,
    )
    db.add(tx)
    await _sync_stock_alert(db, wh.id, mat, inv.quantity)
    await db.commit()
    await db.refresh(tx)
    return {"ok": True, "transactionId": tx.id, "newQuantity": _to_float(inv.quantity)}


@router.post("/transactions/transfer")
async def record_transfer(
    payload: TransferIn,
    x_idempotency_key: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    if payload.fromWarehouseId == payload.toWarehouseId:
        raise HTTPException(status_code=400, detail="Source and destination warehouses must be different.")

    idem_key = payload.idempotencyKey or x_idempotency_key
    existing_tx = await _check_idempotency(db, idem_key)
    if existing_tx:
        return {"ok": True, "duplicate": True, "transactionId": existing_tx.id}

    mat = (await db.execute(select(Material).where(Material.id == payload.materialId))).scalars().first()
    from_wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.fromWarehouseId))).scalars().first()
    to_wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.toWarehouseId))).scalars().first()
    if not mat or not from_wh or not to_wh:
        raise HTTPException(status_code=404, detail="Material or Warehouse not found")

    qty = Decimal(str(payload.quantity))

    # Lock in deterministic warehouse_id order to avoid deadlocks
    if from_wh.id < to_wh.id:
        from_inv = await _get_or_lock_inventory(db, from_wh.id, mat.id, create_if_missing=False)
        to_inv = await _get_or_lock_inventory(db, to_wh.id, mat.id, create_if_missing=True)
    else:
        to_inv = await _get_or_lock_inventory(db, to_wh.id, mat.id, create_if_missing=True)
        from_inv = await _get_or_lock_inventory(db, from_wh.id, mat.id, create_if_missing=False)

    available = (Decimal(str(from_inv.quantity)) - Decimal(str(from_inv.reserved_quantity))) if from_inv else Decimal("0")
    if not from_inv or available < qty:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient stock in {from_wh.name}. Available: {_to_float(available)}",
        )

    now = datetime.now(timezone.utc)
    from_inv.quantity = Decimal(str(from_inv.quantity)) - qty
    from_inv.last_movement_at = now
    to_inv.quantity = Decimal(str(to_inv.quantity)) + qty
    to_inv.last_movement_at = now

    actor = user.name or user.username
    ref_no = payload.referenceNo or f"TR-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    job_no = (payload.jobNumber or "").strip()
    if not job_no and mat.description:
        m_job = re.search(r"JOB:([^\s\n]+)", mat.description)
        if m_job:
            job_no = m_job.group(1).strip()

    tx = MaterialTransaction(
        idempotency_key=idem_key,
        transaction_type="TRANSFER",
        material_id=mat.id,
        from_warehouse_id=from_wh.id,
        to_warehouse_id=to_wh.id,
        quantity=qty,
        balance_after_from=from_inv.quantity,
        balance_after_to=to_inv.quantity,
        job_number=job_no,
        reference_no=ref_no,
        purchase_location=payload.purchaseLocation or "",
        vendor_name=payload.vendorName or "",
        notes=payload.notes,
        performed_by_user_id=user.id,
        performed_by_name=actor,
    )
    db.add(tx)
    # Mirror into WarehouseTransfer so /admin/warehouse?tab=production automatically shows it
    db.add(WarehouseTransfer(
        transfer_ref=ref_no,
        direction="MAIN_TO_PROD",
        from_warehouse_id=from_wh.id,
        to_warehouse_id=to_wh.id,
        job_number=job_no,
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
        notes=payload.notes or f"Direct transfer from {from_wh.name} to {to_wh.name}",
    ))
    await _sync_stock_alert(db, from_wh.id, mat, from_inv.quantity)
    await _sync_stock_alert(db, to_wh.id, mat, to_inv.quantity)
    db.add(MaterialActivityLog(
        event_type="STOCK_TRANSFERRED",
        entity_type="material_transaction",
        entity_id=None,
        job_number=job_no,
        warehouse_id=to_wh.id,
        material_id=mat.id,
        quantity=qty,
        description=f"Transferred {qty} {mat.unit or 'pcs'} of {mat.name} from {from_wh.name} to {to_wh.name}.",
        actor_user_id=user.id,
        actor_name=actor,
    ))
    await db.commit()
    await db.refresh(tx)
    return {"ok": True, "transactionId": tx.id, "transferRef": ref_no}


@router.post("/transactions/adjustment")
async def record_adjustment(
    payload: AdjustmentIn,
    x_idempotency_key: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    idem_key = payload.idempotencyKey or x_idempotency_key
    existing_tx = await _check_idempotency(db, idem_key)
    if existing_tx:
        return {"ok": True, "duplicate": True, "transactionId": existing_tx.id}

    mat = (await db.execute(select(Material).where(Material.id == payload.materialId))).scalars().first()
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
    if not mat or not wh:
        raise HTTPException(status_code=404, detail="Material or Warehouse not found")

    inv = await _get_or_lock_inventory(db, wh.id, mat.id, create_if_missing=True)
    old_qty = Decimal(str(inv.quantity))
    old_res = Decimal(str(inv.reserved_quantity or 0))
    new_qty = Decimal(str(payload.newQuantity))
    new_res = Decimal(str(payload.newReservedQuantity)) if payload.newReservedQuantity is not None else old_res

    if new_res > new_qty:
        raise HTTPException(
            status_code=400,
            detail=f"Reserved quantity ({_to_float(new_res)}) cannot exceed total stock ({_to_float(new_qty)}).",
        )

    diff = abs(new_qty - old_qty)
    res_diff = abs(new_res - old_res)
    if diff == 0 and res_diff == 0:
        return {"ok": True, "message": "No quantity change", "newQuantity": _to_float(new_qty), "newReservedQuantity": _to_float(new_res)}

    inv.quantity = new_qty
    inv.reserved_quantity = new_res
    inv.last_movement_at = datetime.now(timezone.utc)

    if diff > 0:
        tx = MaterialTransaction(
            idempotency_key=idem_key,
            transaction_type="ADJUSTMENT",
            material_id=mat.id,
            from_warehouse_id=wh.id if new_qty < old_qty else None,
            to_warehouse_id=wh.id if new_qty > old_qty else None,
            quantity=diff,
            balance_after_from=new_qty if new_qty < old_qty else None,
            balance_after_to=new_qty if new_qty > old_qty else None,
            notes=payload.notes,
            performed_by_user_id=user.id,
            performed_by_name=user.name or user.username,
        )
        db.add(tx)
    elif res_diff > 0:
        tx = MaterialTransaction(
            idempotency_key=idem_key,
            transaction_type="ADJUSTMENT",
            material_id=mat.id,
            to_warehouse_id=wh.id,
            quantity=res_diff,
            balance_after_to=new_qty,
            notes=payload.notes or f"Reserved adjusted from {_to_float(old_res)} to {_to_float(new_res)}",
            performed_by_user_id=user.id,
            performed_by_name=user.name or user.username,
        )
        db.add(tx)

    await _sync_stock_alert(db, wh.id, mat, new_qty)
    await db.commit()
    return {"ok": True, "newQuantity": _to_float(new_qty), "newReservedQuantity": _to_float(new_res)}


# ---------------------------------------------------------------------------
# 4. Job Planning Integration (Lookup, Material Requests & Allocations)
# ---------------------------------------------------------------------------

@router.get("/jobs/lookup")
async def lookup_jobs(
    search: str = "",
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    stmt = select(Job).order_by(desc(Job.id)).limit(25)
    if search.strip():
        q = f"%{search.strip()}%"
        stmt = (
            select(Job)
            .where(
                or_(
                    Job.job_no.ilike(q),
                    Job.project_name.ilike(q),
                    Job.panel_name.ilike(q),
                    Job.client_name.ilike(q),
                )
            )
            .order_by(desc(Job.id))
            .limit(25)
        )
    jobs = (await db.execute(stmt)).scalars().all()
    return [
        {
            "jobId": j.id,
            "jobNumber": j.job_no,
            "projectName": j.project_name or j.panel_name or "",
            "customerName": j.client_name or "",
            "department": j.target_department or "Production",
        }
        for j in jobs
    ]


@router.get("/requests")
async def list_requests(
    status: Optional[str] = None,
    department: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    stmt = select(MaterialRequest).order_by(desc(MaterialRequest.created_at))
    if status and status != "ALL":
        stmt = stmt.where(MaterialRequest.status == status)
    if department and department != "ALL":
        stmt = stmt.where(MaterialRequest.department == department)
    rows = (await db.execute(stmt.limit(100))).scalars().all()
    wh_map = {w.id: w.name for w in (await db.execute(select(Warehouse))).scalars().all()}
    return [
        {
            "id": r.id,
            "requestNumber": r.request_number,
            "jobId": r.job_id,
            "jobNumber": r.job_number,
            "projectName": r.project_name,
            "customerName": r.customer_name,
            "department": r.department,
            "warehouseId": r.warehouse_id,
            "warehouseName": wh_map.get(r.warehouse_id, ""),
            "items": r.items_json or [],
            "status": r.status,
            "requestedByName": r.requested_by_name,
            "approvedByName": r.approved_by_name,
            "createdAt": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.post("/requests")
async def create_material_request(
    payload: MaterialRequestIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    wh = (await db.execute(select(Warehouse).where(Warehouse.id == payload.warehouseId))).scalars().first()
    if not wh:
        raise HTTPException(status_code=404, detail="Warehouse not found")

    mat_ids = [i.materialId for i in payload.items]
    mats = {
        m.id: m
        for m in (await db.execute(select(Material).where(Material.id.in_(mat_ids)))).scalars().all()
    }
    invs = {
        inv.material_id: inv
        for inv in (
            await db.execute(
                select(WarehouseInventory).where(
                    WarehouseInventory.warehouse_id == wh.id,
                    WarehouseInventory.material_id.in_(mat_ids),
                )
            )
        ).scalars().all()
    }

    items_json = []
    for item in payload.items:
        mat = mats.get(item.materialId)
        if not mat:
            raise HTTPException(status_code=404, detail=f"Material {item.materialId} not found")
        inv = invs.get(item.materialId)
        avail = max(0.0, _to_float(inv.quantity) - _to_float(inv.reserved_quantity)) if inv else 0.0
        items_json.append({
            "materialId": mat.id,
            "materialName": mat.name,
            "unit": mat.unit,
            "requiredQty": item.requiredQty,
            "availableQtySnapshot": avail,
            "issuedQty": 0.0,
            "remainingQty": item.requiredQty,
        })

    req = MaterialRequest(
        request_number=f"MR-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}",
        job_id=payload.jobId,
        job_number=payload.jobNumber.strip(),
        project_name=payload.projectName,
        customer_name=payload.customerName,
        department=payload.department,
        warehouse_id=wh.id,
        items_json=items_json,
        status="PENDING",
        requested_by_user_id=user.id,
        requested_by_name=user.name or user.username,
    )
    db.add(req)
    await db.commit()
    await db.refresh(req)
    return {"ok": True, "id": req.id, "requestNumber": req.request_number}


@router.post("/requests/{req_id}/approve")
async def approve_material_request(
    req_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    req = (await db.execute(select(MaterialRequest).where(MaterialRequest.id == req_id).with_for_update())).scalars().first()
    if not req:
        raise HTTPException(status_code=404, detail="Material request not found")
    if req.status != "PENDING":
        raise HTTPException(status_code=400, detail=f"Request is already {req.status}")

    for item in (req.items_json or []):
        mat_id = item["materialId"]
        req_qty = Decimal(str(item["requiredQty"]))
        inv = await _get_or_lock_inventory(db, req.warehouse_id, mat_id, create_if_missing=False)
        avail = (Decimal(str(inv.quantity)) - Decimal(str(inv.reserved_quantity))) if inv else Decimal("0")
        if not inv or avail < req_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {item['materialName']} to reserve/approve.",
            )
        inv.reserved_quantity = Decimal(str(inv.reserved_quantity)) + req_qty
        db.add(MaterialAllocation(
            request_id=req.id,
            job_id=req.job_id,
            job_number=req.job_number,
            project_name=req.project_name,
            customer_name=req.customer_name,
            department=req.department,
            warehouse_id=req.warehouse_id,
            material_id=mat_id,
            allocated_qty=req_qty,
            issued_qty=Decimal("0"),
            remaining_qty=req_qty,
            status="ALLOCATED",
            allocated_by=user.name or user.username,
        ))

    req.status = "APPROVED"
    req.approved_by_user_id = user.id
    req.approved_by_name = user.name or user.username
    req.approved_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True, "status": "APPROVED"}


@router.post("/requests/{req_id}/issue")
async def issue_material_request(
    req_id: int,
    payload: RequestIssueIn,
    x_idempotency_key: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    if not is_admin_or_keval(user) and "production" not in " ".join(user.departments or []).lower():
        raise HTTPException(status_code=403, detail="Not authorized to issue warehouse material")

    req = (await db.execute(select(MaterialRequest).where(MaterialRequest.id == req_id).with_for_update())).scalars().first()
    if not req:
        raise HTTPException(status_code=404, detail="Material request not found")
    if req.status not in ("APPROVED", "PARTIALLY_ISSUED"):
        raise HTTPException(status_code=400, detail="Request must be APPROVED before issuing.")

    issue_map = {i.materialId: Decimal(str(i.issueQty)) for i in payload.items}
    updated_items = []
    all_issued = True

    for item in (req.items_json or []):
        mid = item["materialId"]
        issue_qty = issue_map.get(mid, Decimal("0"))
        if issue_qty > 0:
            rem = Decimal(str(item["remainingQty"]))
            if issue_qty > rem:
                raise HTTPException(status_code=400, detail=f"Cannot issue more than remaining qty for {item['materialName']}")
            inv = await _get_or_lock_inventory(db, req.warehouse_id, mid, create_if_missing=False)
            if not inv or Decimal(str(inv.quantity)) < issue_qty:
                raise HTTPException(status_code=400, detail=f"Insufficient stock for {item['materialName']}")
            inv.quantity = Decimal(str(inv.quantity)) - issue_qty
            inv.reserved_quantity = max(Decimal("0"), Decimal(str(inv.reserved_quantity)) - issue_qty)
            inv.last_movement_at = datetime.now(timezone.utc)

            alloc = (
                await db.execute(
                    select(MaterialAllocation)
                    .where(MaterialAllocation.request_id == req.id, MaterialAllocation.material_id == mid)
                    .with_for_update()
                )
            ).scalars().first()
            if alloc:
                alloc.issued_qty = Decimal(str(alloc.issued_qty)) + issue_qty
                alloc.remaining_qty = max(Decimal("0"), Decimal(str(alloc.allocated_qty)) - alloc.issued_qty)
                alloc.status = "ISSUED" if alloc.remaining_qty == 0 else "PARTIAL"

            mat = (await db.execute(select(Material).where(Material.id == mid))).scalars().first()
            if mat:
                await _sync_stock_alert(db, req.warehouse_id, mat, inv.quantity)

            tx_key = f"{payload.idempotencyKey or x_idempotency_key}-{mid}" if (payload.idempotencyKey or x_idempotency_key) else None
            db.add(MaterialTransaction(
                idempotency_key=tx_key,
                transaction_type="ALLOCATION_ISSUE",
                material_id=mid,
                from_warehouse_id=req.warehouse_id,
                quantity=issue_qty,
                balance_after_from=inv.quantity,
                job_id=req.job_id,
                job_number=req.job_number,
                project_name=req.project_name,
                department=req.department,
                reference_no=req.request_number,
                notes=payload.notes or f"Issued against {req.request_number}",
                performed_by_user_id=user.id,
                performed_by_name=user.name or user.username,
            ))

            item["issuedQty"] = _to_float(Decimal(str(item["issuedQty"])) + issue_qty)
            item["remainingQty"] = _to_float(rem - issue_qty)

        if Decimal(str(item["remainingQty"])) > 0:
            all_issued = False
        updated_items.append(item)

    req.items_json = updated_items
    req.status = "ISSUED" if all_issued else "PARTIALLY_ISSUED"
    await db.commit()
    return {"ok": True, "status": req.status}


@router.delete("/requests/{req_id}")
async def delete_material_request(
    req_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    req = (await db.execute(select(MaterialRequest).where(MaterialRequest.id == req_id).with_for_update())).scalars().first()
    if not req:
        raise HTTPException(status_code=404, detail="Material request not found")

    if not is_admin_or_keval(user) and (req.requested_by_user_id != user.id or req.status != "PENDING"):
        raise HTTPException(status_code=403, detail="Only administrators can delete non-pending requests.")

    if req.status in ("APPROVED", "PARTIALLY_ISSUED"):
        for item in (req.items_json or []):
            rem = Decimal(str(item.get("remainingQty", 0)))
            if rem > 0:
                inv = await _get_or_lock_inventory(db, req.warehouse_id, item["materialId"], create_if_missing=False)
                if inv:
                    inv.reserved_quantity = max(Decimal("0"), Decimal(str(inv.reserved_quantity)) - rem)

    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.request_id == req_id))
    await db.delete(req)
    await db.commit()
    return {"ok": True, "deletedId": req_id}


# ---------------------------------------------------------------------------
# 5. Dashboard Analytics, Alerts, Movements & Activity Feed
# ---------------------------------------------------------------------------

@router.get("/dashboard/kpis")
async def dashboard_kpis(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    cur_start = now - timedelta(days=30)

    total_warehouses = int(
        (await db.execute(select(func.count(Warehouse.id)).where(Warehouse.is_active == True))).scalar() or 0
    )
    total_materials = int(
        (await db.execute(select(func.count(Material.id)).where(Material.is_active == True))).scalar() or 0
    )
    total_stock = _to_float(
        (await db.execute(select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)))).scalar()
    )
    reserved_stock = _to_float(
        (await db.execute(select(func.coalesce(func.sum(WarehouseInventory.reserved_quantity), 0)))).scalar()
    )
    available_stock = max(0.0, total_stock - reserved_stock)

    inward_cur = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(MaterialTransaction.quantity), 0)).where(
                    MaterialTransaction.transaction_type == "INWARD",
                    MaterialTransaction.created_at >= cur_start,
                )
            )
        ).scalar()
    )
    outward_cur = _to_float(
        (
            await db.execute(
                select(func.coalesce(func.sum(MaterialTransaction.quantity), 0)).where(
                    MaterialTransaction.transaction_type.in_(["OUTWARD", "ALLOCATION_ISSUE"]),
                    MaterialTransaction.created_at >= cur_start,
                )
            )
        ).scalar()
    )
    low_stock_count = int(
        (
            await db.execute(
                select(func.count(func.distinct(StockAlert.material_id))).where(StockAlert.status == "OPEN")
            )
        ).scalar() or 0
    )

    return {
        "totalWarehouses": {"value": total_warehouses, "progress": min(100, total_warehouses * 25)},
        "totalMaterialItems": {"value": total_materials, "progress": min(100, total_materials * 10)},
        "availableStock": {
            "value": round(available_stock, 2),
            "progress": min(100, round((available_stock / max(1.0, total_stock)) * 100)) if total_stock > 0 else 0,
        },
        "reservedStock": {
            "value": round(reserved_stock, 2),
            "progress": min(100, round((reserved_stock / max(1.0, total_stock)) * 100)) if total_stock > 0 else 0,
        },
        "lowStockItems": {
            "value": low_stock_count,
            "progress": min(100, round((low_stock_count / max(1, total_materials)) * 100)),
        },
        "materialInward": {"value": round(inward_cur, 2)},
        "materialOutward": {"value": round(outward_cur, 2)},
    }


@router.get("/production-materials")
async def recent_production_materials(
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    """Recent Production Details integrated with Warehouse Material Allocations/Issues."""
    alloc_rows = (
        await db.execute(
            select(MaterialAllocation, Material, Warehouse)
            .join(Material, MaterialAllocation.material_id == Material.id)
            .join(Warehouse, MaterialAllocation.warehouse_id == Warehouse.id)
            .order_by(desc(MaterialAllocation.updated_at))
            .limit(limit)
        )
    ).all()

    items = []
    for alloc, mat, wh in alloc_rows:
        alloc_q = _to_float(alloc.allocated_qty)
        iss_q = _to_float(alloc.issued_qty)
        pct = round((iss_q / alloc_q) * 100) if alloc_q > 0 else 0
        items.append({
            "id": f"alloc-{alloc.id}",
            "jobNumber": alloc.job_number,
            "panelName": alloc.project_name or "—",
            "materialName": mat.name,
            "warehouseName": wh.name,
            "issuedQty": iss_q,
            "allocatedQty": alloc_q,
            "unit": mat.unit,
            "status": alloc.status,
            "progress": min(100, pct),
        })

    if not items:
        # Also include job-linked OUTWARD transactions if no formal allocations exist yet
        tx_rows = (
            await db.execute(
                select(MaterialTransaction, Material, Warehouse)
                .join(Material, MaterialTransaction.material_id == Material.id)
                .join(Warehouse, MaterialTransaction.from_warehouse_id == Warehouse.id, isouter=True)
                .where(MaterialTransaction.transaction_type.in_(["OUTWARD", "ALLOCATION_ISSUE"]))
                .order_by(desc(MaterialTransaction.created_at))
                .limit(limit)
            )
        ).all()
        for tx, mat, wh in tx_rows:
            items.append({
                "id": f"tx-{tx.id}",
                "jobNumber": tx.job_number or tx.reference_no or "—",
                "panelName": tx.project_name or tx.department or "—",
                "materialName": mat.name,
                "warehouseName": wh.name if wh else "—",
                "issuedQty": _to_float(tx.quantity),
                "allocatedQty": _to_float(tx.quantity),
                "unit": mat.unit,
                "status": "ISSUED",
                "progress": 100,
            })

    return items


_GEOCODE_CACHE: dict[str, tuple[float, list]] = {}
_GEOCODE_CACHE_TTL = 600.0

_PLOT_PREFIX_RE = re.compile(
    r"^(?:plot|shed|unit|shop|office|block|gala|survey|sr\.?|no\.?|h\.?\s*no\.?)\s*[-#:]?\s*\d+[a-zA-Z0-9/-]*\s*[,.-]?\s*",
    re.IGNORECASE,
)
_INDIAN_ADDR_PREFIX_RE = re.compile(
    r"^(?:vil(?:lage)?\.?|tal(?:uka)?\.?|dist(?:rict)?\.?|opp(?:osite)?\.?|nr\.?|near|b/h|behind)\s+",
    re.IGNORECASE,
)
_PINCODE_RE = re.compile(r"\b([1-9]\d{5})\b")


def _fetch_json_sync(url: str, timeout: int = 4):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "SwatiSwitchgears-JobPlanning/2.0 (warehouse-gps)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _build_geocode_candidates(raw: str) -> list[tuple[str, str]]:
    """Build normalized progressive fallback queries with matchType labels."""
    cleaned = re.sub(r"\s*-\s*", ", ", raw.strip())
    cleaned = re.sub(r",+", ", ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,")
    if not cleaned:
        return []

    pin_match = _PINCODE_RE.search(cleaned)
    pincode = pin_match.group(1) if pin_match else ""

    parts = [p.strip() for p in cleaned.split(",") if p.strip()]
    # Normalize each segment by removing Indian address abbreviations like "Vil "
    norm_parts = []
    for p in parts:
        p_norm = _INDIAN_ADDR_PREFIX_RE.sub("", p).strip()
        if p_norm:
            norm_parts.append(p_norm)

    candidates: list[tuple[str, str]] = [(cleaned, "exact")]

    if len(parts) > 1:
        first = parts[0]
        # Strip explicit Plot/Shed/Unit prefixes
        first_stripped = _PLOT_PREFIX_RE.sub("", first).strip()
        if first_stripped and first_stripped.lower() != first.lower():
            candidates.append((", ".join([first_stripped] + parts[1:]), "estate"))

        # Strip leading numeric token like "36 Subhlaxmi industrial estate"
        first_words = first.split()
        if len(first_words) > 1 and any(c.isdigit() for c in first_words[0]):
            candidates.append((", ".join([" ".join(first_words[1:])] + parts[1:]), "estate"))

    # Normalized full query (e.g., "Vil Moraiya" -> "Moraiya")
    if norm_parts:
        norm_joined = ", ".join(norm_parts)
        if norm_joined.lower() != cleaned.lower():
            candidates.append((norm_joined, "estate" if len(norm_parts) >= 4 else "locality"))

        # Progressively drop leading segments using normalized parts so "Moraiya, Changodar, ..." is tried
        for i in range(1, len(norm_parts)):
            tail = ", ".join(norm_parts[i:])
            rem = len(norm_parts) - i
            match_type = "locality" if rem >= 3 else ("area" if rem == 2 else "pincode")
            candidates.append((tail, match_type))

        # If we have a village/locality and city, also try "locality, city, pincode"
        if len(norm_parts) >= 4 and pincode:
            state_part = next((p for p in norm_parts if "gujarat" in p.lower()), "Gujarat")
            state_clean = _PINCODE_RE.sub("", state_part).strip(" ,") or "Gujarat"
            loc_city_pin = f"{norm_parts[1]}, {norm_parts[2]}, {state_clean} {pincode}"
            candidates.append((loc_city_pin, "locality"))

    if pincode:
        has_gujarat = "gujarat" in cleaned.lower()
        candidates.append((f"{pincode}, Gujarat, India" if has_gujarat else f"{pincode}, India", "pincode"))

    # Add simple single-locality fallbacks (e.g., "Moraiya, Gujarat", "Changodar, Gujarat")
    if len(norm_parts) >= 3:
        state_part = next((p for p in norm_parts if "gujarat" in p.lower()), "Gujarat")
        for seg in norm_parts[1:3]:
            seg_clean = _PINCODE_RE.sub("", seg).strip(" ,")
            if seg_clean and seg_clean.lower() not in ("india", "gujarat", "ahmedabad"):
                candidates.append((f"{seg_clean}, {state_part}", "locality"))

    # Deduplicate preserving precision order
    seen = set()
    unique: list[tuple[str, str]] = []
    for text_val, mtype in candidates:
        key = text_val.strip().lower()
        if key and key not in seen and len(key) >= 2:
            seen.add(key)
            unique.append((text_val.strip(), mtype))
    return unique[:8]


def _format_nominatim_results(data: list, match_type: str, matched_query: str) -> list[dict]:
    return [
        {
            "displayName": item.get("display_name", ""),
            "latitude": float(item["lat"]),
            "longitude": float(item["lon"]),
            "city": (
                item.get("address", {}).get("city")
                or item.get("address", {}).get("town")
                or item.get("address", {}).get("village")
                or item.get("address", {}).get("state_district")
                or item.get("address", {}).get("county")
                or ""
            ),
            "state": item.get("address", {}).get("state", "Gujarat"),
            "pincode": item.get("address", {}).get("postcode", ""),
            "matchType": match_type,
            "matchedQuery": matched_query,
            "source": "nominatim",
        }
        for item in data
    ]


def _format_photon_results(features: list, match_type: str, matched_query: str) -> list[dict]:
    results = []
    for feat in features:
        geom = feat.get("geometry") or {}
        coords = geom.get("coordinates") or []
        if len(coords) < 2:
            continue
        props = feat.get("properties") or {}
        name_parts = [
            props.get("name"),
            props.get("street"),
            props.get("district") or props.get("locality"),
            props.get("city") or props.get("county"),
            props.get("state"),
            props.get("postcode"),
            props.get("country"),
        ]
        display_name = ", ".join(str(p).strip() for p in name_parts if p and str(p).strip())
        if not display_name:
            continue
        results.append({
            "displayName": display_name,
            "latitude": float(coords[1]),
            "longitude": float(coords[0]),
            "city": props.get("city") or props.get("district") or props.get("county") or "",
            "state": props.get("state") or "Gujarat",
            "pincode": str(props.get("postcode") or ""),
            "matchType": match_type,
            "matchedQuery": matched_query,
            "source": "photon",
        })
    return results


@router.get("/geocode/search")
async def geocode_search(
    q: str = Query(..., min_length=2),
    _: UserPayload = Depends(get_current_user),
):
    cache_key = re.sub(r"\s+", " ", q.strip().lower())
    now_ts = time.monotonic()
    cached = _GEOCODE_CACHE.get(cache_key)
    if cached and (now_ts - cached[0]) < _GEOCODE_CACHE_TTL:
        return cached[1]

    candidates = _build_geocode_candidates(q)
    deadline = now_ts + 10.0
    pin_match = _PINCODE_RE.search(q)
    pincode = pin_match.group(1) if pin_match else ""

    # 1. Try Photon (Komoot, OSM-based) first on top candidates for fast, forgiving Indian address matching
    for cand, match_type in candidates[:4]:
        if time.monotonic() >= deadline:
            break
        photon_q = urllib.parse.quote(f"{cand}, India" if "india" not in cand.lower() else cand)
        photon_url = f"https://photon.komoot.io/api/?q={photon_q}&limit=6&lang=en"
        try:
            data = await asyncio.to_thread(_fetch_json_sync, photon_url, 4)
            features = data.get("features", []) if isinstance(data, dict) else []
            if features:
                results = _format_photon_results(features, match_type, cand)
                if results:
                    _GEOCODE_CACHE[cache_key] = (time.monotonic(), results)
                    return results
        except Exception as exc:
            print(f"[geocode] Photon lookup failed for '{cand}': {exc}", flush=True)

    # 2. Fallback to Nominatim with light pacing to respect rate limits
    for idx, (cand, match_type) in enumerate(candidates[:4]):
        if time.monotonic() >= deadline:
            break
        if idx > 0:
            await asyncio.sleep(0.35)
        encoded = urllib.parse.quote(f"{cand}, India" if "india" not in cand.lower() else cand)
        url = f"https://nominatim.openstreetmap.org/search?q={encoded}&format=json&addressdetails=1&limit=6"
        try:
            data = await asyncio.to_thread(_fetch_json_sync, url, 4)
            if isinstance(data, list) and data:
                results = _format_nominatim_results(data, match_type, cand)
                _GEOCODE_CACHE[cache_key] = (time.monotonic(), results)
                return results
        except Exception as exc:
            print(f"[geocode] Nominatim lookup failed for '{cand}': {exc}", flush=True)

    # 3. Structured PIN code fallback on Nominatim if present (e.g. 382213)
    if pincode and time.monotonic() < deadline:
        pin_url = (
            f"https://nominatim.openstreetmap.org/search?"
            f"postalcode={urllib.parse.quote(pincode)}&country=India&format=json&addressdetails=1&limit=4"
        )
        try:
            data = await asyncio.to_thread(_fetch_json_sync, pin_url, 4)
            if isinstance(data, list) and data:
                results = _format_nominatim_results(data, "pincode", pincode)
                _GEOCODE_CACHE[cache_key] = (time.monotonic(), results)
                return results
        except Exception as exc:
            print(f"[geocode] Nominatim postalcode lookup failed for '{pincode}': {exc}", flush=True)

    # Never cache empty results so retries can succeed after transient errors
    return []


@router.get("/geocode/reverse")
async def geocode_reverse(
    lat: float,
    lon: float,
    _: UserPayload = Depends(get_current_user),
):
    url = f"https://nominatim.openstreetmap.org/reverse?lat={lat}&lon={lon}&format=json&addressdetails=1"
    try:
        data = await asyncio.to_thread(_fetch_json_sync, url)
        addr = data.get("address", {}) if isinstance(data, dict) else {}
        return {
            "displayName": data.get("display_name", "") if isinstance(data, dict) else "",
            "city": addr.get("city") or addr.get("town") or addr.get("state_district") or addr.get("county") or "",
            "state": addr.get("state", "Gujarat"),
            "pincode": addr.get("postcode", ""),
        }
    except Exception:
        return {"displayName": "", "city": "", "state": "Gujarat", "pincode": ""}


@router.get("/directions/route")
async def directions_route(
    originLat: float,
    originLng: float,
    destLat: float,
    destLng: float,
    _: UserPayload = Depends(get_current_user),
):
    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{originLng},{originLat};{destLng},{destLat}?overview=full&geometries=geojson"
    )
    try:
        data = await asyncio.to_thread(_fetch_json_sync, url)
        routes = data.get("routes", []) if isinstance(data, dict) else []
        if not routes:
            raise HTTPException(status_code=404, detail="No route found")
        r0 = routes[0]
        coords = r0.get("geometry", {}).get("coordinates", [])
        return {
            "distanceKm": round((r0.get("distance", 0) or 0) / 1000, 2),
            "durationMin": round((r0.get("duration", 0) or 0) / 60, 1),
            "polyline": [[c[1], c[0]] for c in coords],  # [lat, lng] for Leaflet
        }
    except HTTPException:
        raise
    except Exception:
        return {"distanceKm": None, "durationMin": None, "polyline": [[originLat, originLng], [destLat, destLng]]}


@router.get("/dashboard/stock-trend")
async def dashboard_stock_trend(
    period: str = Query(default="30d", pattern="^(7d|30d|3m|6m|1y)$"),
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    days_map = {"7d": 7, "30d": 30, "3m": 90, "6m": 180, "1y": 365}
    days = days_map.get(period, 30)
    now = datetime.now(timezone.utc)
    start_dt = now - timedelta(days=days)

    current_total = _to_float(
        (await db.execute(select(func.coalesce(func.sum(WarehouseInventory.quantity), 0)))).scalar()
    )
    txs = (
        await db.execute(
            select(MaterialTransaction)
            .where(MaterialTransaction.created_at >= start_dt)
            .order_by(MaterialTransaction.created_at)
        )
    ).scalars().all()

    buckets = {}
    step_days = 1 if days <= 30 else (7 if days <= 90 else 30)
    cursor = start_dt.date()
    end_date = now.date()
    while cursor <= end_date:
        label = cursor.strftime("%d %b") if days <= 90 else cursor.strftime("%b %Y")
        if label not in buckets:
            buckets[label] = {"date": label, "inward": 0.0, "issued": 0.0, "totalStock": current_total}
        cursor += timedelta(days=step_days)

    for tx in txs:
        d = tx.created_at.date() if tx.created_at else end_date
        label = d.strftime("%d %b") if days <= 90 else d.strftime("%b %Y")
        if label not in buckets:
            buckets[label] = {"date": label, "inward": 0.0, "issued": 0.0, "totalStock": current_total}
        qty = _to_float(tx.quantity)
        if tx.transaction_type == "INWARD":
            buckets[label]["inward"] += qty
        elif tx.transaction_type in ("OUTWARD", "ALLOCATION_ISSUE"):
            buckets[label]["issued"] += qty

    # Walk backwards from current_total so totalStock reflects net movement
    series = list(buckets.values())
    running = current_total
    for item in reversed(series):
        item["totalStock"] = round(max(0.0, running), 2)
        running = running - item["inward"] + item["issued"]

    return {"period": period, "series": series}


@router.get("/dashboard/stock-by-category")
async def stock_by_category(
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(
                Material.category,
                func.coalesce(func.sum(WarehouseInventory.quantity), 0),
            )
            .join(WarehouseInventory, WarehouseInventory.material_id == Material.id, isouter=True)
            .where(Material.is_active == True)
            .group_by(Material.category)
        )
    ).all()

    categories = {"Electrical": 0.0, "Mechanical": 0.0, "Control Panel": 0.0, "Others": 0.0}
    for cat, qty in rows:
        key = cat.strip() if cat and cat.strip() else "Others"
        categories[key] = categories.get(key, 0.0) + _to_float(qty)

    total = sum(categories.values())
    return {
        "totalStock": round(total, 2),
        "categories": [
            {
                "name": k,
                "value": round(v, 2),
                "percentage": round((v / total) * 100, 1) if total > 0 else 0.0,
            }
            for k, v in categories.items()
        ],
    }


@router.get("/alerts/low-stock")
async def low_stock_alerts(
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    rows = (
        await db.execute(
            select(StockAlert, Material, Warehouse)
            .join(Material, StockAlert.material_id == Material.id)
            .join(Warehouse, StockAlert.warehouse_id == Warehouse.id)
            .where(StockAlert.status == "OPEN")
            .order_by(desc(StockAlert.triggered_at))
            .limit(limit)
        )
    ).all()
    return [
        {
            "id": alert.id,
            "materialId": mat.id,
            "materialName": mat.name,
            "sku": mat.sku,
            "unit": mat.unit,
            "currentStock": _to_float(alert.current_stock),
            "minimumStock": _to_float(alert.minimum_stock),
            "warehouseId": wh.id,
            "warehouseName": wh.name,
            "severity": alert.severity,
        }
        for alert, mat, wh in rows
    ]


@router.get("/transactions")
async def list_transactions(
    limit: int = 20,
    transactionType: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    stmt = (
        select(MaterialTransaction, Material)
        .join(Material, MaterialTransaction.material_id == Material.id)
        .order_by(desc(MaterialTransaction.created_at))
    )
    if transactionType and transactionType != "ALL":
        stmt = stmt.where(MaterialTransaction.transaction_type == transactionType)

    rows = (await db.execute(stmt.limit(limit))).all()
    wh_map = {w.id: w.name for w in (await db.execute(select(Warehouse))).scalars().all()}

    return [
        {
            "id": tx.id,
            "createdAt": tx.created_at.isoformat() if tx.created_at else None,
            "materialId": mat.id,
            "materialName": mat.name,
            "unit": mat.unit,
            "fromLocation": wh_map.get(tx.from_warehouse_id, "External / Vendor"),
            "toLocation": wh_map.get(tx.to_warehouse_id, tx.department or "Job Site"),
            "quantity": _to_float(tx.quantity),
            "transactionType": tx.transaction_type,
            "jobNumber": tx.job_number,
            "referenceNo": tx.reference_no,
            "performedByName": tx.performed_by_name,
        }
        for tx, mat in rows
    ]


@router.get("/activity-feed")
async def activity_feed(
    limit: int = Query(default=25, ge=1, le=200),
    eventType: str = Query(default="ALL"),
    warehouseId: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: UserPayload = Depends(get_current_user),
):
    wh_map = {w.id: w.name for w in (await db.execute(select(Warehouse))).scalars().all()}
    events = []
    norm_filter = (eventType or "ALL").strip().upper()
    fetch_limit = max(limit, 30)

    # 1. Material Transactions (Inward, Outward, Transfer, Adjustment, Allocation Issue)
    if norm_filter in ("ALL", "INWARD", "OUTWARD", "TRANSFER", "ADJUSTMENT", "ALLOCATION_ISSUE"):
        tx_stmt = (
            select(MaterialTransaction, Material)
            .join(Material, MaterialTransaction.material_id == Material.id)
            .order_by(desc(MaterialTransaction.created_at))
        )
        if warehouseId is not None:
            tx_stmt = tx_stmt.where(
                or_(
                    MaterialTransaction.from_warehouse_id == warehouseId,
                    MaterialTransaction.to_warehouse_id == warehouseId,
                )
            )
        tx_rows = (await db.execute(tx_stmt.limit(fetch_limit))).all()
        for tx, mat in tx_rows:
            tx_type = (tx.transaction_type or "ADJUSTMENT").upper()
            category = (
                "INWARD"
                if tx_type == "INWARD"
                else "OUTWARD"
                if tx_type in ("OUTWARD", "ALLOCATION_ISSUE")
                else "TRANSFER"
                if tx_type == "TRANSFER"
                else "ADJUSTMENT"
            )
            loc = (
                f"{wh_map.get(tx.from_warehouse_id, '—')} → {wh_map.get(tx.to_warehouse_id, '—')}"
                if tx_type == "TRANSFER"
                else (wh_map.get(tx.to_warehouse_id) or wh_map.get(tx.from_warehouse_id) or tx.purchase_location or "External")
            )
            events.append({
                "id": f"tx-{tx.id}",
                "category": category,
                "type": tx_type,
                "material": mat.name,
                "quantity": f"{_to_float(tx.quantity)} {mat.unit}",
                "location": loc,
                "employee": tx.performed_by_name or "System",
                "jobNumber": tx.job_number or "",
                "referenceNo": tx.reference_no or "",
                "status": "COMPLETED",
                "timestamp": tx.created_at.isoformat() if tx.created_at else None,
            })

    # 2. Material Requests
    if norm_filter in ("ALL", "REQUEST"):
        req_stmt = select(MaterialRequest).order_by(desc(MaterialRequest.created_at))
        if warehouseId is not None:
            req_stmt = req_stmt.where(MaterialRequest.warehouse_id == warehouseId)
        req_rows = (await db.execute(req_stmt.limit(fetch_limit))).scalars().all()
        for r in req_rows:
            items = r.items_json or []
            first_item = items[0] if items else {}
            events.append({
                "id": f"req-{r.id}",
                "category": "REQUEST",
                "type": f"REQUEST_{r.status}",
                "material": first_item.get("materialName", f"{len(items)} items"),
                "quantity": f"{first_item.get('requiredQty', '')} {first_item.get('unit', '')}".strip(),
                "location": wh_map.get(r.warehouse_id, "—"),
                "employee": r.requested_by_name or r.department or "Department",
                "jobNumber": r.job_number or "",
                "referenceNo": r.request_number or "",
                "status": r.status or "PENDING",
                "timestamp": r.updated_at.isoformat() if r.updated_at else (r.created_at.isoformat() if r.created_at else None),
            })

    # 3. Warehouse Transfers (WH1 -> WH2 workflow)
    if norm_filter in ("ALL", "TRANSFER"):
        tr_stmt = (
            select(WarehouseTransfer, Material)
            .join(Material, WarehouseTransfer.material_id == Material.id)
            .order_by(desc(WarehouseTransfer.created_at))
        )
        if warehouseId is not None:
            tr_stmt = tr_stmt.where(
                or_(
                    WarehouseTransfer.from_warehouse_id == warehouseId,
                    WarehouseTransfer.to_warehouse_id == warehouseId,
                )
            )
        tr_rows = (await db.execute(tr_stmt.limit(fetch_limit))).all()
        for tr, mat in tr_rows:
            qty_val = float(tr.received_qty or tr.dispatched_qty or tr.requested_qty or 0)
            events.append({
                "id": f"wf-tr-{tr.id}",
                "category": "TRANSFER",
                "type": f"TRANSFER_{tr.status}",
                "material": mat.name,
                "quantity": f"{qty_val} {mat.unit}",
                "location": f"{wh_map.get(tr.from_warehouse_id, '—')} → {wh_map.get(tr.to_warehouse_id, '—')}",
                "employee": tr.received_by or tr.dispatched_by or tr.requested_by or "System",
                "jobNumber": tr.job_number or "",
                "referenceNo": tr.transfer_ref or "",
                "status": tr.status or "REQUESTED",
                "timestamp": (
                    tr.received_at.isoformat()
                    if tr.received_at
                    else (tr.dispatched_at.isoformat() if tr.dispatched_at else (tr.created_at.isoformat() if tr.created_at else None))
                ),
            })

    # 4. Material Returns & QC (WH2 -> WH1)
    if norm_filter in ("ALL", "RETURN"):
        ret_stmt = (
            select(MaterialReturn, Material)
            .join(Material, MaterialReturn.material_id == Material.id)
            .order_by(desc(MaterialReturn.updated_at))
        )
        if warehouseId is not None:
            ret_stmt = ret_stmt.where(
                or_(
                    MaterialReturn.from_warehouse_id == warehouseId,
                    MaterialReturn.to_warehouse_id == warehouseId,
                )
            )
        ret_rows = (await db.execute(ret_stmt.limit(fetch_limit))).all()
        for ret, mat in ret_rows:
            events.append({
                "id": f"ret-{ret.id}",
                "category": "RETURN",
                "type": f"RETURN_{ret.status}",
                "material": mat.name,
                "quantity": f"{_to_float(ret.return_qty)} {mat.unit}",
                "location": f"{wh_map.get(ret.from_warehouse_id, '—')} → {wh_map.get(ret.to_warehouse_id, '—')}",
                "employee": ret.qc_inspected_by or ret.received_by or ret.verified_by or ret.requested_by or "System",
                "jobNumber": ret.job_number or "",
                "referenceNo": ret.return_ref or "",
                "status": ret.status or "REQUESTED",
                "timestamp": ret.updated_at.isoformat() if ret.updated_at else (ret.created_at.isoformat() if ret.created_at else None),
            })

    # 5. Material Imports (Excel / CSV)
    if norm_filter in ("ALL", "IMPORT") and warehouseId is None:
        imp_rows = (
            await db.execute(
                select(MaterialImport).order_by(desc(MaterialImport.created_at)).limit(fetch_limit)
            )
        ).scalars().all()
        for imp in imp_rows:
            events.append({
                "id": f"imp-{imp.id}",
                "category": "IMPORT",
                "type": f"IMPORT_{imp.status}",
                "material": imp.file_name,
                "quantity": f"{imp.success_rows}/{imp.total_rows} rows",
                "location": "Material Master",
                "employee": imp.approved_by_name or imp.uploaded_by_name or "System",
                "jobNumber": "",
                "referenceNo": f"IMP-{imp.id:04d}",
                "status": imp.status or "PREVIEW",
                "timestamp": imp.approved_at.isoformat() if imp.approved_at else (imp.created_at.isoformat() if imp.created_at else None),
            })

    # 6. Production Consumption entries
    if norm_filter in ("ALL", "OUTWARD"):
        cons_stmt = (
            select(ProductionConsumption, Material)
            .join(Material, ProductionConsumption.material_id == Material.id)
            .order_by(desc(ProductionConsumption.created_at))
        )
        if warehouseId is not None:
            cons_stmt = cons_stmt.where(ProductionConsumption.warehouse_id == warehouseId)
        cons_rows = (await db.execute(cons_stmt.limit(fetch_limit))).all()
        for c, mat in cons_rows:
            events.append({
                "id": f"cons-{c.id}",
                "category": "OUTWARD",
                "type": "PRODUCTION_CONSUMPTION",
                "material": mat.name,
                "quantity": f"{_to_float(c.consumed_qty)} {mat.unit}",
                "location": wh_map.get(c.warehouse_id, "Production"),
                "employee": c.recorded_by or "Production",
                "jobNumber": c.job_number or "",
                "referenceNo": "",
                "status": "RECORDED",
                "timestamp": c.created_at.isoformat() if c.created_at else None,
            })

    if norm_filter != "ALL":
        events = [e for e in events if e.get("category") == norm_filter or e.get("type") == norm_filter]

    events.sort(key=lambda x: x["timestamp"] or "", reverse=True)
    return events[:limit]
