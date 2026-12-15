from datetime import datetime, timezone
from typing import Optional
from fastapi import HTTPException
from sqlalchemy import select, func, and_, or_, text
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import Job, JobNumberAllocation, JobNumberReservation


def format_job_number(prefix: str, series_code: str, serial_number: int, padding: int = 2) -> str:
    p = (prefix or "").strip()
    s = (series_code or "").strip()
    num = str(serial_number).zfill(max(1, int(padding or 2)))
    return f"{p}/{s}/{num}"


def serialize_allocation(a: JobNumberAllocation, used_count: int = 0, reserved_count: int = 0) -> dict:
    total = max(0, a.end_serial - a.start_serial + 1)
    remaining = max(0, a.end_serial - max(a.next_serial, a.start_serial) + 1) if a.next_serial <= a.end_serial else 0
    return {
        "id": a.id,
        "userId": a.user_id,
        "username": a.username,
        "prefix": a.prefix,
        "seriesCode": a.series_code,
        "startSerial": a.start_serial,
        "endSerial": a.end_serial,
        "nextSerial": a.next_serial,
        "serialPadding": a.serial_padding,
        "totalInRange": total,
        "usedCount": used_count,
        "reservedCount": reserved_count,
        "remaining": remaining,
        "nextPreview": format_job_number(a.prefix, a.series_code, a.next_serial, a.serial_padding) if remaining > 0 else None,
        "startPreview": format_job_number(a.prefix, a.series_code, a.start_serial, a.serial_padding),
        "endPreview": format_job_number(a.prefix, a.series_code, a.end_serial, a.serial_padding),
        "isActive": bool(a.is_active),
        "createdBy": a.created_by,
        "updatedBy": a.updated_by,
        "createdAt": a.created_at.isoformat() if a.created_at else None,
        "updatedAt": a.updated_at.isoformat() if a.updated_at else None,
    }


def serialize_reservation(r: JobNumberReservation) -> dict:
    return {
        "id": r.id,
        "allocationId": r.allocation_id,
        "jobNo": r.job_no,
        "prefix": r.prefix,
        "seriesCode": r.series_code,
        "serialNumber": r.serial_number,
        "reservedByUserId": r.reserved_by_user_id,
        "reservedByUsername": r.reserved_by_username,
        "projectName": r.project_name or "",
        "status": r.status,
        "jobId": r.job_id,
        "reservedAt": r.reserved_at.isoformat() if r.reserved_at else None,
        "committedAt": r.committed_at.isoformat() if r.committed_at else None,
        "cancelledAt": r.cancelled_at.isoformat() if r.cancelled_at else None,
    }


async def check_overlapping_allocation(
    db: AsyncSession,
    prefix: str,
    series_code: str,
    start_serial: int,
    end_serial: int,
    exclude_id: Optional[int] = None,
) -> Optional[JobNumberAllocation]:
    stmt = select(JobNumberAllocation).where(
        func.lower(func.trim(JobNumberAllocation.prefix)) == prefix.strip().lower(),
        func.lower(func.trim(JobNumberAllocation.series_code)) == series_code.strip().lower(),
        JobNumberAllocation.is_active.is_(True),
        JobNumberAllocation.start_serial <= end_serial,
        JobNumberAllocation.end_serial >= start_serial,
    )
    if exclude_id is not None:
        stmt = stmt.where(JobNumberAllocation.id != exclude_id)
    res = await db.execute(stmt)
    return res.scalars().first()


async def get_user_active_allocations(
    db: AsyncSession,
    username: str,
    user_id: Optional[int] = None,
) -> list[JobNumberAllocation]:
    conditions = [func.lower(func.trim(JobNumberAllocation.username)) == (username or "").strip().lower()]
    if user_id is not None:
        conditions.append(JobNumberAllocation.user_id == user_id)
    stmt = (
        select(JobNumberAllocation)
        .where(JobNumberAllocation.is_active.is_(True), or_(*conditions))
        .order_by(JobNumberAllocation.id.asc())
    )
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def reserve_next_job_number(
    db: AsyncSession,
    username: str,
    user_id: Optional[int] = None,
    allocation_id: Optional[int] = None,
    project_name: str = "",
) -> dict:
    # Lock the target allocation row atomically using FOR UPDATE
    if allocation_id is not None:
        stmt = (
            select(JobNumberAllocation)
            .where(JobNumberAllocation.id == allocation_id, JobNumberAllocation.is_active.is_(True))
            .with_for_update()
        )
    else:
        conditions = [func.lower(func.trim(JobNumberAllocation.username)) == (username or "").strip().lower()]
        if user_id is not None:
            conditions.append(JobNumberAllocation.user_id == user_id)
        stmt = (
            select(JobNumberAllocation)
            .where(JobNumberAllocation.is_active.is_(True), or_(*conditions))
            .order_by(JobNumberAllocation.id.asc())
            .with_for_update()
        )

    res = await db.execute(stmt)
    alloc = res.scalars().first()
    if not alloc:
        raise HTTPException(
            status_code=404,
            detail="No active job number serial range is assigned to your account. Contact an administrator."
        )

    # Ensure caller owns this allocation when specifying allocation_id
    owner_match = (
        (alloc.username or "").strip().lower() == (username or "").strip().lower()
        or (user_id is not None and alloc.user_id == user_id)
    )
    if not owner_match:
        raise HTTPException(status_code=403, detail="You are not authorized to allocate from this serial range.")

    serial = max(int(alloc.next_serial), int(alloc.start_serial))
    end_serial = int(alloc.end_serial)
    padding = int(alloc.serial_padding or 2)

    while serial <= end_serial:
        candidate = format_job_number(alloc.prefix, alloc.series_code, serial, padding)
        norm_candidate = candidate.strip().lower()

        # Check existing jobs table (never overwrite or reuse)
        job_exists = (await db.execute(
            select(Job.id).where(func.lower(func.trim(Job.job_no)) == norm_candidate).limit(1)
        )).scalar_one_or_none()
        if job_exists is not None:
            serial += 1
            continue

        # Check permanent reservation ledger (never reuse RESERVED/COMMITTED/CANCELLED)
        res_exists = (await db.execute(
            select(JobNumberReservation.id).where(
                or_(
                    func.lower(func.trim(JobNumberReservation.job_no)) == norm_candidate,
                    and_(
                        func.lower(func.trim(JobNumberReservation.prefix)) == alloc.prefix.strip().lower(),
                        func.lower(func.trim(JobNumberReservation.series_code)) == alloc.series_code.strip().lower(),
                        JobNumberReservation.serial_number == serial,
                    )
                )
            ).limit(1)
        )).scalar_one_or_none()
        if res_exists is not None:
            serial += 1
            continue

        # Found a truly unique available number — reserve atomically
        reservation = JobNumberReservation(
            allocation_id=alloc.id,
            job_no=candidate,
            prefix=alloc.prefix.strip(),
            series_code=alloc.series_code.strip(),
            serial_number=serial,
            reserved_by_user_id=user_id,
            reserved_by_username=(username or "").strip(),
            project_name=(project_name or "").strip(),
            status="RESERVED",
        )
        db.add(reservation)
        alloc.next_serial = serial + 1
        await db.commit()
        await db.refresh(reservation)
        return serialize_reservation(reservation)

    # Update cursor to past-end so remaining accurately reflects 0
    alloc.next_serial = end_serial + 1
    await db.commit()
    raise HTTPException(
        status_code=409,
        detail=(
            f"Serial range {format_job_number(alloc.prefix, alloc.series_code, alloc.start_serial, padding)} – "
            f"{format_job_number(alloc.prefix, alloc.series_code, end_serial, padding)} is exhausted. Contact an administrator."
        )
    )


async def commit_reservation_in_tx(
    db: AsyncSession,
    reservation_id: int,
    job_id: int,
    job_no: str,
    username: str,
) -> Optional[JobNumberReservation]:
    stmt = (
        select(JobNumberReservation)
        .where(JobNumberReservation.id == reservation_id)
        .with_for_update()
    )
    reservation = (await db.execute(stmt)).scalars().first()
    if not reservation:
        return None
    if reservation.status != "RESERVED":
        raise HTTPException(
            status_code=409,
            detail=f"Job number reservation {reservation.job_no} is already {reservation.status}."
        )
    if (reservation.reserved_by_username or "").strip().lower() != (username or "").strip().lower():
        raise HTTPException(
            status_code=403,
            detail="This job number reservation belongs to another user."
        )
    if (reservation.job_no or "").strip().lower() != (job_no or "").strip().lower():
        raise HTTPException(
            status_code=400,
            detail=f"Job number mismatch: reservation is for {reservation.job_no}."
        )
    reservation.status = "COMMITTED"
    reservation.job_id = job_id
    reservation.committed_at = datetime.now(timezone.utc)
    return reservation


async def cancel_reservation(
    db: AsyncSession,
    reservation_id: int,
    username: str,
    is_admin: bool = False,
) -> dict:
    stmt = (
        select(JobNumberReservation)
        .where(JobNumberReservation.id == reservation_id)
        .with_for_update()
    )
    reservation = (await db.execute(stmt)).scalars().first()
    if not reservation:
        raise HTTPException(status_code=404, detail="Reservation not found")

    if not is_admin and (reservation.reserved_by_username or "").strip().lower() != (username or "").strip().lower():
        raise HTTPException(status_code=403, detail="Not authorized to cancel this reservation")

    if reservation.status == "COMMITTED":
        raise HTTPException(status_code=409, detail="Cannot cancel a reservation that is already committed to a saved job.")

    # Strict no-reuse policy: mark permanently CANCELLED
    reservation.status = "CANCELLED"
    reservation.cancelled_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(reservation)
    return serialize_reservation(reservation)


async def find_duplicate_historical_jobs(db: AsyncSession) -> list[dict]:
    res = await db.execute(text("""
        SELECT LOWER(TRIM(job_no)) AS norm_job_no, COUNT(*) AS cnt,
               ARRAY_AGG(id ORDER BY id) AS ids,
               ARRAY_AGG(job_no ORDER BY id) AS raw_job_nos,
               ARRAY_AGG(project_name ORDER BY id) AS projects
        FROM jobs
        WHERE job_no IS NOT NULL AND TRIM(job_no) <> ''
        GROUP BY LOWER(TRIM(job_no))
        HAVING COUNT(*) > 1
        ORDER BY COUNT(*) DESC, norm_job_no ASC
    """))
    out = []
    for row in res.fetchall():
        out.append({
            "normalizedJobNo": row.norm_job_no,
            "count": int(row.cnt),
            "jobIds": list(row.ids or []),
            "jobNumbers": list(row.raw_job_nos or []),
            "projects": list(row.projects or []),
        })
    return out
