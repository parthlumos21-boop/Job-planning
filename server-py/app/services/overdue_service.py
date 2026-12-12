from datetime import date, datetime, timedelta, timezone
from typing import Any
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DelayReason, Job, JobDepartmentSchedule


PREDEFINED_DELAY_REASONS: list[dict[str, Any]] = [
    {"code": "TECHNICAL_ISSUE", "label": "Technical Issue", "delay_type": "INTERNAL"},
    {"code": "DRAWING_DOC_PENDING", "label": "Drawing / Document Pending", "delay_type": "INTERNAL"},
    {"code": "MATERIAL_NOT_AVAILABLE", "label": "Material Not Available", "delay_type": "EXTERNAL"},
    {"code": "DEPENDENCY_OTHER_DEPT", "label": "Dependency on Other Department", "delay_type": "INTERNAL"},
    {"code": "MANPOWER_SHORTAGE", "label": "Manpower Shortage", "delay_type": "INTERNAL"},
    {"code": "CUSTOMER_APPROVAL_PENDING", "label": "Customer Approval Pending", "delay_type": "CLIENT"},
    {"code": "DESIGN_CHANGES", "label": "Design Changes", "delay_type": "CLIENT"},
    {"code": "OTHER", "label": "Other", "delay_type": "INTERNAL"},
]


def parse_date_safe(val: Any) -> date | None:
    """Parse ISO/YYYY-MM-DD/DD-MM-YYYY date strings or date/datetime objects safely."""
    if val is None or val == "":
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    s = str(val).strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(s[:10], fmt).date()
        except ValueError:
            continue
    return None


def compute_overdue_metrics(
    end_date: date | None,
    actual_completion_date: date | None = None,
    is_completed: bool = False,
    today: date | None = None,
) -> dict[str, Any]:
    """
    Calculate overdue status, calendar overdue days, and visual color indicator.

    Rules:
    - Missing end_date -> Pending Deadline (0 days, grey)
    - Completed (actual_completion_date set or is_completed=True):
        - completed_on <= end_date -> Completed (0 days, green)
        - completed_on > end_date  -> Completed Late ((completed_on - end_date).days, red)
    - Active:
        - today < end_date  -> On Time (0 days, blue)
        - today == end_date -> Due Today (0 days, orange)
        - today > end_date  -> Overdue ((today - end_date).days, red)
    """
    ref_today = today or date.today()
    end_d = parse_date_safe(end_date)
    comp_d = parse_date_safe(actual_completion_date)

    if end_d is None:
        if is_completed or comp_d is not None:
            return {"status": "Completed", "overdue_days": 0, "color": "green", "is_overdue": False}
        return {"status": "Pending Deadline", "overdue_days": 0, "color": "grey", "is_overdue": False}

    if is_completed or comp_d is not None:
        effective_comp = comp_d or ref_today
        if effective_comp <= end_d:
            return {"status": "Completed", "overdue_days": 0, "color": "green", "is_overdue": False}
        late_days = max(0, (effective_comp - end_d).days)
        return {"status": "Completed Late", "overdue_days": late_days, "color": "red", "is_overdue": late_days > 0}

    if ref_today < end_d:
        return {"status": "On Time", "overdue_days": 0, "color": "blue", "is_overdue": False}
    if ref_today == end_d:
        return {"status": "Due Today", "overdue_days": 0, "color": "orange", "is_overdue": False}
    overdue_days = max(0, (ref_today - end_d).days)
    return {"status": "Overdue", "overdue_days": overdue_days, "color": "red", "is_overdue": True}


async def ensure_predefined_delay_reasons(db: AsyncSession) -> list[DelayReason]:
    """Ensure all 8 standard DelayReason rows exist in PostgreSQL without duplicates."""
    existing_res = await db.execute(select(DelayReason).order_by(DelayReason.id.asc()))
    existing = list(existing_res.scalars().all())
    existing_labels = {(r.label or "").strip().lower() for r in existing}
    existing_codes = {(r.code or "").strip().upper() for r in existing}

    added = False
    for item in PREDEFINED_DELAY_REASONS:
        if item["label"].lower() not in existing_labels and item["code"] not in existing_codes:
            db.add(
                DelayReason(
                    code=item["code"],
                    label=item["label"],
                    delay_type=item["delay_type"],
                    department="ALL",
                    active=True,
                )
            )
            added = True
    if added:
        await db.commit()
        existing_res = await db.execute(select(DelayReason).order_by(DelayReason.id.asc()))
        existing = list(existing_res.scalars().all())
    return existing


async def _find_schedule(db: AsyncSession, job: Job, dept_key: str) -> JobDepartmentSchedule | None:
    norm = (dept_key or "").strip().lower()
    if not norm:
        return None
    stmt = select(JobDepartmentSchedule).where(
        or_(JobDepartmentSchedule.job_id == job.id, JobDepartmentSchedule.job_id == job.external_id),
        func.lower(JobDepartmentSchedule.department) == norm,
    )
    res = await db.execute(stmt)
    return res.scalars().first()


async def sync_handover_schedules(
    db: AsyncSession,
    job: Job,
    from_dept: str,
    target_dept: str,
    received_date: Any = None,
    end_date: Any = None,
    now_dt: datetime | None = None,
) -> None:
    """
    Synchronize JobDepartmentSchedule records during a department handover without overwriting
    original_target_date when already set or creating duplicate schedule rows.
    """
    today = (now_dt or datetime.now(timezone.utc)).date()
    from_norm = (from_dept or "").strip().lower()
    target_norm = (target_dept or "").strip().lower()

    # 1. Close out handing-over department schedule
    if from_norm:
        from_sched = await _find_schedule(db, job, from_norm)
        if from_sched:
            from_sched.actual_completion_date = from_sched.actual_completion_date or today
            baseline = from_sched.original_target_date or from_sched.current_target_date
            metrics = compute_overdue_metrics(
                baseline,
                actual_completion_date=from_sched.actual_completion_date,
                is_completed=True,
                today=today,
            )
            from_sched.status = "Completed"
            from_sched.completion_status = metrics["status"]
            if metrics["overdue_days"] > 0:
                from_sched.total_delay_days = max(from_sched.total_delay_days or 0, metrics["overdue_days"])
                from_sched.delay_status = "COMPLETED_LATE"
            else:
                from_sched.delay_status = from_sched.delay_status or "ON_TIME"

    # 2. Upsert receiving department schedule
    if target_norm:
        rec_d = parse_date_safe(received_date) or today
        end_d = parse_date_safe(end_date)
        target_sched = await _find_schedule(db, job, target_norm)
        if target_sched:
            if not target_sched.planned_start_date:
                target_sched.planned_start_date = rec_d
            if end_d is not None:
                if not target_sched.original_target_date:
                    target_sched.original_target_date = end_d
                target_sched.current_target_date = end_d
                if not target_sched.approved_target_date:
                    target_sched.approved_target_date = end_d
                if not target_sched.calculated_target_date:
                    target_sched.calculated_target_date = end_d
            if target_sched.status in (None, "", "Pending"):
                target_sched.status = "Pending Acceptance"
        else:
            fallback_end = end_d or (rec_d + timedelta(days=5))
            db.add(
                JobDepartmentSchedule(
                    job_id=job.id,
                    department=target_norm,
                    planned_start_date=rec_d,
                    original_target_date=fallback_end,
                    calculated_target_date=fallback_end,
                    approved_target_date=fallback_end,
                    current_target_date=fallback_end,
                    planned_duration_days=max(1, (fallback_end - rec_d).days),
                    status="Pending Acceptance",
                )
            )


async def sync_accept_schedule(
    db: AsyncSession,
    job: Job,
    dept_key: str,
    now_dt: datetime | None = None,
) -> None:
    """Record actual_start_date and mark schedule In Progress when department accepts incoming work."""
    today = (now_dt or datetime.now(timezone.utc)).date()
    norm = (dept_key or "").strip().lower()
    if not norm:
        return
    sched = await _find_schedule(db, job, norm)
    if sched:
        if not sched.actual_start_date:
            sched.actual_start_date = today
        if sched.status in (None, "", "Pending", "Pending Acceptance"):
            sched.status = "In Progress"
    else:
        fallback_end = today + timedelta(days=5)
        db.add(
            JobDepartmentSchedule(
                job_id=job.id,
                department=norm,
                planned_start_date=today,
                actual_start_date=today,
                original_target_date=fallback_end,
                calculated_target_date=fallback_end,
                approved_target_date=fallback_end,
                current_target_date=fallback_end,
                planned_duration_days=5,
                status="In Progress",
            )
        )
