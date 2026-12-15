from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select, func, desc
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.session import get_db
from app.api.deps import get_current_user, require_admin, is_admin_or_keval
from app.models import JobNumberAllocation, JobNumberReservation
from app.schemas import UserPayload
from app.services.job_number_service import (
    serialize_allocation,
    serialize_reservation,
    check_overlapping_allocation,
    get_user_active_allocations,
    reserve_next_job_number,
    cancel_reservation,
    find_duplicate_historical_jobs,
)

router = APIRouter(prefix="/job-numbers", tags=["Job Number Allocation"])


@router.get("/my-allocation")
async def get_my_allocation(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    allocs = await get_user_active_allocations(db, user.username, user.id)
    items = []
    for a in allocs:
        counts_res = await db.execute(
            select(JobNumberReservation.status, func.count(JobNumberReservation.id))
            .where(JobNumberReservation.allocation_id == a.id)
            .group_by(JobNumberReservation.status)
        )
        counts = dict(counts_res.all())
        items.append(
            serialize_allocation(
                a,
                used_count=int(counts.get("COMMITTED", 0)),
                reserved_count=int(counts.get("RESERVED", 0)),
            )
        )
    return {"allocations": items, "hasAllocation": len(items) > 0}


@router.post("/reserve")
async def reserve_job_number(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    try:
        body = await request.json()
    except Exception:
        body = {}
    allocation_id = body.get("allocationId")
    project_name = str(body.get("projectName") or "").strip()
    reservation = await reserve_next_job_number(
        db=db,
        username=user.username,
        user_id=user.id,
        allocation_id=int(allocation_id) if allocation_id is not None else None,
        project_name=project_name,
    )
    return {"ok": True, "reservation": reservation}


@router.post("/reservations/{reservation_id}/release")
async def release_reservation(
    reservation_id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    reservation = await cancel_reservation(
        db=db,
        reservation_id=reservation_id,
        username=user.username,
        is_admin=is_admin_or_keval(user),
    )
    return {"ok": True, "reservation": reservation}


@router.get("/allocations")
async def list_allocations(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    res = await db.execute(
        select(JobNumberAllocation).order_by(
            JobNumberAllocation.prefix.asc(),
            JobNumberAllocation.series_code.asc(),
            JobNumberAllocation.start_serial.asc(),
        )
    )
    allocs = list(res.scalars().all())
    items = []
    for a in allocs:
        counts_res = await db.execute(
            select(JobNumberReservation.status, func.count(JobNumberReservation.id))
            .where(JobNumberReservation.allocation_id == a.id)
            .group_by(JobNumberReservation.status)
        )
        counts = dict(counts_res.all())
        items.append(
            serialize_allocation(
                a,
                used_count=int(counts.get("COMMITTED", 0)),
                reserved_count=int(counts.get("RESERVED", 0)),
            )
        )
    return {"allocations": items}


@router.post("/allocations")
async def create_allocation(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    body = await request.json()
    username = str(body.get("username") or "").strip()
    user_id = body.get("userId")
    prefix = str(body.get("prefix") or "").strip().upper()
    series_code = str(body.get("seriesCode") or "").strip().upper()
    is_active = bool(body.get("isActive", True))
    padding = int(body.get("serialPadding") or 2)

    try:
        start_serial = int(body.get("startSerial"))
        end_serial = int(body.get("endSerial"))
    except Exception:
        raise HTTPException(status_code=400, detail="Starting and Ending serial numbers must be integers.")

    if not username:
        raise HTTPException(status_code=400, detail="Username is required.")
    if not prefix or not series_code:
        raise HTTPException(status_code=400, detail="Prefix and Project/Series Code are required.")
    if start_serial < 1 or end_serial < start_serial:
        raise HTTPException(status_code=400, detail="Invalid serial range: End serial must be >= Start serial (>= 1).")

    if is_active:
        overlap = await check_overlapping_allocation(db, prefix, series_code, start_serial, end_serial)
        if overlap:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Range {start_serial}–{end_serial} overlaps with existing active range "
                    f"for user '{overlap.username}' ({overlap.start_serial}–{overlap.end_serial}) "
                    f"on {overlap.prefix}/{overlap.series_code}."
                )
            )

    alloc = JobNumberAllocation(
        user_id=int(user_id) if user_id not in (None, "") else None,
        username=username,
        prefix=prefix,
        series_code=series_code,
        start_serial=start_serial,
        end_serial=end_serial,
        next_serial=start_serial,
        serial_padding=max(1, min(6, padding)),
        is_active=is_active,
        created_by=user.username,
        updated_by=user.username,
    )
    db.add(alloc)
    await db.commit()
    await db.refresh(alloc)
    return {"ok": True, "allocation": serialize_allocation(alloc)}


@router.put("/allocations/{allocation_id}")
async def update_allocation(
    allocation_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    alloc = (await db.execute(
        select(JobNumberAllocation).where(JobNumberAllocation.id == allocation_id)
    )).scalars().first()
    if not alloc:
        raise HTTPException(status_code=404, detail="Allocation rule not found.")

    body = await request.json()
    username = str(body.get("username", alloc.username) or "").strip()
    prefix = str(body.get("prefix", alloc.prefix) or "").strip().upper()
    series_code = str(body.get("seriesCode", alloc.series_code) or "").strip().upper()
    is_active = bool(body.get("isActive", alloc.is_active))
    padding = int(body.get("serialPadding", alloc.serial_padding) or 2)

    try:
        start_serial = int(body.get("startSerial", alloc.start_serial))
        end_serial = int(body.get("endSerial", alloc.end_serial))
    except Exception:
        raise HTTPException(status_code=400, detail="Starting and Ending serial numbers must be integers.")

    if start_serial < 1 or end_serial < start_serial:
        raise HTTPException(status_code=400, detail="Invalid serial range: End serial must be >= Start serial (>= 1).")

    # Prevent shrinking below already-committed serial
    max_used = (await db.execute(
        select(func.max(JobNumberReservation.serial_number)).where(
            JobNumberReservation.allocation_id == alloc.id,
            JobNumberReservation.status == "COMMITTED",
        )
    )).scalar_one_or_none()
    if max_used is not None and end_serial < max_used:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot set end serial below already-committed serial {max_used}."
        )

    if is_active:
        overlap = await check_overlapping_allocation(
            db, prefix, series_code, start_serial, end_serial, exclude_id=alloc.id
        )
        if overlap:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Range {start_serial}–{end_serial} overlaps with existing active range "
                    f"for user '{overlap.username}' ({overlap.start_serial}–{overlap.end_serial}) "
                    f"on {overlap.prefix}/{overlap.series_code}."
                )
            )

    alloc.username = username
    if "userId" in body:
        alloc.user_id = int(body["userId"]) if body["userId"] not in (None, "") else None
    alloc.prefix = prefix
    alloc.series_code = series_code
    alloc.start_serial = start_serial
    alloc.end_serial = end_serial
    if alloc.next_serial < start_serial:
        alloc.next_serial = start_serial
    alloc.serial_padding = max(1, min(6, padding))
    alloc.is_active = is_active
    alloc.updated_by = user.username

    await db.commit()
    await db.refresh(alloc)
    return {"ok": True, "allocation": serialize_allocation(alloc)}


@router.get("/audit/duplicates")
async def audit_duplicate_job_numbers(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    dups = await find_duplicate_historical_jobs(db)
    return {"duplicates": dups, "duplicateGroupCount": len(dups)}


@router.get("/reservations")
async def list_reservations(
    status: Optional[str] = Query(default=None),
    username: Optional[str] = Query(default=None),
    limit: int = Query(default=200, le=500),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin),
):
    stmt = select(JobNumberReservation).order_by(desc(JobNumberReservation.reserved_at), desc(JobNumberReservation.id))
    if status:
        stmt = stmt.where(JobNumberReservation.status == status.upper().strip())
    if username:
        stmt = stmt.where(func.lower(JobNumberReservation.reserved_by_username) == username.lower().strip())
    stmt = stmt.limit(limit)
    res = await db.execute(stmt)
    items = [serialize_reservation(r) for r in res.scalars().all()]
    return {"reservations": items}
