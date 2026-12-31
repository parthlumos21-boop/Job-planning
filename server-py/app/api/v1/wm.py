from datetime import datetime, timezone
from decimal import Decimal
import re
import uuid
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import and_, delete, desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.models import Job, User
from app.models.warehouse import (
    JobBom,
    JobReconciliation,
    Material,
    MaterialAllocation,
    MaterialImport,
    MaterialReturn,
    MaterialTransaction,
    ProductionConsumption,
    PurchaseRequirement,
    StockAlert,
    Warehouse,
    Warehouse1InternalLog,
    WarehouseInventory,
    WarehouseLocation,
    WarehouseTransfer,
)
from app.schemas import UserPayload
from app.services.wm_math import (
    ZERO,
    calc_job_returnable,
    calc_job_unused,
    calc_net_transferred,
    calc_w1_available,
    calc_w2_available,
    calc_w2_unused,
    is_balanced,
    normalize_material_name,
    round_qty,
    to_float,
)

router = APIRouter(prefix="/wm", tags=["Warehouse Management Tools"])


# ---------------------------------------------------------------------------
# Helpers & RBAC
# ---------------------------------------------------------------------------

def _f(val: Any) -> float:
    return to_float(val)


def _sku(name: str) -> str:
    slug = re.sub(r"[^A-Z0-9]+", "", (name or "MAT").upper())[:6] or "MAT"
    return f"MAT-{slug}-{uuid.uuid4().hex[:4].upper()}"


def _role_from_payload(user: UserPayload) -> str:
    r = str(user.role or "").strip().lower()
    nm = str(user.name or user.username or "").strip().lower()
    depts = [str(d or "").strip().lower() for d in (user.departments or [])]
    if r in ("admin", "executive") or "keval" in nm or "admin" in depts:
        return "Warehouse Admin"
    if any(k in d for d in depts for k in ("purchase", "procurement", "store")):
        return "Warehouse 1 User"
    if any(k in d for d in depts for k in ("production", "assembly", "qc")):
        return "Warehouse 2 User"
    return "Management"


def _role_from_user(user: User) -> str:
    nm = str(user.name or "").strip().lower()
    depts = [str(d or "").strip().lower() for d in (user.departments or [])]
    if "keval" in nm or "admin" in depts:
        return "Warehouse Admin"
    if any(k in d for d in depts for k in ("purchase", "procurement", "store")):
        return "Warehouse 1 User"
    if any(k in d for d in depts for k in ("production", "assembly", "qc")):
        return "Warehouse 2 User"
    return "Management"


def _require_role(user: UserPayload, allowed: set[str]) -> str:
    wr = _role_from_payload(user)
    if wr not in allowed:
        raise HTTPException(status_code=403, detail=f"Permission denied for role '{wr}'.")
    return wr


async def _get_wh_pair(db: AsyncSession) -> tuple[Warehouse, Warehouse]:
    whs = (await db.execute(select(Warehouse).where(Warehouse.is_active.is_(True)).order_by(Warehouse.id.asc()))).scalars().all()
    w1 = next((w for w in whs if w.is_default_main or w.warehouse_role == "MAIN"), None) or (whs[0] if whs else None)
    w2 = (
        next((w for w in whs if (w.is_default_production or w.warehouse_role == "PRODUCTION") and (not w1 or w.id != w1.id)), None)
        or next((w for w in whs if not w1 or w.id != w1.id), None)
    )
    if not w1 or not w2:
        raise HTTPException(status_code=400, detail="Both Warehouse 1 and Warehouse 2 must be active in database.")
    return w1, w2


async def _lock_inv(db: AsyncSession, wh_id: int, mat_id: int, create: bool = True) -> Optional[WarehouseInventory]:
    inv = (
        await db.execute(
            select(WarehouseInventory)
            .where(and_(WarehouseInventory.warehouse_id == wh_id, WarehouseInventory.material_id == mat_id))
            .with_for_update()
        )
    ).scalars().first()
    if not inv and create:
        inv = WarehouseInventory(
            warehouse_id=wh_id, material_id=mat_id,
            quantity=Decimal("0"), reserved_quantity=Decimal("0"),
            blocked_quantity=Decimal("0"), in_transit_quantity=Decimal("0"), returned_quantity=Decimal("0"),
        )
        db.add(inv)
        await db.flush()
    return inv


async def _lock_pair(db: AsyncSession, a: int, b: int, mat_id: int, create_b: bool = True):
    if a < b:
        ia = await _lock_inv(db, a, mat_id, create=False)
        ib = await _lock_inv(db, b, mat_id, create=create_b)
    else:
        ib = await _lock_inv(db, b, mat_id, create=create_b)
        ia = await _lock_inv(db, a, mat_id, create=False)
    return ia, ib


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class ImportRowIn(BaseModel):
    name: str
    description: str = ""
    unit: str = "PCS"
    openingQty: float = Field(..., gt=0)


class ImportIn(BaseModel):
    fileName: str = "import.xlsx"
    destination: str = "Warehouse 1"  # "Warehouse 1" | "Warehouse 2"
    remarks: str = ""
    rows: List[ImportRowIn] = Field(default_factory=list)


class IdsIn(BaseModel):
    ids: List[int] = Field(default_factory=list)


class HandoverSingleIn(BaseModel):
    materialId: int
    quantity: float = Field(..., gt=0)
    receivedByName: str = ""
    handoverDate: str = ""
    remarks: str = ""
    confirmImmediately: bool = True


class HandoverReceiveIn(BaseModel):
    receivedQty: float = Field(..., gt=0)
    storageLocation: str = ""
    notes: str = ""


class ReturnVerifyIn(BaseModel):
    notes: str = ""


class W1LogCreateIn(BaseModel):
    materialId: int
    jobId: Optional[int] = None
    jobNumber: str = ""
    panelName: str = ""
    entryType: str = Field(default="INTERNAL_USE", pattern="^(INTERNAL_USE|DISPATCH)$")
    quantity: float = Field(..., gt=0)
    siteRecipient: str = ""
    invoiceRefNo: str = ""
    amount: Optional[float] = Field(default=None, ge=0)
    remarks: str = ""


class W1LogDispatchIn(BaseModel):
    siteRecipient: str = ""
    invoiceRefNo: str = ""
    amount: Optional[float] = Field(default=None, ge=0)
    remarks: str = ""


class W1LogReverseIn(BaseModel):
    reason: str = ""


class W1ReservedUpdateIn(BaseModel):
    materialId: int
    reservedQty: float = Field(..., ge=0)


class HandoverBulkItemIn(BaseModel):
    materialId: int
    quantity: float = Field(..., gt=0)


class HandoverBulkIn(BaseModel):
    items: List[HandoverBulkItemIn] = Field(default_factory=list)
    receivedByName: str = ""
    handoverDate: str = ""
    remarks: str = ""
    confirmImmediately: bool = True


class ReservationSingleIn(BaseModel):
    jobId: int
    materialId: int
    requiredQty: float = Field(default=0, ge=0)
    reservedQty: float = Field(..., gt=0)
    responsibleName: str = ""
    reservationDate: str = ""
    remarks: str = ""


class ReservationBulkItemIn(BaseModel):
    materialId: int
    requiredQty: float = Field(default=0, ge=0)
    reservedQty: float = Field(..., gt=0)


class ReservationBulkIn(BaseModel):
    jobId: int
    responsibleName: str = ""
    reservationDate: str = ""
    remarks: str = ""
    items: List[ReservationBulkItemIn] = Field(default_factory=list)


class UsageIn(BaseModel):
    usedQty: float = Field(..., gt=0)
    remarks: str = ""


class ReturnSingleIn(BaseModel):
    reservationId: int
    returnQty: float = Field(..., gt=0)
    receivedByName: str = ""
    returnDate: str = ""
    remarks: str = ""


class ReturnBulkItemIn(BaseModel):
    reservationId: int
    returnQty: float = Field(..., gt=0)


class ReturnBulkIn(BaseModel):
    items: List[ReturnBulkItemIn] = Field(default_factory=list)
    receivedByName: str = ""
    returnDate: str = ""
    remarks: str = ""


class JobCreateIn(BaseModel):
    jobNumber: str = Field(..., min_length=1, max_length=100)
    panelName: str = ""
    clientName: str = ""
    status: str = "Planned"
    targetDate: str = ""


class WarehouseLocationIn(BaseModel):
    warehouseKey: str = Field(..., pattern="^(W1|W2)$")
    label: str = ""
    addressNote: str = ""
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    placeId: Optional[str] = None
    clear: bool = False


class JobLocationIn(BaseModel):
    jobId: int
    siteLabel: str = ""
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    sitePlaceId: Optional[str] = None
    clear: bool = False


class WarehouseCreateIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    code: str = ""
    type: str = "Auxiliary"
    address: str = ""
    city: str = ""
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


# ---------------------------------------------------------------------------
# 1. Hydrated Workspace Snapshot
# ---------------------------------------------------------------------------

@router.get("/workspace")
async def get_workspace(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    w1, w2 = await _get_wh_pair(db)
    all_mats = (await db.execute(select(Material).order_by(Material.name.asc()))).scalars().all()
    mats = [m for m in all_mats if m.is_active]
    i1_map = {i.material_id: i for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == w1.id))).scalars().all()}
    i2_map = {i.material_id: i for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == w2.id))).scalars().all()}

    transfers = (await db.execute(select(WarehouseTransfer).order_by(desc(WarehouseTransfer.created_at)).limit(1000))).scalars().all()
    pending_rows = (
        await db.execute(
            select(
                WarehouseTransfer.material_id,
                func.coalesce(
                    func.sum(
                        func.greatest(
                            func.coalesce(WarehouseTransfer.dispatched_qty, WarehouseTransfer.requested_qty, 0)
                            - func.coalesce(WarehouseTransfer.received_qty, 0),
                            0,
                        )
                    ),
                    0,
                ),
                func.count(WarehouseTransfer.id),
            )
            .where(
                and_(
                    WarehouseTransfer.from_warehouse_id == w1.id,
                    WarehouseTransfer.direction == "MAIN_TO_PROD",
                    WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"]),
                )
            )
            .group_by(WarehouseTransfer.material_id)
        )
    ).all()
    transferred_rows = (
        await db.execute(
            select(
                WarehouseTransfer.material_id,
                func.coalesce(func.sum(func.coalesce(WarehouseTransfer.received_qty, 0)), 0),
            )
            .where(
                and_(
                    WarehouseTransfer.from_warehouse_id == w1.id,
                    WarehouseTransfer.direction == "MAIN_TO_PROD",
                    func.coalesce(WarehouseTransfer.received_qty, 0) > 0,
                )
            )
            .group_by(WarehouseTransfer.material_id)
        )
    ).all()
    allocs = (await db.execute(select(MaterialAllocation).where(MaterialAllocation.warehouse_id == w2.id).order_by(desc(MaterialAllocation.created_at)).limit(400))).scalars().all()
    returns = (await db.execute(select(MaterialReturn).order_by(desc(MaterialReturn.created_at)).limit(400))).scalars().all()
    uses = (await db.execute(select(ProductionConsumption).order_by(desc(ProductionConsumption.created_at)))).scalars().all()
    try:
        w1_logs = (
            await db.execute(
                select(Warehouse1InternalLog)
                .where(Warehouse1InternalLog.warehouse_id == w1.id)
                .order_by(desc(Warehouse1InternalLog.created_at))
                .limit(500)
            )
        ).scalars().all()
    except Exception:
        await db.rollback()
        w1_logs = []
    txs = (await db.execute(select(MaterialTransaction).order_by(desc(MaterialTransaction.created_at)).limit(400))).scalars().all()
    jobs = (await db.execute(select(Job).order_by(desc(Job.id)).limit(200))).scalars().all()
    users = (await db.execute(select(User).order_by(User.name.asc()))).scalars().all()
    wh_locs = (await db.execute(select(WarehouseLocation))).scalars().all()
    wh_loc_map = {loc.warehouse_key: loc for loc in wh_locs}
    extra_wh_rows = (
        await db.execute(
            select(Warehouse)
            .where(
                and_(
                    Warehouse.is_active.is_(True),
                    Warehouse.id.notin_([w1.id, w2.id]),
                    Warehouse.latitude.is_not(None),
                    Warehouse.longitude.is_not(None),
                )
            )
            .order_by(Warehouse.id.asc())
        )
    ).scalars().all()

    mat_map = {m.id: m for m in all_mats}
    job_map = {j.id: j for j in jobs}
    wh_map = {w1.id: w1.name, w2.id: w2.name}

    pending_out_by_mat: dict[int, Decimal] = {
        int(mid): round_qty(q or 0) for mid, q, _ in pending_rows
    }
    transferred_by_mat: dict[int, Decimal] = {
        int(mid): round_qty(q or 0) for mid, q in transferred_rows
    }
    in_transit_count = sum(int(cnt or 0) for _, _, cnt in pending_rows)
    in_transit_qty = to_float(sum(pending_out_by_mat.values(), ZERO))

    used_by_mat: dict[int, Decimal] = {}
    used_by_job_mat: dict[tuple[str, int], Decimal] = {}
    for u in uses:
        q = Decimal(str(u.consumed_qty or 0))
        used_by_mat[u.material_id] = used_by_mat.get(u.material_id, Decimal("0")) + q
        key = (str(u.job_number or ""), u.material_id)
        used_by_job_mat[key] = used_by_job_mat.get(key, Decimal("0")) + q

    ret_done_by_mat: dict[int, Decimal] = {}
    ret_pend_by_mat: dict[int, Decimal] = {}
    ret_done_by_job_mat: dict[tuple[str, int], Decimal] = {}
    ret_pend_by_job_mat: dict[tuple[str, int], Decimal] = {}
    for r in returns:
        q = Decimal(str(r.return_qty or 0))
        key = (str(r.job_number or ""), r.material_id)
        if r.status == "RECEIVED":
            ret_done_by_mat[r.material_id] = ret_done_by_mat.get(r.material_id, Decimal("0")) + q
            ret_done_by_job_mat[key] = ret_done_by_job_mat.get(key, Decimal("0")) + q
        elif r.status in ("REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"):
            ret_pend_by_mat[r.material_id] = ret_pend_by_mat.get(r.material_id, Decimal("0")) + q
            ret_pend_by_job_mat[key] = ret_pend_by_job_mat.get(key, Decimal("0")) + q

    w1_used_by_mat: dict[int, Decimal] = {}
    w1_dispatched_by_mat: dict[int, Decimal] = {}
    for lg in w1_logs:
        if lg.status != "ACTIVE":
            continue
        lq = round_qty(lg.quantity)
        if lg.entry_type == "DISPATCH":
            w1_dispatched_by_mat[lg.material_id] = round_qty(w1_dispatched_by_mat.get(lg.material_id, ZERO) + lq)
        else:
            w1_used_by_mat[lg.material_id] = round_qty(w1_used_by_mat.get(lg.material_id, ZERO) + lq)

    materials_out = []
    low_stock_items = []
    tot_w1 = ZERO
    tot_w1_avail = ZERO
    tot_w2 = ZERO
    tot_w2_avail = ZERO
    tot_res = ZERO
    tot_used = ZERO
    tot_unused = ZERO

    for m in mats:
        q1 = round_qty(i1_map[m.id].quantity) if m.id in i1_map else ZERO
        p1 = round_qty(pending_out_by_mat.get(m.id, ZERO))
        w1_u = round_qty(w1_used_by_mat.get(m.id, ZERO))
        w1_d = round_qty(w1_dispatched_by_mat.get(m.id, ZERO))
        gross_tr = round_qty(transferred_by_mat.get(m.id, ZERO))
        w1_avail = max(ZERO, round_qty(q1 - w1_u - w1_d - gross_tr - p1))
        rd = round_qty(ret_done_by_mat.get(m.id, ZERO))
        net_tr = calc_net_transferred(gross_tr, rd)
        q2 = round_qty(i2_map[m.id].quantity) if m.id in i2_map else ZERO
        r2 = round_qty(i2_map[m.id].reserved_quantity) if m.id in i2_map else ZERO
        u2 = round_qty(used_by_mat.get(m.id, ZERO))
        w2_avail = calc_w2_available(q2, r2)
        unused_m = calc_w2_unused(r2, u2)
        w1_res_q = round_qty(i1_map[m.id].reserved_quantity) if m.id in i1_map else ZERO
        min_stock = round_qty(m.minimum_stock or 0)
        threshold = min_stock if min_stock > ZERO else Decimal("10.000")
        combined_avail = max(ZERO, round_qty(w1_avail + w2_avail - w1_res_q))
        is_out = combined_avail <= ZERO
        is_low = is_out or (combined_avail < threshold)
        low_status = "OUT_OF_STOCK" if is_out else ("LOW" if is_low else "OK")

        if p1 > ZERO:
            mat_status = "In Transit"
        elif is_low:
            mat_status = "Low Stock"
        elif w1_avail > ZERO:
            mat_status = "Available"
        elif r2 > ZERO:
            mat_status = "Reserved"
        else:
            mat_status = "Available"

        tot_w1 += q1
        tot_w1_avail += w1_avail
        tot_w2 += q2
        tot_w2_avail += w2_avail
        tot_res += r2
        tot_used += u2
        tot_unused += unused_m

        if is_low:
            low_stock_items.append({
                "id": m.id,
                "name": m.name,
                "sku": m.sku,
                "unit": m.unit or "PCS",
                "minimumStock": _f(min_stock),
                "w1AvailableQty": _f(w1_avail),
                "w2AvailableQty": _f(w2_avail),
                "severity": "OUT_OF_STOCK" if (w1_avail == ZERO and w2_avail == ZERO) else "LOW",
            })

        materials_out.append({
            "id": m.id,
            "sku": m.sku,
            "name": m.name,
            "description": m.description or m.specification or "",
            "unit": m.unit or "PCS",
            "isActive": bool(m.is_active),
            "minimumStock": _f(min_stock),
            "minThreshold": _f(threshold),
            "combinedAvailableQty": _f(combined_avail),
            "lowStockStatus": low_status,
            "isLowStock": is_low,
            "w1CurrentQty": _f(q1),
            "w1ReservedQty": _f(round_qty(i1_map[m.id].reserved_quantity) if m.id in i1_map else ZERO),
            "w1UsedQty": _f(w1_u),
            "w1DispatchedQty": _f(w1_d),
            "w1PendingTransferQty": _f(p1),
            "w1AvailableQty": _f(w1_avail),
            "w1TransferredTotalQty": _f(gross_tr),
            "w1GrossTransferredQty": _f(gross_tr),
            "w1ReturnedReceivedQty": _f(rd),
            "w1NetTransferredQty": _f(net_tr),
            "w2ReceivedQty": _f(q2),
            "w2ReservedQty": _f(r2),
            "w2UsedQty": _f(u2),
            "w2UnusedQty": _f(unused_m),
            "w2AvailableQty": _f(w2_avail),
            "status": mat_status,
        })

    handovers_out = []
    for t in transfers:
        if t.material_id not in mat_map:
            continue
        disp_q = round_qty(t.dispatched_qty or t.requested_qty or 0)
        rcv_q = round_qty(t.received_qty or 0)
        rem_q = max(ZERO, round_qty(disp_q - rcv_q))
        if t.status == "RECEIVED":
            h_status = "Received"
        elif t.status == "PARTIALLY_RECEIVED" or (rcv_q > ZERO and rem_q > ZERO):
            h_status = "Partially Received"
        else:
            h_status = "In Transit"
        handovers_out.append({
            "id": t.id,
            "transferRef": t.transfer_ref or "",
            "materialId": t.material_id,
            "materialName": mat_map[t.material_id].name,
            "unit": mat_map[t.material_id].unit or "PCS",
            "quantity": _f(disp_q),
            "dispatchedQty": _f(disp_q),
            "receivedQty": _f(rcv_q),
            "remainingQty": _f(rem_q),
            "storageLocation": t.storage_location or "",
            "receiptHistory": t.receipt_history_json or [],
            "fromWarehouse": w1.name,
            "toWarehouse": w2.name,
            "sentByName": t.requested_by or "—",
            "receivedByName": t.received_by or "—",
            "handoverDate": t.created_at.date().isoformat() if t.created_at else "",
            "receivedDate": t.received_at.date().isoformat() if t.received_at else "",
            "status": h_status,
            "remarks": t.notes or "",
        })

    reservations_out = []
    for a in allocs:
        if a.material_id not in mat_map:
            continue
        m = mat_map[a.material_id]
        key = (str(a.job_number or ""), a.material_id)
        res_q = round_qty(a.allocated_qty or 0)
        used_q = round_qty(used_by_job_mat.get(key, ZERO))
        ret_q = round_qty(ret_done_by_job_mat.get(key, ZERO))
        pend_q = round_qty(ret_pend_by_job_mat.get(key, ZERO))
        unused_q = calc_job_unused(res_q, used_q, ret_q)
        ret_able = calc_job_returnable(unused_q, pend_q)
        if pend_q > 0:
            st = "Return Pending"
        elif ret_q > 0 and unused_q == 0:
            st = "Returned"
        elif used_q > 0 and unused_q == 0 and res_q > 0:
            st = "Fully Used"
        elif used_q > 0:
            st = "Partially Used"
        else:
            st = "Reserved"
        reservations_out.append({
            "id": a.id,
            "jobId": a.job_id,
            "jobNumber": a.job_number or "—",
            "panelName": a.panel_type or (job_map[a.job_id].panel_name if a.job_id in job_map else "—"),
            "materialId": m.id,
            "materialName": m.name,
            "unit": m.unit or "PCS",
            "requiredQty": _f(a.required_qty or a.allocated_qty),
            "reservedQty": _f(res_q),
            "usedQty": _f(used_q),
            "returnedQty": _f(ret_q),
            "pendingReturnQty": _f(pend_q),
            "unusedQty": _f(unused_q),
            "returnableQty": _f(ret_able),
            "responsibleName": a.allocated_by or "—",
            "reservationDate": a.created_at.date().isoformat() if a.created_at else "",
            "status": st,
        })

    def _ret_status_label(raw: str) -> str:
        if raw == "RECEIVED":
            return "Returned"
        if raw == "VERIFIED_WH2":
            return "Verified"
        return "Return Pending"

    returns_out = [
        {
            "id": r.id,
            "returnRef": r.return_ref or "",
            "route": "W2 → W1",
            "materialId": r.material_id,
            "materialName": mat_map[r.material_id].name if r.material_id in mat_map else "Material",
            "unit": mat_map[r.material_id].unit if r.material_id in mat_map else "PCS",
            "jobNumber": r.job_number or "—",
            "reservedQtySnapshot": _f(round_qty(used_by_job_mat.get((str(r.job_number or ""), r.material_id), ZERO)) + round_qty(r.return_qty)),
            "usedQtySnapshot": _f(used_by_job_mat.get((str(r.job_number or ""), r.material_id), ZERO)),
            "unusedQtySnapshot": _f(r.return_qty),
            "returnQty": _f(r.return_qty),
            "returnedByName": r.requested_by or "—",
            "verifiedByName": r.verified_by or "—",
            "verifiedDate": r.verified_at.date().isoformat() if r.verified_at else "",
            "verificationNotes": r.verification_notes or "",
            "receivedByName": r.received_by or "—",
            "returnDate": r.created_at.date().isoformat() if r.created_at else "",
            "confirmedDate": (r.received_at or r.updated_at).date().isoformat() if (r.status == "RECEIVED" and (r.received_at or r.updated_at)) else "",
            "status": _ret_status_label(r.status),
            "rawStatus": r.status,
            "remarks": r.return_reason or "",
        }
        for r in returns
        if r.material_id in mat_map
    ]

    transactions_out = []
    for tx in txs:
        if tx.material_id not in mat_map:
            continue
        m = mat_map[tx.material_id]
        ref = str(tx.reference_no or "")
        if ref.startswith("IMP"):
            tt, st = "Excel Import", "Received"
        elif ref.startswith("PRCV"):
            tt, st = "Partial Receipt", "Partially Received"
        elif ref.startswith("RCV"):
            tt, st = "Material Received", "Received"
        elif ref.startswith("VRET"):
            tt, st = "Return Verified", "Verified"
        elif ref.startswith("RET"):
            tt, st = "Unused Material Return", "Returned"
        elif ref == "RSV":
            tt, st = "Material Reserved", "Reserved"
        elif ref == "USE":
            tt, st = "Material Used", "Partially Used"
        elif tx.transaction_type == "TRANSFER":
            tt, st = "Warehouse Transfer", "In Transit"
        else:
            tt, st = "Excel Import", "Received"
        transactions_out.append({
            "id": tx.id,
            "referenceNo": ref,
            "transactionDate": tx.created_at.date().isoformat() if tx.created_at else "",
            "materialName": m.name,
            "unit": m.unit or "PCS",
            "transactionType": tt,
            "fromWarehouse": wh_map.get(tx.from_warehouse_id, "External Supplier"),
            "toWarehouse": wh_map.get(tx.to_warehouse_id, "Production"),
            "quantity": _f(tx.quantity),
            "sentByName": "—" if tt == "Material Received" else (tx.performed_by_name or "—"),
            "receivedByName": "—" if tt in ("Material Used", "Material Reserved", "Warehouse Transfer") else (tx.performed_by_name or "—"),
            "jobNumber": tx.job_number or "—",
            "status": st,
            "remarks": tx.notes or "",
        })

    pending_returns_count = sum(1 for r in returns_out if r["rawStatus"] in ("REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"))
    pending_returns_qty = _f(sum(round_qty(r["returnQty"]) for r in returns_out if r["rawStatus"] in ("REQUESTED", "VERIFIED_WH2", "RETURN_PENDING")))

    def _ser_wh_loc(key: str, wh: Warehouse):
        loc = wh_loc_map.get(key)
        if loc and loc.latitude is not None and loc.longitude is not None:
            return {
                "warehouseKey": loc.warehouse_key,
                "label": loc.label or wh.name,
                "addressNote": loc.address_note or "",
                "latitude": float(loc.latitude),
                "longitude": float(loc.longitude),
                "placeId": loc.place_id or "",
                "updatedAt": loc.updated_at.isoformat() if loc.updated_at else None,
            }
        if wh and wh.latitude is not None and wh.longitude is not None:
            return {
                "warehouseKey": key,
                "label": wh.name,
                "addressNote": ", ".join(p for p in [wh.address, wh.city, wh.state] if p) or "",
                "latitude": float(wh.latitude),
                "longitude": float(wh.longitude),
                "placeId": "",
                "updatedAt": wh.updated_at.isoformat() if wh.updated_at else None,
            }
        return None

    job_res_agg: dict[int, dict[str, Any]] = {}
    for r in reservations_out:
        jid = r.get("jobId")
        if not jid:
            continue
        entry = job_res_agg.setdefault(jid, {"reserved": 0.0, "used": 0.0, "unused": 0.0, "materials": []})
        entry["reserved"] += float(r.get("reservedQty") or 0)
        entry["used"] += float(r.get("usedQty") or 0)
        entry["unused"] += float(r.get("unusedQty") or 0)
        entry["materials"].append({
            "materialId": r.get("materialId"),
            "materialName": r.get("materialName"),
            "unit": r.get("unit"),
            "reservedQty": r.get("reservedQty"),
            "usedQty": r.get("usedQty"),
            "unusedQty": r.get("unusedQty"),
        })

    job_sites_out = []
    for j in jobs:
        agg = job_res_agg.get(j.id)
        has_coords = j.site_latitude is not None and j.site_longitude is not None
        if not has_coords and not agg:
            continue
        job_sites_out.append({
            "jobId": j.id,
            "jobNumber": j.job_no,
            "panelName": j.panel_name or j.project_name or "—",
            "clientName": j.client_name or "—",
            "status": j.current_workflow_status or "Planned",
            "siteLabel": j.site_label or "",
            "latitude": float(j.site_latitude) if has_coords else None,
            "longitude": float(j.site_longitude) if has_coords else None,
            "placeId": j.site_place_id or "",
            "reservedQty": agg["reserved"] if agg else 0.0,
            "usedQty": agg["used"] if agg else 0.0,
            "unusedQty": agg["unused"] if agg else 0.0,
            "materials": agg["materials"] if agg else [],
        })

    return {
        "me": {
            "name": user.name or user.username,
            "role": user.role,
            "warehouseRole": _role_from_payload(user),
        },
        "warehouses": {"wh1Name": w1.name, "wh2Name": w2.name},
        "locations": {
            "warehouses": {"w1": _ser_wh_loc("W1", w1), "w2": _ser_wh_loc("W2", w2)},
            "extraWarehouses": [
                {
                    "id": ew.id,
                    "code": ew.code,
                    "label": ew.name,
                    "addressNote": ew.address or "",
                    "city": ew.city or "",
                    "warehouseRole": ew.warehouse_role or "AUXILIARY",
                    "latitude": float(ew.latitude),
                    "longitude": float(ew.longitude),
                }
                for ew in extra_wh_rows
            ],
            "jobSites": job_sites_out,
        },
        "badges": {
            "inTransit": in_transit_count,
            "inTransitQty": in_transit_qty,
            "pendingReturns": pending_returns_count,
        },
        "kpis": {
            "totalMaterialItems": len(materials_out),
            "totalAvailableQty": _f(tot_w1_avail + tot_w2_avail),
            "totalReservedQty": _f(tot_res),
            "totalUsedQty": _f(tot_used),
            "totalUnusedQty": _f(tot_unused),
            "totalInWh1": _f(tot_w1),
            "totalWh1Available": _f(tot_w1_avail),
            "totalInWh2": _f(tot_w2),
            "totalWh2Available": _f(tot_w2_avail),
            "inTransitQty": in_transit_qty,
            "inTransitCount": in_transit_count,
            "pendingReturnsQty": pending_returns_qty,
            "pendingReturnsCount": pending_returns_count,
            "lowStockAlertsCount": len(low_stock_items),
        },
        "lowStockItems": low_stock_items,
        "w1Logs": [
            {
                "id": lg.id,
                "logRef": lg.log_ref or "",
                "date": lg.created_at.strftime("%d %b %Y") if lg.created_at else "",
                "isoDate": lg.created_at.date().isoformat() if lg.created_at else "",
                "materialId": lg.material_id,
                "materialName": mat_map[lg.material_id].name if lg.material_id in mat_map else "Material",
                "unit": mat_map[lg.material_id].unit if lg.material_id in mat_map else "PCS",
                "entryType": lg.entry_type,
                "typeLabel": "Dispatch" if lg.entry_type == "DISPATCH" else "Internal Use",
                "jobId": lg.job_id,
                "jobNumber": lg.job_number or "—",
                "panelName": lg.panel_name or "",
                "quantity": _f(lg.quantity),
                "siteRecipient": lg.site_recipient or "—",
                "invoiceRefNo": lg.invoice_ref_no or "—",
                "amount": float(lg.amount) if lg.amount is not None else None,
                "recordedByName": lg.recorded_by_name or "—",
                "remarks": lg.remarks or "—",
                "status": lg.status,
                "reversedByName": lg.reversed_by_name or "",
                "reversedDate": lg.reversed_at.strftime("%d %b %Y") if lg.reversed_at else "",
            }
            for lg in w1_logs
            if lg.material_id in mat_map
        ],
        "materials": materials_out,
        "handovers": handovers_out,
        "reservations": reservations_out,
        "returns": returns_out,
        "transactions": transactions_out,
        "jobs": [
            {
                "id": j.id,
                "jobNumber": j.job_no,
                "panelName": j.panel_name or j.project_name or "—",
                "clientName": j.client_name or "—",
                "status": j.current_workflow_status or "Planned",
                "targetDate": j.delivery_date or "",
            }
            for j in jobs
        ],
        "employees": [
            {
                "id": u.id,
                "name": u.name,
                "email": u.email or "—",
                "department": ", ".join(d.title() for d in (u.departments or [])) or "General",
                "role": _role_from_user(u),
                "active": bool(u.is_active),
            }
            for u in users
            if u.name
        ],
    }


# ---------------------------------------------------------------------------
# 2. Excel Import (W1 [Admin] / W2 [Admin, W2])
# ---------------------------------------------------------------------------

@router.post("/materials/import")
async def import_materials(
    payload: ImportIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    dest_is_w2 = payload.destination == "Warehouse 2"
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"} if dest_is_w2 else {"Warehouse Admin", "Warehouse 1 User"})
    if not payload.rows:
        raise HTTPException(status_code=400, detail="No rows to import.")
    if len(payload.rows) > 500:
        raise HTTPException(status_code=400, detail="Maximum 500 rows per batch.")

    w1, w2 = await _get_wh_pair(db)
    target = w2 if dest_is_w2 else w1
    actor = user.name or user.username
    now = datetime.now(timezone.utc)
    added = 0
    updated = 0

    seen_in_batch: set[str] = set()
    for row in payload.rows:
        nm = " ".join((row.name or "").strip().split())
        if not nm:
            continue
        norm_nm = normalize_material_name(nm)
        if norm_nm in seen_in_batch:
            raise HTTPException(status_code=400, detail=f"Duplicate material '{nm}' found inside Excel batch.")
        seen_in_batch.add(norm_nm)
        mat = (await db.execute(select(Material).where(func.lower(func.trim(Material.name)) == norm_nm))).scalars().first()
        if not mat:
            mat = Material(
                sku=_sku(nm), name=nm, category="Others", unit=row.unit.strip() or "PCS",
                description=row.description.strip(), specification=row.description.strip(),
                minimum_stock=ZERO, reorder_quantity=ZERO, is_active=True,
            )
            db.add(mat)
            await db.flush()
            added += 1
        else:
            if not mat.is_active:
                mat.is_active = True
            updated += 1

        inv = await _lock_inv(db, target.id, mat.id, create=True)
        qty = round_qty(row.openingQty)
        inv.quantity = round_qty(round_qty(inv.quantity) + qty)
        inv.last_movement_at = now
        db.add(MaterialTransaction(
            transaction_type="INWARD", material_id=mat.id, to_warehouse_id=target.id, quantity=qty,
            balance_after_to=inv.quantity, reference_no=f"IMP-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
            notes=f"Excel Import to {target.name} ({payload.fileName}). {payload.remarks}".strip(),
            performed_by_user_id=user.id, performed_by_name=actor,
        ))

    db.add(MaterialImport(
        file_name=payload.fileName, import_type="MASTER", warehouse_id=target.id, status="APPROVED",
        total_rows=len(payload.rows), success_rows=added + updated, failed_rows=0,
        uploaded_by_user_id=user.id, uploaded_by_name=actor,
        approved_by_user_id=user.id, approved_by_name=actor, approved_at=now,
    ))
    await db.commit()
    return {"ok": True, "added": added, "updated": updated, "destination": target.name}


# ---------------------------------------------------------------------------
# 3. Safe Transactional Delete Semantics
# ---------------------------------------------------------------------------

@router.get("/materials/{mat_id}/delete-impact")
async def get_material_delete_impact(
    mat_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    mat = (await db.execute(select(Material).where(Material.id == mat_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    transfers = (await db.execute(select(func.count(WarehouseTransfer.id)).where(WarehouseTransfer.material_id == mat_id))).scalar() or 0
    in_transit = (await db.execute(select(func.count(WarehouseTransfer.id)).where(and_(WarehouseTransfer.material_id == mat_id, WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"]))))).scalar() or 0
    allocs = (await db.execute(select(func.count(MaterialAllocation.id)).where(MaterialAllocation.material_id == mat_id))).scalar() or 0
    consumptions = (await db.execute(select(func.count(ProductionConsumption.id)).where(ProductionConsumption.material_id == mat_id))).scalar() or 0
    returns = (await db.execute(select(func.count(MaterialReturn.id)).where(MaterialReturn.material_id == mat_id))).scalar() or 0
    w1_log_count = (await db.execute(select(func.count(Warehouse1InternalLog.id)).where(Warehouse1InternalLog.material_id == mat_id))).scalar() or 0
    txs = (await db.execute(select(func.count(MaterialTransaction.id)).where(MaterialTransaction.material_id == mat_id))).scalar() or 0
    has_history = (transfers + returns + consumptions + allocs + w1_log_count) > 0
    return {
        "materialId": mat.id,
        "name": mat.name,
        "transfers": int(transfers),
        "inTransit": int(in_transit),
        "allocations": int(allocs),
        "consumptions": int(consumptions),
        "returns": int(returns),
        "w1Logs": int(w1_log_count),
        "transactions": int(txs),
        "canHardDelete": (not has_history and in_transit == 0),
        "recommendDeactivate": has_history,
    }


@router.post("/materials/{mat_id}/deactivate")
async def deactivate_material(
    mat_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    mat = (await db.execute(select(Material).where(Material.id == mat_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    in_transit = (await db.execute(select(func.count(WarehouseTransfer.id)).where(and_(WarehouseTransfer.material_id == mat_id, WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"]))))).scalar() or 0
    if in_transit > 0:
        raise HTTPException(status_code=400, detail="Cannot deactivate material with pending In Transit transfers.")
    mat.is_active = False
    await db.commit()
    return {"ok": True, "materialId": mat.id, "isActive": False}


@router.post("/materials/delete")
async def delete_w1_materials(
    payload: IdsIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    ids = list({int(x) for x in payload.ids})
    if not ids:
        raise HTTPException(status_code=400, detail="No material IDs provided.")
    try:
        await db.execute(delete(Warehouse1InternalLog).where(Warehouse1InternalLog.material_id.in_(ids)))
    except Exception:
        await db.rollback()
    await db.execute(delete(MaterialReturn).where(MaterialReturn.material_id.in_(ids)))
    await db.execute(delete(PurchaseRequirement).where(PurchaseRequirement.material_id.in_(ids)))
    await db.execute(delete(MaterialAllocation).where(MaterialAllocation.material_id.in_(ids)))
    await db.execute(delete(ProductionConsumption).where(ProductionConsumption.material_id.in_(ids)))
    await db.execute(delete(WarehouseTransfer).where(WarehouseTransfer.material_id.in_(ids)))
    await db.execute(delete(StockAlert).where(StockAlert.material_id.in_(ids)))
    await db.execute(delete(JobReconciliation).where(JobReconciliation.material_id.in_(ids)))
    await db.execute(delete(JobBom).where(JobBom.material_id.in_(ids)))
    await db.execute(delete(MaterialTransaction).where(MaterialTransaction.material_id.in_(ids)))
    await db.execute(delete(WarehouseInventory).where(WarehouseInventory.material_id.in_(ids)))
    await db.execute(delete(Material).where(Material.id.in_(ids)))
    await db.commit()
    return {"ok": True, "deletedCount": len(ids)}


@router.post("/warehouse2/materials/delete")
async def delete_w2_materials(
    payload: IdsIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    ids = list({int(x) for x in payload.ids})
    if not ids:
        raise HTTPException(status_code=400, detail="No material IDs provided.")
    in_transit = (
        await db.execute(
            select(func.count(WarehouseTransfer.id)).where(
                and_(
                    WarehouseTransfer.material_id.in_(ids),
                    WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT"]),
                )
            )
        )
    ).scalar() or 0
    if in_transit > 0:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete materials with pending In Transit handovers. Confirm or resolve transfers first.",
        )
    w1, w2 = await _get_wh_pair(db)
    fully_deleted = 0

    for mid in ids:
        await db.execute(delete(MaterialReturn).where(MaterialReturn.material_id == mid))
        await db.execute(delete(PurchaseRequirement).where(PurchaseRequirement.material_id == mid))
        await db.execute(delete(MaterialAllocation).where(and_(MaterialAllocation.material_id == mid, MaterialAllocation.warehouse_id == w2.id)))
        await db.execute(delete(ProductionConsumption).where(and_(ProductionConsumption.material_id == mid, ProductionConsumption.warehouse_id == w2.id)))
        inv2 = await _lock_inv(db, w2.id, mid, create=False)
        if inv2:
            inv2.quantity = Decimal("0")
            inv2.reserved_quantity = Decimal("0")
        inv1 = await _lock_inv(db, w1.id, mid, create=False)
        w1_qty = Decimal(str(inv1.quantity)) if inv1 else Decimal("0")
        pend = (await db.execute(select(func.coalesce(func.sum(WarehouseTransfer.requested_qty), 0)).where(and_(WarehouseTransfer.from_warehouse_id == w1.id, WarehouseTransfer.material_id == mid, WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT"]))))).scalar() or 0
        if w1_qty <= 0 and Decimal(str(pend)) <= 0:
            await db.execute(delete(WarehouseTransfer).where(WarehouseTransfer.material_id == mid))
            await db.execute(delete(MaterialTransaction).where(MaterialTransaction.material_id == mid))
            await db.execute(delete(StockAlert).where(StockAlert.material_id == mid))
            await db.execute(delete(JobReconciliation).where(JobReconciliation.material_id == mid))
            await db.execute(delete(JobBom).where(JobBom.material_id == mid))
            await db.execute(delete(WarehouseInventory).where(WarehouseInventory.material_id == mid))
            await db.execute(delete(Material).where(Material.id == mid))
            fully_deleted += 1

    await db.commit()
    return {"ok": True, "clearedCount": len(ids), "fullyDeleted": fully_deleted}


@router.post("/reservations/delete")
async def delete_reservations(
    payload: IdsIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    ids = list({int(x) for x in payload.ids})
    if not ids:
        raise HTTPException(status_code=400, detail="No reservation IDs provided.")

    allocs = (await db.execute(select(MaterialAllocation).where(MaterialAllocation.id.in_(ids)).with_for_update())).scalars().all()
    for a in allocs:
        await db.execute(delete(MaterialReturn).where(and_(MaterialReturn.material_id == a.material_id, MaterialReturn.job_number == a.job_number)))
        inv2 = await _lock_inv(db, a.warehouse_id, a.material_id, create=False)
        if inv2:
            inv2.reserved_quantity = max(Decimal("0"), Decimal(str(inv2.reserved_quantity)) - Decimal(str(a.allocated_qty or 0)))
        await db.delete(a)
    await db.commit()
    return {"ok": True, "deletedCount": len(allocs)}


# ---------------------------------------------------------------------------
# 4. Handovers (Single, Bulk, Confirm Single, Confirm Bulk)
# ---------------------------------------------------------------------------

async def _do_send_handover(db: AsyncSession, w1: Warehouse, w2: Warehouse, mat_id: int, qty_f: float, recv_name: str, remarks: str, user: UserPayload, direct: bool):
    mat = (await db.execute(select(Material).where(Material.id == mat_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    inv1, inv2 = await _lock_pair(db, w1.id, w2.id, mat.id, create_b=direct)
    q1 = round_qty(inv1.quantity) if inv1 else ZERO
    pending = round_qty(
        (
            await db.execute(
                select(
                    func.coalesce(
                        func.sum(
                            func.greatest(
                                func.coalesce(WarehouseTransfer.dispatched_qty, WarehouseTransfer.requested_qty, 0)
                                - func.coalesce(WarehouseTransfer.received_qty, 0),
                                0,
                            )
                        ),
                        0,
                    )
                ).where(
                    and_(
                        WarehouseTransfer.from_warehouse_id == w1.id,
                        WarehouseTransfer.material_id == mat.id,
                        WarehouseTransfer.direction == "MAIN_TO_PROD",
                        WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"]),
                    )
                )
            )
        ).scalar()
        or 0
    )
    available = calc_w1_available(q1, pending)
    qty = round_qty(qty_f)
    if qty > available:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient available stock for {mat.name}. Available: {_f(available)} ({_f(pending)} In Transit).",
        )
    now = datetime.now(timezone.utc)
    actor = user.name or user.username
    ref = f"HND-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    if direct:
        # Direct Dispatch: deduct W1 and credit W2 in one atomic transaction (In Transit stays 0)
        inv1.quantity = round_qty(q1 - qty)
        inv1.last_movement_at = now
        inv2.quantity = round_qty(round_qty(inv2.quantity) + qty)
        inv2.last_movement_at = now
        history = [{"qty": _f(qty), "receivedBy": recv_name or actor, "receivedAt": now.isoformat(), "notes": remarks or "Direct dispatch"}]
        tr = WarehouseTransfer(
            transfer_ref=ref, direction="MAIN_TO_PROD", from_warehouse_id=w1.id, to_warehouse_id=w2.id,
            material_id=mat.id, requested_qty=qty, dispatched_qty=qty, received_qty=qty,
            status="RECEIVED", requested_by=actor, dispatched_by=actor, dispatched_at=now,
            received_by=recv_name or actor, received_by_user_id=user.id, received_at=now,
            notes=remarks, receipt_history_json=history,
        )
        db.add(tr)
        db.add(MaterialTransaction(
            transaction_type="TRANSFER", material_id=mat.id, from_warehouse_id=w1.id, to_warehouse_id=w2.id,
            quantity=qty, balance_after_from=inv1.quantity, balance_after_to=inv2.quantity,
            reference_no=f"RCV-{ref}", notes=f"Direct Transfer by {actor}. {remarks}".strip(),
            performed_by_user_id=user.id, performed_by_name=actor,
        ))
    else:
        # Two-step lock: keep w1CurrentQty unchanged until W2 confirms partial/full receipt
        inv1.in_transit_quantity = round_qty(round_qty(inv1.in_transit_quantity) + qty)
        inv1.last_movement_at = now
        tr = WarehouseTransfer(
            transfer_ref=ref, direction="MAIN_TO_PROD", from_warehouse_id=w1.id, to_warehouse_id=w2.id,
            material_id=mat.id, requested_qty=qty, dispatched_qty=qty, received_qty=ZERO,
            status="IN_TRANSIT", requested_by=actor, dispatched_by=actor, dispatched_at=now,
            received_by=recv_name, received_at=None, notes=remarks, receipt_history_json=[],
        )
        db.add(tr)
        db.add(MaterialTransaction(
            transaction_type="TRANSFER", material_id=mat.id, from_warehouse_id=w1.id, to_warehouse_id=w2.id,
            quantity=qty, reference_no=ref, notes=f"Handover dispatched to {recv_name or w2.name}. {remarks}".strip(),
            performed_by_user_id=user.id, performed_by_name=actor,
        ))
        await db.flush()


@router.post("/handovers")
async def create_handover(payload: HandoverSingleIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    w1, w2 = await _get_wh_pair(db)
    await _do_send_handover(db, w1, w2, payload.materialId, payload.quantity, payload.receivedByName, payload.remarks, user, payload.confirmImmediately)
    await db.commit()
    return {"ok": True}


@router.post("/handovers/bulk")
async def create_handover_bulk(payload: HandoverBulkIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    w1, w2 = await _get_wh_pair(db)
    for item in payload.items:
        await _do_send_handover(db, w1, w2, item.materialId, item.quantity, payload.receivedByName, payload.remarks, user, payload.confirmImmediately)
    await db.commit()
    return {"ok": True, "count": len(payload.items)}


async def _do_receive_handover(
    db: AsyncSession,
    tid: int,
    user: UserPayload,
    receive_qty_f: Optional[float] = None,
    storage_location: str = "",
    notes: str = "",
):
    tr = (await db.execute(select(WarehouseTransfer).where(WarehouseTransfer.id == tid).with_for_update())).scalars().first()
    if not tr or tr.status == "RECEIVED":
        return None
    disp_q = round_qty(tr.dispatched_qty or tr.requested_qty or 0)
    prev_rcv = round_qty(tr.received_qty or 0)
    remaining = max(ZERO, round_qty(disp_q - prev_rcv))
    if remaining <= ZERO:
        tr.status = "RECEIVED"
        return {"id": tr.id, "status": tr.status, "receivedQty": _f(prev_rcv), "remainingQty": 0.0}
    qty = remaining if receive_qty_f is None else round_qty(receive_qty_f)
    if qty <= ZERO:
        raise HTTPException(status_code=400, detail="Received quantity must be greater than zero.")
    if qty > remaining:
        raise HTTPException(status_code=400, detail=f"Cannot receive more than remaining qty ({_f(remaining)}).")

    inv1, inv2 = await _lock_pair(db, tr.from_warehouse_id, tr.to_warehouse_id, tr.material_id, create_b=True)
    if not inv1 or round_qty(inv1.quantity) < qty:
        raise HTTPException(status_code=400, detail="Insufficient stock in Warehouse 1 to confirm handover receipt.")
    now = datetime.now(timezone.utc)
    receiver = user.name or user.username
    inv1.quantity = round_qty(round_qty(inv1.quantity) - qty)
    inv1.in_transit_quantity = max(ZERO, round_qty(round_qty(inv1.in_transit_quantity) - qty))
    inv1.last_movement_at = now
    inv2.quantity = round_qty(round_qty(inv2.quantity) + qty)
    inv2.last_movement_at = now

    new_rcv = round_qty(prev_rcv + qty)
    new_rem = max(ZERO, round_qty(disp_q - new_rcv))
    tr.received_qty = new_rcv
    tr.status = "RECEIVED" if new_rem == ZERO else "PARTIALLY_RECEIVED"
    tr.received_by = receiver
    tr.received_by_user_id = user.id
    tr.received_at = now
    if storage_location.strip():
        tr.storage_location = storage_location.strip()
    history = list(tr.receipt_history_json or [])
    history.append({
        "qty": _f(qty),
        "receivedBy": receiver,
        "receivedAt": now.isoformat(),
        "storageLocation": storage_location.strip(),
        "notes": notes.strip(),
        "statusAfter": tr.status,
    })
    tr.receipt_history_json = history

    ref_prefix = "RCV" if tr.status == "RECEIVED" else "PRCV"
    db.add(MaterialTransaction(
        transaction_type="INWARD", material_id=tr.material_id, from_warehouse_id=tr.from_warehouse_id,
        to_warehouse_id=tr.to_warehouse_id, quantity=qty, balance_after_from=inv1.quantity,
        balance_after_to=inv2.quantity, reference_no=f"{ref_prefix}-{tr.transfer_ref}-{len(history)}",
        notes=f"{'Partial receipt' if new_rem > ZERO else 'Material Received'} ({_f(qty)}) by {receiver} (Sent by {tr.requested_by}). {notes}".strip(),
        performed_by_user_id=user.id, performed_by_name=receiver,
    ))
    return {"id": tr.id, "status": tr.status, "receivedQty": _f(new_rcv), "remainingQty": _f(new_rem)}


@router.post("/handovers/{tid}/receive")
async def receive_handover_partial(
    tid: int,
    payload: HandoverReceiveIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    res = await _do_receive_handover(db, tid, user, payload.receivedQty, payload.storageLocation, payload.notes)
    if not res:
        raise HTTPException(status_code=400, detail="Transfer not found or already fully received.")
    await db.commit()
    return {"ok": True, **res}


@router.post("/handovers/{tid}/confirm")
async def confirm_handover_single(tid: int, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    res = await _do_receive_handover(db, tid, user, None, "", "")
    await db.commit()
    return {"ok": bool(res), **(res or {})}


@router.post("/handovers/bulk-confirm")
async def confirm_handover_bulk(payload: IdsIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    cnt = 0
    for tid in payload.ids:
        if await _do_receive_handover(db, tid, user, None, "", ""):
            cnt += 1
    await db.commit()
    return {"ok": True, "confirmedCount": cnt}


# ---------------------------------------------------------------------------
# 5. Reservations (Single/Bulk) & Actual Usage
# ---------------------------------------------------------------------------

async def _do_reserve(db: AsyncSession, w2: Warehouse, job: Job, mat_id: int, req_q: float, res_q: float, person: str, remarks: str, user: UserPayload):
    mat = (await db.execute(select(Material).where(Material.id == mat_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    inv2 = await _lock_inv(db, w2.id, mat.id, create=False)
    rec = round_qty(inv2.quantity) if inv2 else ZERO
    res = round_qty(inv2.reserved_quantity) if inv2 else ZERO
    avail = calc_w2_available(rec, res)
    qty = round_qty(res_q)
    if qty > avail:
        raise HTTPException(status_code=400, detail=f"Insufficient W2 stock for {mat.name}. Available: {_f(avail)}.")
    inv2.reserved_quantity = round_qty(res + qty)
    db.add(MaterialAllocation(
        job_id=job.id, job_number=job.job_no, panel_type=job.panel_name or "", department="production",
        warehouse_id=w2.id, material_id=mat.id, required_qty=Decimal(str(req_q or res_q)),
        allocated_qty=qty, remaining_qty=qty, reservation_status="RESERVED", status="ALLOCATED",
        allocated_by=person or user.name or user.username,
    ))
    db.add(MaterialTransaction(
        transaction_type="ADJUSTMENT", material_id=mat.id, to_warehouse_id=w2.id, quantity=qty,
        job_number=job.job_no, reference_no="RSV",
        notes=f"Reserved for {job.job_no}. {remarks}".strip(),
        performed_by_user_id=user.id, performed_by_name=person or user.name or user.username,
    ))


@router.post("/reservations")
async def create_reservation_single(payload: ReservationSingleIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    _, w2 = await _get_wh_pair(db)
    job = (await db.execute(select(Job).where(Job.id == payload.jobId))).scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    await _do_reserve(db, w2, job, payload.materialId, payload.requiredQty, payload.reservedQty, payload.responsibleName, payload.remarks, user)
    await db.commit()
    return {"ok": True}


@router.post("/reservations/bulk")
async def create_reservation_bulk(payload: ReservationBulkIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    _, w2 = await _get_wh_pair(db)
    job = (await db.execute(select(Job).where(Job.id == payload.jobId))).scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    for item in payload.items:
        await _do_reserve(db, w2, job, item.materialId, item.requiredQty, item.reservedQty, payload.responsibleName, payload.remarks, user)
    await db.commit()
    return {"ok": True, "count": len(payload.items)}


@router.post("/reservations/{res_id}/usage")
async def record_reservation_usage(res_id: int, payload: UsageIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    alloc = (await db.execute(select(MaterialAllocation).where(MaterialAllocation.id == res_id).with_for_update())).scalars().first()
    if not alloc:
        raise HTTPException(status_code=404, detail="Reservation not found.")
    used_prev = (await db.execute(select(func.coalesce(func.sum(ProductionConsumption.consumed_qty), 0)).where(and_(ProductionConsumption.material_id == alloc.material_id, ProductionConsumption.job_number == alloc.job_number)))).scalar() or 0
    ret_done = (await db.execute(select(func.coalesce(func.sum(MaterialReturn.return_qty), 0)).where(and_(MaterialReturn.material_id == alloc.material_id, MaterialReturn.job_number == alloc.job_number, MaterialReturn.status == "RECEIVED")))).scalar() or 0
    ret_pend = (await db.execute(select(func.coalesce(func.sum(MaterialReturn.return_qty), 0)).where(and_(MaterialReturn.material_id == alloc.material_id, MaterialReturn.job_number == alloc.job_number, MaterialReturn.status.in_(["REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"]))))).scalar() or 0
    max_use = max(Decimal("0"), Decimal(str(alloc.allocated_qty or 0)) - Decimal(str(used_prev)) - Decimal(str(ret_done)) - Decimal(str(ret_pend)))
    qty = Decimal(str(payload.usedQty))
    if qty > max_use:
        raise HTTPException(status_code=400, detail=f"Exceeds usable balance. Max: {_f(max_use)}.")

    job_id = alloc.job_id or ((await db.execute(select(Job.id).order_by(desc(Job.id)).limit(1))).scalar())
    actor = user.name or user.username
    unused_after = max(Decimal("0"), max_use - qty)
    db.add(ProductionConsumption(
        job_id=job_id, job_number=alloc.job_number, material_id=alloc.material_id,
        warehouse_id=alloc.warehouse_id, issued_qty=alloc.allocated_qty, consumed_qty=qty,
        unused_qty=unused_after, remarks=payload.remarks, recorded_by=actor,
    ))
    db.add(MaterialTransaction(
        transaction_type="OUTWARD", material_id=alloc.material_id, from_warehouse_id=alloc.warehouse_id,
        quantity=qty, job_number=alloc.job_number, reference_no="USE",
        notes=f"Used {_f(qty)} ({_f(unused_after)} unused). {payload.remarks}".strip(),
        performed_by_user_id=user.id, performed_by_name=actor,
    ))
    await db.commit()
    return {"ok": True, "unusedQty": _f(unused_after)}


# ---------------------------------------------------------------------------
# 6. Returns (Single, Bulk, Confirm Single, Confirm Bulk)
# ---------------------------------------------------------------------------

async def _do_request_return(db: AsyncSession, w1: Warehouse, w2: Warehouse, res_id: int, ret_qty_f: float, recv_name: str, remarks: str, user: UserPayload):
    alloc = (await db.execute(select(MaterialAllocation).where(MaterialAllocation.id == res_id).with_for_update())).scalars().first()
    if not alloc:
        raise HTTPException(status_code=404, detail="Reservation not found.")
    used = (await db.execute(select(func.coalesce(func.sum(ProductionConsumption.consumed_qty), 0)).where(and_(ProductionConsumption.material_id == alloc.material_id, ProductionConsumption.job_number == alloc.job_number)))).scalar() or 0
    ret_done = (await db.execute(select(func.coalesce(func.sum(MaterialReturn.return_qty), 0)).where(and_(MaterialReturn.material_id == alloc.material_id, MaterialReturn.job_number == alloc.job_number, MaterialReturn.status == "RECEIVED")))).scalar() or 0
    ret_pend = (await db.execute(select(func.coalesce(func.sum(MaterialReturn.return_qty), 0)).where(and_(MaterialReturn.material_id == alloc.material_id, MaterialReturn.job_number == alloc.job_number, MaterialReturn.status.in_(["REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"]))))).scalar() or 0
    max_ret = max(Decimal("0"), Decimal(str(alloc.allocated_qty or 0)) - Decimal(str(used)) - Decimal(str(ret_done)) - Decimal(str(ret_pend)))
    qty = Decimal(str(ret_qty_f))
    if qty > max_ret:
        raise HTTPException(status_code=400, detail=f"Exceeds returnable unused qty. Max: {_f(max_ret)}.")
    actor = user.name or user.username
    db.add(MaterialReturn(
        return_ref=f"RET-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}",
        job_number=alloc.job_number, material_id=alloc.material_id,
        from_warehouse_id=w2.id, to_warehouse_id=w1.id, return_qty=round_qty(qty),
        return_reason=remarks, status="REQUESTED", requested_by=actor, received_by=recv_name,
    ))


@router.post("/returns/{rid}/verify")
async def verify_return_single(rid: int, payload: ReturnVerifyIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User", "Warehouse 1 User"})
    ret = (await db.execute(select(MaterialReturn).where(MaterialReturn.id == rid).with_for_update())).scalars().first()
    if not ret:
        raise HTTPException(status_code=404, detail="Return request not found.")
    if ret.status == "RECEIVED":
        raise HTTPException(status_code=400, detail="Return is already received.")
    now = datetime.now(timezone.utc)
    actor = user.name or user.username
    ret.status = "VERIFIED_WH2"
    ret.verified_by = actor
    ret.verified_by_user_id = user.id
    ret.verified_at = now
    ret.verification_notes = payload.notes.strip()
    db.add(MaterialTransaction(
        transaction_type="ADJUSTMENT", material_id=ret.material_id, from_warehouse_id=ret.from_warehouse_id,
        to_warehouse_id=ret.to_warehouse_id, quantity=round_qty(ret.return_qty),
        job_number=ret.job_number, reference_no=f"VRET-{ret.return_ref}",
        notes=f"Return physically verified by {actor}. {payload.notes}".strip(),
        performed_by_user_id=user.id, performed_by_name=actor,
    ))
    await db.commit()
    return {"ok": True, "id": ret.id, "status": "Verified"}


@router.post("/returns")
async def create_return_single(payload: ReturnSingleIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    w1, w2 = await _get_wh_pair(db)
    await _do_request_return(db, w1, w2, payload.reservationId, payload.returnQty, payload.receivedByName, payload.remarks, user)
    await db.commit()
    return {"ok": True}


class W2StockReturnItemIn(BaseModel):
    materialId: int
    returnQty: float = Field(..., gt=0)


class W2StockReturnBulkIn(BaseModel):
    items: List[W2StockReturnItemIn] = Field(default_factory=list)
    receivedByName: str = ""
    remarks: str = ""


@router.post("/warehouse2/returns/bulk")
async def create_w2_stock_return_bulk(
    payload: W2StockReturnBulkIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    if not payload.items:
        raise HTTPException(status_code=400, detail="Select at least one material to return.")
    w1, w2 = await _get_wh_pair(db)
    actor = user.name or user.username
    now = datetime.now(timezone.utc)
    for item in payload.items:
        mat = (await db.execute(select(Material).where(Material.id == item.materialId))).scalars().first()
        if not mat:
            raise HTTPException(status_code=404, detail="Material not found.")
        inv2 = await _lock_inv(db, w2.id, mat.id, create=False)
        rec = round_qty(inv2.quantity) if inv2 else ZERO
        res = round_qty(inv2.reserved_quantity) if inv2 else ZERO
        pend_direct = round_qty(
            (await db.execute(
                select(func.coalesce(func.sum(MaterialReturn.return_qty), 0)).where(
                    and_(
                        MaterialReturn.material_id == mat.id,
                        MaterialReturn.from_warehouse_id == w2.id,
                        MaterialReturn.job_number == "W2-STOCK",
                        MaterialReturn.status.in_(["REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"]),
                    )
                )
            )).scalar() or 0
        )
        max_ret = max(ZERO, round_qty(rec - res - pend_direct))
        qty = round_qty(item.returnQty)
        if qty > max_ret:
            raise HTTPException(
                status_code=400,
                detail=f"Exceeds returnable W2 stock for {mat.name}. Max: {_f(max_ret)}.",
            )
        db.add(MaterialReturn(
            return_ref=f"RET-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}",
            job_number="W2-STOCK",
            material_id=mat.id,
            from_warehouse_id=w2.id,
            to_warehouse_id=w1.id,
            return_qty=qty,
            return_reason=payload.remarks.strip(),
            status="RETURN_PENDING",
            requested_by=actor,
            received_by=payload.receivedByName.strip(),
        ))
    await db.commit()
    return {"ok": True, "count": len(payload.items)}


@router.post("/returns/bulk")
async def create_return_bulk(payload: ReturnBulkIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 2 User"})
    w1, w2 = await _get_wh_pair(db)
    for item in payload.items:
        await _do_request_return(db, w1, w2, item.reservationId, item.returnQty, payload.receivedByName, payload.remarks, user)
    await db.commit()
    return {"ok": True, "count": len(payload.items)}


async def _do_confirm_return(db: AsyncSession, rid: int, user: UserPayload):
    ret = (await db.execute(select(MaterialReturn).where(MaterialReturn.id == rid).with_for_update())).scalars().first()
    if not ret or ret.status == "RECEIVED":
        return False
    qty = round_qty(ret.return_qty or 0)
    inv2, inv1 = await _lock_pair(db, ret.from_warehouse_id, ret.to_warehouse_id, ret.material_id, create_b=True)
    if inv2:
        inv2.quantity = max(ZERO, round_qty(round_qty(inv2.quantity) - qty))
        if ret.job_number != "W2-STOCK":
            inv2.reserved_quantity = max(ZERO, round_qty(round_qty(inv2.reserved_quantity) - qty))
    inv1.quantity = round_qty(round_qty(inv1.quantity) + qty)
    inv1.returned_quantity = round_qty(round_qty(inv1.returned_quantity) + qty)
    now = datetime.now(timezone.utc)
    inv1.last_movement_at = now
    receiver = user.name or user.username
    ret.status = "RECEIVED"
    ret.accepted_reusable_qty = qty
    ret.received_by = ret.received_by or receiver
    ret.received_by_user_id = user.id
    ret.received_at = now
    db.add(MaterialTransaction(
        transaction_type="TRANSFER", material_id=ret.material_id, from_warehouse_id=ret.from_warehouse_id,
        to_warehouse_id=ret.to_warehouse_id, quantity=qty, balance_after_to=inv1.quantity,
        job_number=ret.job_number, reference_no=ret.return_ref,
        notes=f"Return confirmed by {ret.received_by} (Returned by {ret.requested_by})",
        performed_by_user_id=user.id, performed_by_name=receiver,
    ))
    return True


@router.post("/returns/{rid}/confirm")
async def confirm_return_single(rid: int, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    ok = await _do_confirm_return(db, rid, user)
    await db.commit()
    return {"ok": ok}


@router.post("/returns/bulk-confirm")
async def confirm_return_bulk(payload: IdsIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    cnt = 0
    for rid in payload.ids:
        if await _do_confirm_return(db, rid, user):
            cnt += 1
    await db.commit()
    return {"ok": True, "confirmedCount": cnt}


# ---------------------------------------------------------------------------
# 7. Jobs & Employees (pgAdmin)
# ---------------------------------------------------------------------------

@router.post("/jobs")
async def create_job(payload: JobCreateIn, db: AsyncSession = Depends(get_db), user: UserPayload = Depends(get_current_user)):
    _require_role(user, {"Warehouse Admin"})
    ex = (await db.execute(select(Job).where(func.lower(Job.job_no) == payload.jobNumber.strip().lower()))).scalars().first()
    if ex:
        raise HTTPException(status_code=409, detail="Job Number already exists.")
    max_ext = (await db.execute(select(func.coalesce(func.max(Job.external_id), 1000)))).scalar() or 1000
    j = Job(
        external_id=int(max_ext) + 1,
        job_no=payload.jobNumber.strip(),
        panel_name=payload.panelName.strip(),
        project_name=payload.panelName.strip(),
        client_name=payload.clientName.strip(),
        delivery_date=payload.targetDate.strip(),
        current_workflow_status=payload.status or "Planned",
        createdBy=user.name or user.username,
    )
    db.add(j)
    await db.commit()
    return {"ok": True, "id": j.id}


# ---------------------------------------------------------------------------
# 8. Warehouse & Job Site Locations (Admin Only)
# ---------------------------------------------------------------------------

@router.post("/locations/warehouse")
async def save_warehouse_location(
    payload: WarehouseLocationIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin"})
    loc = (
        await db.execute(
            select(WarehouseLocation).where(WarehouseLocation.warehouse_key == payload.warehouseKey)
        )
    ).scalars().first()
    actor = user.name or user.username
    if payload.clear:
        if loc:
            loc.latitude = None
            loc.longitude = None
            loc.place_id = None
            loc.address_note = ""
            loc.updated_by = actor
        await db.commit()
        return {"ok": True, "cleared": True}

    if payload.latitude is None or payload.longitude is None:
        raise HTTPException(status_code=400, detail="Latitude and longitude are required.")

    if not loc:
        loc = WarehouseLocation(warehouse_key=payload.warehouseKey)
        db.add(loc)
    loc.label = payload.label.strip() or ("Warehouse 1" if payload.warehouseKey == "W1" else "Warehouse 2")
    loc.address_note = payload.addressNote.strip()
    loc.latitude = float(payload.latitude)
    loc.longitude = float(payload.longitude)
    loc.place_id = (payload.placeId or "").strip() or None
    loc.updated_by = actor

    # Keep matching warehouses row in sync so seeded city/coords (e.g. Vadodara) do not drift
    w1, w2 = await _get_wh_pair(db)
    target_wh = w1 if payload.warehouseKey == "W1" else w2
    if target_wh:
        target_wh.latitude = float(payload.latitude)
        target_wh.longitude = float(payload.longitude)
        if loc.address_note:
            target_wh.address = loc.address_note
            if "ahmedabad" in loc.address_note.lower():
                target_wh.city = "Ahmedabad"
            elif "vadodara" in loc.address_note.lower():
                target_wh.city = "Vadodara"

    await db.commit()
    return {"ok": True, "warehouseKey": loc.warehouse_key}


@router.post("/locations/job")
async def save_job_location(
    payload: JobLocationIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin"})
    j = (await db.execute(select(Job).where(Job.id == payload.jobId))).scalars().first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found.")
    if payload.clear:
        j.site_label = None
        j.site_latitude = None
        j.site_longitude = None
        j.site_place_id = None
        await db.commit()
        return {"ok": True, "cleared": True}

    if payload.latitude is None or payload.longitude is None:
        raise HTTPException(status_code=400, detail="Latitude and longitude are required.")

    j.site_label = payload.siteLabel.strip() or j.client_name or j.job_no
    j.site_latitude = float(payload.latitude)
    j.site_longitude = float(payload.longitude)
    j.site_place_id = (payload.sitePlaceId or "").strip() or None
    await db.commit()
    return {"ok": True, "jobId": j.id}


@router.post("/warehouses")
async def create_warehouse(
    payload: WarehouseCreateIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin"})
    name = payload.name.strip()
    code = payload.code.strip().upper() if payload.code.strip() else f"WH-AUX-{uuid.uuid4().hex[:4].upper()}"
    dup = (await db.execute(select(Warehouse).where(func.upper(Warehouse.code) == code))).scalars().first()
    if dup:
        raise HTTPException(status_code=409, detail=f"Warehouse code '{code}' already exists.")
    addr = payload.address.strip()
    city = payload.city.strip()
    if not city and "ahmedabad" in addr.lower():
        city = "Ahmedabad"
    wh = Warehouse(
        code=code,
        name=name,
        type=payload.type.strip() or "Auxiliary",
        address=addr,
        city=city,
        latitude=float(payload.latitude),
        longitude=float(payload.longitude),
        warehouse_role="AUXILIARY",
        is_default_main=False,
        is_default_production=False,
        is_active=True,
    )
    db.add(wh)
    await db.commit()
    await db.refresh(wh)
    return {"ok": True, "id": wh.id, "code": wh.code, "name": wh.name}


# ---------------------------------------------------------------------------
# 9. Read-Only Formula & Audit Transparency + Material Breakdown
# ---------------------------------------------------------------------------

def _tx_row(tx: MaterialTransaction, wh_map: dict[int, str], mat_name: str = "") -> dict[str, Any]:
    return {
        "id": tx.id,
        "date": tx.created_at.date().isoformat() if tx.created_at else "",
        "referenceNo": tx.reference_no or "",
        "type": tx.transaction_type or "",
        "materialName": mat_name,
        "fromWarehouse": wh_map.get(tx.from_warehouse_id, "External Supplier"),
        "toWarehouse": wh_map.get(tx.to_warehouse_id, "Production"),
        "quantity": _f(tx.quantity),
        "jobNumber": tx.job_number or "—",
        "performedBy": tx.performed_by_name or "—",
        "notes": tx.notes or "",
    }


@router.get("/audit/warehouse-1")
async def audit_warehouse_1(
    materialId: Optional[int] = None,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    w1, w2 = await _get_wh_pair(db)
    wh_map = {w1.id: w1.name, w2.id: w2.name}
    q_mats = select(Material).where(Material.is_active.is_(True)).order_by(Material.name.asc())
    if materialId is not None:
        q_mats = q_mats.where(Material.id == materialId)
    mats = (await db.execute(q_mats)).scalars().all()

    i1_map = {i.material_id: i for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == w1.id))).scalars().all()}
    txs = (await db.execute(select(MaterialTransaction).order_by(desc(MaterialTransaction.created_at)))).scalars().all()
    transfers = (await db.execute(select(WarehouseTransfer).where(and_(WarehouseTransfer.from_warehouse_id == w1.id, WarehouseTransfer.direction == "MAIN_TO_PROD")))).scalars().all()
    returns = (await db.execute(select(MaterialReturn).where(MaterialReturn.to_warehouse_id == w1.id))).scalars().all()

    imp_w1: dict[int, Decimal] = {}
    tx_by_mat: dict[int, list[MaterialTransaction]] = {}
    for tx in txs:
        tx_by_mat.setdefault(tx.material_id, []).append(tx)
        if tx.to_warehouse_id == w1.id and str(tx.reference_no or "").startswith("IMP"):
            imp_w1[tx.material_id] = round_qty(imp_w1.get(tx.material_id, ZERO) + round_qty(tx.quantity))

    gross_by_mat: dict[int, Decimal] = {}
    in_transit_by_mat: dict[int, Decimal] = {}
    for tr in transfers:
        disp = round_qty(tr.dispatched_qty or tr.requested_qty or 0)
        rcv = round_qty(tr.received_qty or 0)
        if rcv > ZERO:
            gross_by_mat[tr.material_id] = round_qty(gross_by_mat.get(tr.material_id, ZERO) + rcv)
        if tr.status in ("REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"):
            rem = max(ZERO, round_qty(disp - rcv))
            in_transit_by_mat[tr.material_id] = round_qty(in_transit_by_mat.get(tr.material_id, ZERO) + rem)

    ret_by_mat: dict[int, Decimal] = {}
    for r in returns:
        if r.status == "RECEIVED":
            ret_by_mat[r.material_id] = round_qty(ret_by_mat.get(r.material_id, ZERO) + round_qty(r.return_qty))

    items = []
    balanced_count = 0
    diff_count = 0
    for m in mats:
        stored_total = round_qty(i1_map[m.id].quantity) if m.id in i1_map else ZERO
        imports = round_qty(imp_w1.get(m.id, ZERO))
        gross = round_qty(gross_by_mat.get(m.id, ZERO))
        ret_in = round_qty(ret_by_mat.get(m.id, ZERO))
        in_tr = round_qty(in_transit_by_mat.get(m.id, ZERO))
        net_tr = calc_net_transferred(gross, ret_in)
        expected_total = round_qty(imports + ret_in - gross)
        stored_avail = calc_w1_available(stored_total, in_tr)
        expected_avail = calc_w1_available(expected_total, in_tr)
        diff, status = is_balanced(stored_total, expected_total)
        if status == "Balanced":
            balanced_count += 1
        else:
            diff_count += 1
        items.append({
            "materialId": m.id,
            "materialName": m.name,
            "unit": m.unit or "PCS",
            "importsQty": _f(imports),
            "grossTransferredQty": _f(gross),
            "returnedToW1Qty": _f(ret_in),
            "netTransferredQty": _f(net_tr),
            "inTransitQty": _f(in_tr),
            "storedQty": _f(stored_total),
            "expectedQty": _f(expected_total),
            "storedAvailableQty": _f(stored_avail),
            "expectedAvailableQty": _f(expected_avail),
            "differenceQty": _f(diff),
            "status": status,
            "transactions": [_tx_row(tx, wh_map, m.name) for tx in tx_by_mat.get(m.id, [])[:30]],
        })

    return {
        "warehouse": "Warehouse 1",
        "warehouseName": w1.name,
        "readOnly": True,
        "formulas": [
            {"label": "W1 Expected Physical Total", "expression": "Imports to W1 + Confirmed Returns to W1 - Gross Transferred (Received at W2)"},
            {"label": "W1 Available", "expression": "max(0, W1 Total - In Transit)"},
            {"label": "Net Transferred", "expression": "max(0, Gross Transferred - Returned to W1)"},
            {"label": "Audit Difference", "expression": "Stored Qty - Expected Qty (Tolerance: ±0.001)"},
        ],
        "summary": {"totalItems": len(items), "balancedCount": balanced_count, "differenceCount": diff_count},
        "items": items,
    }


@router.get("/audit/warehouse-2")
async def audit_warehouse_2(
    materialId: Optional[int] = None,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    w1, w2 = await _get_wh_pair(db)
    wh_map = {w1.id: w1.name, w2.id: w2.name}
    q_mats = select(Material).where(Material.is_active.is_(True)).order_by(Material.name.asc())
    if materialId is not None:
        q_mats = q_mats.where(Material.id == materialId)
    mats = (await db.execute(q_mats)).scalars().all()

    i2_map = {i.material_id: i for i in (await db.execute(select(WarehouseInventory).where(WarehouseInventory.warehouse_id == w2.id))).scalars().all()}
    txs = (await db.execute(select(MaterialTransaction).order_by(desc(MaterialTransaction.created_at)))).scalars().all()
    transfers = (await db.execute(select(WarehouseTransfer).where(and_(WarehouseTransfer.to_warehouse_id == w2.id, WarehouseTransfer.direction == "MAIN_TO_PROD")))).scalars().all()
    allocs = (await db.execute(select(MaterialAllocation).where(MaterialAllocation.warehouse_id == w2.id))).scalars().all()
    uses = (await db.execute(select(ProductionConsumption).where(ProductionConsumption.warehouse_id == w2.id))).scalars().all()
    returns = (await db.execute(select(MaterialReturn).where(MaterialReturn.from_warehouse_id == w2.id))).scalars().all()

    imp_w2: dict[int, Decimal] = {}
    tx_by_mat: dict[int, list[MaterialTransaction]] = {}
    for tx in txs:
        tx_by_mat.setdefault(tx.material_id, []).append(tx)
        if tx.to_warehouse_id == w2.id and str(tx.reference_no or "").startswith("IMP"):
            imp_w2[tx.material_id] = round_qty(imp_w2.get(tx.material_id, ZERO) + round_qty(tx.quantity))

    tr_in_by_mat: dict[int, Decimal] = {}
    for tr in transfers:
        rcv = round_qty(tr.received_qty or 0)
        if rcv > ZERO:
            tr_in_by_mat[tr.material_id] = round_qty(tr_in_by_mat.get(tr.material_id, ZERO) + rcv)

    alloc_by_mat: dict[int, Decimal] = {}
    for a in allocs:
        alloc_by_mat[a.material_id] = round_qty(alloc_by_mat.get(a.material_id, ZERO) + round_qty(a.allocated_qty))

    used_by_mat: dict[int, Decimal] = {}
    for u in uses:
        used_by_mat[u.material_id] = round_qty(used_by_mat.get(u.material_id, ZERO) + round_qty(u.consumed_qty))

    ret_done_by_mat: dict[int, Decimal] = {}
    ret_pend_by_mat: dict[int, Decimal] = {}
    for r in returns:
        q = round_qty(r.return_qty)
        if r.status == "RECEIVED":
            ret_done_by_mat[r.material_id] = round_qty(ret_done_by_mat.get(r.material_id, ZERO) + q)
        elif r.status in ("REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"):
            ret_pend_by_mat[r.material_id] = round_qty(ret_pend_by_mat.get(r.material_id, ZERO) + q)

    items = []
    balanced_count = 0
    diff_count = 0
    for m in mats:
        stored_rcv = round_qty(i2_map[m.id].quantity) if m.id in i2_map else ZERO
        stored_res = round_qty(i2_map[m.id].reserved_quantity) if m.id in i2_map else ZERO
        imports = round_qty(imp_w2.get(m.id, ZERO))
        tr_in = round_qty(tr_in_by_mat.get(m.id, ZERO))
        ret_done = round_qty(ret_done_by_mat.get(m.id, ZERO))
        ret_pend = round_qty(ret_pend_by_mat.get(m.id, ZERO))
        alloc_tot = round_qty(alloc_by_mat.get(m.id, ZERO))
        used_tot = round_qty(used_by_mat.get(m.id, ZERO))

        expected_rcv = round_qty(imports + tr_in - ret_done)
        expected_res = max(ZERO, round_qty(alloc_tot - ret_done))
        diff_rcv, st_rcv = is_balanced(stored_rcv, expected_rcv)
        diff_res, st_res = is_balanced(stored_res, expected_res)
        status = "Balanced" if (st_rcv == "Balanced" and st_res == "Balanced") else "Check Difference"
        if status == "Balanced":
            balanced_count += 1
        else:
            diff_count += 1

        items.append({
            "materialId": m.id,
            "materialName": m.name,
            "unit": m.unit or "PCS",
            "importsQty": _f(imports),
            "transferReceivedQty": _f(tr_in),
            "returnedOutQty": _f(ret_done),
            "pendingReturnQty": _f(ret_pend),
            "reservedQty": _f(stored_res),
            "expectedReservedQty": _f(expected_res),
            "reservedDifferenceQty": _f(diff_res),
            "usedQty": _f(used_tot),
            "unusedQty": _f(calc_w2_unused(stored_res, used_tot)),
            "availableQty": _f(calc_w2_available(stored_rcv, stored_res)),
            "storedQty": _f(stored_rcv),
            "expectedQty": _f(expected_rcv),
            "differenceQty": _f(diff_rcv),
            "status": status,
            "transactions": [_tx_row(tx, wh_map, m.name) for tx in tx_by_mat.get(m.id, [])[:30]],
        })

    return {
        "warehouse": "Warehouse 2",
        "warehouseName": w2.name,
        "readOnly": True,
        "formulas": [
            {"label": "W2 Expected Received", "expression": "Direct W2 Imports + W1→W2 Received Transfers - Confirmed Returns to W1"},
            {"label": "W2 Available", "expression": "max(0, W2 Received - W2 Reserved)"},
            {"label": "W2 Unused", "expression": "max(0, W2 Reserved - W2 Used)"},
            {"label": "Job Unused / Returnable", "expression": "Unused = max(0, Reserved - Used - Returned); Returnable = max(0, Job Unused - Pending Return)"},
        ],
        "summary": {"totalItems": len(items), "balancedCount": balanced_count, "differenceCount": diff_count},
        "items": items,
    }


@router.get("/materials/{material_id}/breakdown")
async def get_material_breakdown(
    material_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    mat = (await db.execute(select(Material).where(Material.id == material_id))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    w1, w2 = await _get_wh_pair(db)
    wh_map = {w1.id: w1.name, w2.id: w2.name}

    inv1 = (await db.execute(select(WarehouseInventory).where(and_(WarehouseInventory.warehouse_id == w1.id, WarehouseInventory.material_id == material_id)))).scalars().first()
    inv2 = (await db.execute(select(WarehouseInventory).where(and_(WarehouseInventory.warehouse_id == w2.id, WarehouseInventory.material_id == material_id)))).scalars().first()
    transfers = (await db.execute(select(WarehouseTransfer).where(WarehouseTransfer.material_id == material_id).order_by(desc(WarehouseTransfer.created_at)))).scalars().all()
    allocs = (await db.execute(select(MaterialAllocation).where(and_(MaterialAllocation.warehouse_id == w2.id, MaterialAllocation.material_id == material_id)).order_by(desc(MaterialAllocation.created_at)))).scalars().all()
    uses = (await db.execute(select(ProductionConsumption).where(ProductionConsumption.material_id == material_id))).scalars().all()
    returns = (await db.execute(select(MaterialReturn).where(MaterialReturn.material_id == material_id).order_by(desc(MaterialReturn.created_at)))).scalars().all()
    txs = (await db.execute(select(MaterialTransaction).where(MaterialTransaction.material_id == material_id).order_by(desc(MaterialTransaction.created_at)).limit(100))).scalars().all()

    q1 = round_qty(inv1.quantity) if inv1 else ZERO
    q2 = round_qty(inv2.quantity) if inv2 else ZERO
    r2 = round_qty(inv2.reserved_quantity) if inv2 else ZERO

    in_transit = ZERO
    gross_tr = ZERO
    for tr in transfers:
        if tr.from_warehouse_id == w1.id and tr.direction == "MAIN_TO_PROD":
            disp = round_qty(tr.dispatched_qty or tr.requested_qty or 0)
            rcv = round_qty(tr.received_qty or 0)
            if rcv > ZERO:
                gross_tr = round_qty(gross_tr + rcv)
            if tr.status in ("REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"):
                in_transit = round_qty(in_transit + max(ZERO, round_qty(disp - rcv)))

    used_tot = ZERO
    used_by_job: dict[str, Decimal] = {}
    for u in uses:
        uq = round_qty(u.consumed_qty)
        used_tot = round_qty(used_tot + uq)
        used_by_job[str(u.job_number or "")] = round_qty(used_by_job.get(str(u.job_number or ""), ZERO) + uq)

    ret_done_tot = ZERO
    ret_pend_tot = ZERO
    ret_done_by_job: dict[str, Decimal] = {}
    ret_pend_by_job: dict[str, Decimal] = {}
    for r in returns:
        rq = round_qty(r.return_qty)
        jn = str(r.job_number or "")
        if r.status == "RECEIVED":
            ret_done_tot = round_qty(ret_done_tot + rq)
            ret_done_by_job[jn] = round_qty(ret_done_by_job.get(jn, ZERO) + rq)
        elif r.status in ("REQUESTED", "VERIFIED_WH2", "RETURN_PENDING"):
            ret_pend_tot = round_qty(ret_pend_tot + rq)
            ret_pend_by_job[jn] = round_qty(ret_pend_by_job.get(jn, ZERO) + rq)

    w1_avail = calc_w1_available(q1, in_transit)
    net_tr = calc_net_transferred(gross_tr, ret_done_tot)
    w2_avail = calc_w2_available(q2, r2)
    w2_unused = calc_w2_unused(r2, used_tot)

    job_rows = []
    for a in allocs:
        jn = str(a.job_number or "")
        res_q = round_qty(a.allocated_qty)
        u_q = used_by_job.get(jn, ZERO)
        rd_q = ret_done_by_job.get(jn, ZERO)
        rp_q = ret_pend_by_job.get(jn, ZERO)
        un_q = calc_job_unused(res_q, u_q, rd_q)
        rb_q = calc_job_returnable(un_q, rp_q)
        job_rows.append({
            "allocationId": a.id,
            "jobNumber": jn,
            "panelName": a.panel_type or "—",
            "reservedQty": _f(res_q),
            "usedQty": _f(u_q),
            "returnedQty": _f(rd_q),
            "pendingReturnQty": _f(rp_q),
            "unusedQty": _f(un_q),
            "returnableQty": _f(rb_q),
        })

    return {
        "material": {
            "id": mat.id,
            "sku": mat.sku,
            "name": mat.name,
            "unit": mat.unit or "PCS",
            "description": mat.description or mat.specification or "",
            "minimumStock": _f(mat.minimum_stock),
        },
        "warehouse1": {
            "name": w1.name,
            "physicalTotal": _f(q1),
            "inTransit": _f(in_transit),
            "available": _f(w1_avail),
            "grossTransferred": _f(gross_tr),
            "returnedToW1": _f(ret_done_tot),
            "netTransferred": _f(net_tr),
        },
        "warehouse2": {
            "name": w2.name,
            "received": _f(q2),
            "reserved": _f(r2),
            "available": _f(w2_avail),
            "used": _f(used_tot),
            "unused": _f(w2_unused),
            "pendingReturn": _f(ret_pend_tot),
        },
        "jobs": job_rows,
        "transactions": [_tx_row(tx, wh_map, mat.name) for tx in txs],
    }


# ---------------------------------------------------------------------------
# 10. Warehouse 1 Internal Work & Dispatch Log (Reversible)
# ---------------------------------------------------------------------------

async def _w1_available_locked(db: AsyncSession, w1_id: int, mat_id: int) -> Decimal:
    inv1 = await _lock_inv(db, w1_id, mat_id, create=False)
    q1 = round_qty(inv1.quantity) if inv1 else ZERO
    w1_logs_sum = round_qty(
        (await db.execute(
            select(func.coalesce(func.sum(Warehouse1InternalLog.quantity), 0)).where(
                and_(
                    Warehouse1InternalLog.warehouse_id == w1_id,
                    Warehouse1InternalLog.material_id == mat_id,
                    Warehouse1InternalLog.status == "ACTIVE",
                )
            )
        )).scalar() or 0
    )
    transferred = round_qty(
        (await db.execute(
            select(func.coalesce(func.sum(func.coalesce(WarehouseTransfer.received_qty, 0)), 0)).where(
                and_(
                    WarehouseTransfer.from_warehouse_id == w1_id,
                    WarehouseTransfer.material_id == mat_id,
                    WarehouseTransfer.direction == "MAIN_TO_PROD",
                    func.coalesce(WarehouseTransfer.received_qty, 0) > 0,
                )
            )
        )).scalar() or 0
    )
    in_transit = round_qty(
        (await db.execute(
            select(
                func.coalesce(
                    func.sum(
                        func.greatest(
                            func.coalesce(WarehouseTransfer.dispatched_qty, WarehouseTransfer.requested_qty, 0)
                            - func.coalesce(WarehouseTransfer.received_qty, 0),
                            0,
                        )
                    ),
                    0,
                )
            ).where(
                and_(
                    WarehouseTransfer.from_warehouse_id == w1_id,
                    WarehouseTransfer.material_id == mat_id,
                    WarehouseTransfer.direction == "MAIN_TO_PROD",
                    WarehouseTransfer.status.in_(["REQUESTED", "IN_TRANSIT", "PARTIALLY_RECEIVED"]),
                )
            )
        )).scalar() or 0
    )
    return max(ZERO, round_qty(q1 - w1_logs_sum - transferred - in_transit))


@router.post("/w1-logs")
async def create_w1_log(
    payload: W1LogCreateIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    w1, _ = await _get_wh_pair(db)
    mat = (await db.execute(select(Material).where(Material.id == payload.materialId))).scalars().first()
    if not mat:
        raise HTTPException(status_code=404, detail="Material not found.")
    avail = await _w1_available_locked(db, w1.id, mat.id)
    qty = round_qty(payload.quantity)
    if qty > avail:
        raise HTTPException(status_code=400, detail=f"Insufficient W1 available stock for {mat.name}. Available: {_f(avail)}.")

    job_no = payload.jobNumber.strip()
    panel_nm = payload.panelName.strip()
    if payload.jobId:
        j = (await db.execute(select(Job).where(Job.id == payload.jobId))).scalars().first()
        if j:
            job_no = job_no or j.job_no
            panel_nm = panel_nm or (j.panel_name or j.project_name or "")

    actor = user.name or user.username
    prefix = "W1D" if payload.entryType == "DISPATCH" else "W1U"
    ref = f"{prefix}-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    log = Warehouse1InternalLog(
        log_ref=ref,
        warehouse_id=w1.id,
        material_id=mat.id,
        job_id=payload.jobId,
        job_number=job_no,
        panel_name=panel_nm,
        entry_type=payload.entryType,
        quantity=qty,
        site_recipient=payload.siteRecipient.strip(),
        invoice_ref_no=payload.invoiceRefNo.strip(),
        amount=Decimal(str(payload.amount)) if payload.amount is not None else None,
        remarks=payload.remarks.strip(),
        status="ACTIVE",
        recorded_by_user_id=user.id,
        recorded_by_name=actor,
    )
    db.add(log)
    db.add(MaterialTransaction(
        transaction_type="OUTWARD",
        material_id=mat.id,
        from_warehouse_id=w1.id,
        quantity=qty,
        job_id=payload.jobId,
        job_number=job_no,
        reference_no=ref,
        notes=f"W1 {payload.entryType.replace('_', ' ').title()}: {payload.remarks}".strip(),
        performed_by_user_id=user.id,
        performed_by_name=actor,
    ))
    await db.commit()
    return {"ok": True, "id": log.id, "logRef": ref}


@router.post("/w1-logs/{log_id}/dispatch")
async def dispatch_w1_log(
    log_id: int,
    payload: W1LogDispatchIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    log = (await db.execute(select(Warehouse1InternalLog).where(Warehouse1InternalLog.id == log_id).with_for_update())).scalars().first()
    if not log:
        raise HTTPException(status_code=404, detail="Log entry not found.")
    if log.status != "ACTIVE":
        raise HTTPException(status_code=400, detail="Cannot dispatch a reversed log entry.")
    if log.entry_type == "DISPATCH":
        raise HTTPException(status_code=400, detail="Entry is already marked as Dispatch.")
    log.entry_type = "DISPATCH"
    log.site_recipient = payload.siteRecipient.strip()
    log.invoice_ref_no = payload.invoiceRefNo.strip()
    if payload.amount is not None:
        log.amount = Decimal(str(payload.amount))
    if payload.remarks.strip():
        log.remarks = payload.remarks.strip()
    actor = user.name or user.username
    db.add(MaterialTransaction(
        transaction_type="OUTWARD",
        material_id=log.material_id,
        from_warehouse_id=log.warehouse_id,
        quantity=round_qty(log.quantity),
        job_id=log.job_id,
        job_number=log.job_number,
        reference_no=f"DSP-{log.log_ref}",
        notes=f"Converted Internal Use to External Dispatch. Site: {log.site_recipient}. Ref: {log.invoice_ref_no}".strip(),
        performed_by_user_id=user.id,
        performed_by_name=actor,
    ))
    await db.commit()
    return {"ok": True, "id": log.id, "entryType": "DISPATCH"}


@router.post("/w1-logs/{log_id}/reverse")
async def reverse_w1_log(
    log_id: int,
    payload: W1LogReverseIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    log = (await db.execute(select(Warehouse1InternalLog).where(Warehouse1InternalLog.id == log_id).with_for_update())).scalars().first()
    if not log:
        raise HTTPException(status_code=404, detail="Log entry not found.")
    if log.status == "REVERSED":
        return {"ok": True, "id": log.id, "status": "REVERSED"}
    now = datetime.now(timezone.utc)
    actor = user.name or user.username
    log.status = "REVERSED"
    log.reversed_by_name = actor
    log.reversed_at = now
    db.add(MaterialTransaction(
        transaction_type="ADJUSTMENT",
        material_id=log.material_id,
        to_warehouse_id=log.warehouse_id,
        quantity=round_qty(log.quantity),
        job_id=log.job_id,
        job_number=log.job_number,
        reference_no=f"REV-{log.log_ref}",
        notes=f"Reversed W1 {log.entry_type} ({_f(log.quantity)} restored). {payload.reason}".strip(),
        performed_by_user_id=user.id,
        performed_by_name=actor,
    ))
    await db.commit()
    return {"ok": True, "id": log.id, "status": "REVERSED"}


@router.post("/w1-reserved")
async def update_w1_reserved(
    payload: W1ReservedUpdateIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    w1, _ = await _get_wh_pair(db)
    inv1 = await _lock_inv(db, w1.id, payload.materialId, create=True)
    new_res = round_qty(payload.reservedQty)
    inv1.reserved_quantity = new_res
    inv1.last_movement_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True, "materialId": payload.materialId, "w1ReservedQty": _f(new_res)}


class W1ReserveItemIn(BaseModel):
    materialId: int
    reservedQty: float = Field(..., gt=0)


class W1ReserveBulkIn(BaseModel):
    items: List[W1ReserveItemIn] = Field(default_factory=list)
    jobName: str = Field(..., min_length=1, max_length=200)
    projectName: str = ""
    reservationDate: str = ""
    remarks: str = ""


class W1UsageItemIn(BaseModel):
    materialId: int
    usedQty: float = Field(..., gt=0)


class W1UsageBulkIn(BaseModel):
    items: List[W1UsageItemIn] = Field(default_factory=list)
    jobName: str = ""
    projectName: str = ""
    usageDate: str = ""
    remarks: str = ""


@router.post("/w1/reserve")
async def reserve_w1_bulk(
    payload: W1ReserveBulkIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    if not payload.items:
        raise HTTPException(status_code=400, detail="Select at least one material to reserve.")
    job_name = payload.jobName.strip()
    if not job_name:
        raise HTTPException(status_code=400, detail="Job Name is required.")
    w1, _ = await _get_wh_pair(db)
    actor = user.name or user.username
    now = datetime.now(timezone.utc)
    for item in payload.items:
        mat = (await db.execute(select(Material).where(Material.id == item.materialId))).scalars().first()
        if not mat:
            raise HTTPException(status_code=404, detail="Material not found.")
        inv1 = await _lock_inv(db, w1.id, mat.id, create=True)
        avail = await _w1_available_locked(db, w1.id, mat.id)
        cur_res = round_qty(inv1.reserved_quantity)
        free_qty = max(ZERO, round_qty(avail - cur_res))
        qty = round_qty(item.reservedQty)
        if qty > free_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient unreserved W1 stock for {mat.name}. Available to reserve: {_f(free_qty)}.",
            )
        inv1.reserved_quantity = round_qty(cur_res + qty)
        inv1.last_movement_at = now
        db.add(MaterialTransaction(
            transaction_type="ADJUSTMENT",
            material_id=mat.id,
            from_warehouse_id=w1.id,
            to_warehouse_id=w1.id,
            quantity=qty,
            job_number=job_name,
            project_name=payload.projectName.strip(),
            reference_no=f"W1RSV-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:4].upper()}",
            notes=f"Direct W1 Reserve for {job_name}. {payload.remarks}".strip(),
            performed_by_user_id=user.id,
            performed_by_name=actor,
        ))
    await db.commit()
    return {"ok": True, "count": len(payload.items)}


@router.post("/w1/usage")
async def record_w1_usage_bulk(
    payload: W1UsageBulkIn,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    _require_role(user, {"Warehouse Admin", "Warehouse 1 User"})
    if not payload.items:
        raise HTTPException(status_code=400, detail="Select at least one material to record usage.")
    w1, _ = await _get_wh_pair(db)
    actor = user.name or user.username
    now = datetime.now(timezone.utc)
    for item in payload.items:
        mat = (await db.execute(select(Material).where(Material.id == item.materialId))).scalars().first()
        if not mat:
            raise HTTPException(status_code=404, detail="Material not found.")
        avail = await _w1_available_locked(db, w1.id, mat.id)
        qty = round_qty(item.usedQty)
        if qty > avail:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient W1 stock for {mat.name}. Available: {_f(avail)}.",
            )
        ref = f"W1U-{now.strftime('%y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
        db.add(Warehouse1InternalLog(
            log_ref=ref,
            warehouse_id=w1.id,
            material_id=mat.id,
            job_number=payload.jobName.strip(),
            panel_name=payload.projectName.strip(),
            entry_type="INTERNAL_USE",
            quantity=qty,
            remarks=payload.remarks.strip(),
            status="ACTIVE",
            recorded_by_user_id=user.id,
            recorded_by_name=actor,
        ))
        db.add(MaterialTransaction(
            transaction_type="OUTWARD",
            material_id=mat.id,
            from_warehouse_id=w1.id,
            quantity=qty,
            job_number=payload.jobName.strip(),
            project_name=payload.projectName.strip(),
            reference_no=ref,
            notes=f"Direct W1 Usage. {payload.remarks}".strip(),
            performed_by_user_id=user.id,
            performed_by_name=actor,
        ))
    await db.commit()
    return {"ok": True, "count": len(payload.items)}
