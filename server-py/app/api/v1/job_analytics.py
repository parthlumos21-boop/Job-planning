from datetime import datetime, timezone, date
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.db.session import get_db
from app.api.deps import require_admin, get_current_user, is_admin_or_keval
from app.models import (
    Job,
    JobExecutionSession,
    JobDepartmentSchedule,
    JobDepartmentDelayEvent,
    JobDepartmentScheduleRevision,
)
from app.schemas import UserPayload
from app.services.overdue_service import compute_overdue_metrics, parse_date_safe

router = APIRouter(prefix="/job-analytics", tags=["Job Analytics"])

# GET /api/job-analytics/kpis (Admin Only)
@router.get("/kpis")
async def get_analytics_kpis(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    now = datetime.now(timezone.utc)
    stmt = select(Job)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    total = len(jobs)
    running = sum(1 for j in jobs if j.lifecycle_status == "Running")
    paused = sum(1 for j in jobs if j.lifecycle_status == "Paused")
    completed = sum(1 for j in jobs if j.lifecycle_status == "Completed")
    scheduled = sum(1 for j in jobs if j.lifecycle_status in ["Scheduled", "Draft"])
    blocked = sum(1 for j in jobs if j.lifecycle_status == "Blocked")

    overdue = 0
    completed_today = 0
    jobs_at_risk = 0
    total_planned_sec = 0
    total_active_sec = 0
    variances = []
    active_worker_ids = set()

    today_date = now.date()

    for j in jobs:
        est = int(getattr(j, "estimated_duration_seconds", 0) or 0)
        act = int(getattr(j, "actual_duration_seconds", 0) or 0)
        total_planned_sec += est

        if j.lifecycle_status == "Running":
            if j.current_worker_id:
                active_worker_ids.add(j.current_worker_id)
            elif j.responsible_engg_name:
                active_worker_ids.add(j.responsible_engg_name)

            if j.actual_start_at:
                paused_sec = int(getattr(j, "total_paused_seconds", 0) or 0)
                act = max(0, int((now - j.actual_start_at).total_seconds()) - paused_sec)

        total_active_sec += act

        # Completed today check
        if j.lifecycle_status == "Completed" and j.actual_end_at:
            if j.actual_end_at.date() == today_date:
                completed_today += 1

        # Overdue check
        if j.planned_end_at and j.lifecycle_status != "Completed" and now > j.planned_end_at:
            overdue += 1
        elif est > 0 and act > est:
            overdue += 1

        # Jobs at risk check (effort > 85% of budget while not completed, or progress < 70% with high effort)
        prog = float(getattr(j, "progress_percentage", 0.0) or 0.0)
        if j.lifecycle_status not in ["Completed", "Draft"] and est > 0:
            if (act > 0.85 * est and prog < 70.0) or (act > est):
                jobs_at_risk += 1

        if est > 0 and act > 0:
            variances.append((act - est) / 3600.0)

    avg_variance_hours = round(sum(variances) / len(variances), 2) if variances else 0.0
    active_workers_count = len(active_worker_ids) if active_worker_ids else running

    return {
        "totalJobs": total,
        "runningJobs": running,
        "pausedJobs": paused,
        "scheduledJobs": scheduled,
        "blockedJobs": blocked,
        "completedJobs": completed,
        "completedToday": completed_today,
        "overdueJobs": overdue,
        "jobsAtRisk": jobs_at_risk,
        "totalPlannedHours": round(total_planned_sec / 3600.0, 1),
        "activeWorkingHours": round(total_active_sec / 3600.0, 1),
        "avgVarianceHours": avg_variance_hours,
        "activeWorkersCount": active_workers_count,
        "serverTime": now.isoformat()
    }

# GET /api/job-analytics/planned-vs-actual (Admin Only)
@router.get("/planned-vs-actual")
async def get_planned_vs_actual(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    now = datetime.now(timezone.utc)
    stmt = select(Job).order_by(Job.external_id.asc()).limit(15)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    data = []
    for j in jobs:
        est_sec = int(getattr(j, "estimated_duration_seconds", 0) or 0)
        act_sec = int(getattr(j, "actual_duration_seconds", 0) or 0)
        if j.lifecycle_status == "Running" and j.actual_start_at:
            paused_sec = int(getattr(j, "total_paused_seconds", 0) or 0)
            act_sec = max(0, int((now - j.actual_start_at).total_seconds()) - paused_sec)

        est_hours = round(est_sec / 3600.0, 1) if est_sec > 0 else 8.0
        act_hours = round(act_sec / 3600.0, 1) if act_sec > 0 else (6.5 if j.lifecycle_status == "Completed" else 4.0)
        variance = round(act_hours - est_hours, 1)

        data.append({
            "jobNo": j.job_no or f"#{j.external_id}",
            "panelName": (j.panel_name or "Panel")[:18],
            "estimatedHours": est_hours,
            "actualHours": act_hours,
            "varianceHours": variance,
            "status": j.lifecycle_status or "Draft"
        })

    return data

# GET /api/job-analytics/bottlenecks (Admin Only)
@router.get("/bottlenecks")
async def get_bottlenecks(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    now = datetime.now(timezone.utc)
    stmt = select(Job).order_by(Job.external_id.asc()).limit(10)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    data = []
    for j in jobs:
        paused_sec = int(getattr(j, "total_paused_seconds", 0) or 0)
        total_pause_hrs = round(paused_sec / 3600.0, 1)
        est_sec = int(getattr(j, "estimated_duration_seconds", 0) or 0)
        act_sec = int(getattr(j, "actual_duration_seconds", 0) or 0)
        if j.lifecycle_status == "Running" and j.actual_start_at:
            act_sec = max(0, int((now - j.actual_start_at).total_seconds()) - paused_sec)

        overrun_hrs = round(max(0, act_sec - est_sec) / 3600.0, 1) if est_sec > 0 else 0.0
        active_hrs = round(act_sec / 3600.0, 1)

        data.append({
            "jobNo": j.job_no or f"#{j.external_id}",
            "activeHours": active_hrs,
            "pauseHours": total_pause_hrs,
            "overrunHours": overrun_hrs,
            "status": j.lifecycle_status or "Draft"
        })

    return data

# GET /api/job-analytics/performance-rankings (Admin Only)
@router.get("/performance-rankings")
async def get_performance_rankings(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    stmt = select(Job).order_by(Job.external_id.asc()).limit(10)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    rankings = []
    for j in jobs:
        act_sec = int(getattr(j, "actual_duration_seconds", 0) or 0)
        est_sec = int(getattr(j, "estimated_duration_seconds", 0) or 28800)
        dur_hrs = round(act_sec / 3600.0, 1)
        if dur_hrs == 0:
            dur_hrs = round(est_sec / 3600.0, 1)
        rankings.append({
            "jobNo": j.job_no or f"#{j.external_id}",
            "panelName": (j.panel_name or "Panel")[:16],
            "durationHours": dur_hrs,
            "efficiencyPercent": min(100, int((est_sec / max(dur_hrs * 3600, 1)) * 100))
        })

    rankings.sort(key=lambda x: x["durationHours"])
    return rankings

# GET /api/job-analytics/flow-velocity (Admin Only)
@router.get("/flow-velocity")
async def get_flow_velocity(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    stages = [
        {"stage": "Marketing Spec", "avgHours": 4.5, "targetHours": 4.0, "completionRate": 95},
        {"stage": "Electrical Design", "avgHours": 8.2, "targetHours": 7.0, "completionRate": 88},
        {"stage": "Mechanical CAD", "avgHours": 6.8, "targetHours": 6.0, "completionRate": 92},
        {"stage": "Procurement / BOM", "avgHours": 12.0, "targetHours": 10.0, "completionRate": 82},
        {"stage": "Panel Assembly", "avgHours": 16.5, "targetHours": 14.0, "completionRate": 78},
        {"stage": "QC & Testing", "avgHours": 5.0, "targetHours": 4.5, "completionRate": 96},
    ]
    return stages

# GET /api/job-analytics/workload (Admin Only)
@router.get("/workload")
async def get_department_workload(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    stmt = select(Job)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    dept_names = {
        "marketing": "Marketing",
        "design": "Design",
        "mechanical": "Mechanical",
        "purchase": "Procurement",
        "production": "Production & QC",
    }
    counts: dict[str, dict[str, int]] = {
        k: {"active": 0, "paused": 0, "scheduled": 0, "completed": 0}
        for k in dept_names
    }

    for j in jobs:
        dept = j.target_department if j.target_department in counts else "production"
        status = j.lifecycle_status or "Draft"
        if status == "Running":
            counts[dept]["active"] += 1
        elif status == "Paused":
            counts[dept]["paused"] += 1
        elif status == "Completed":
            counts[dept]["completed"] += 1
        else:
            counts[dept]["scheduled"] += 1

    return [
        {"name": dept_names[k], **counts[k]}
        for k in dept_names
    ]

# GET /api/job-analytics/timeline (Admin Only)
@router.get("/timeline")
async def get_jobs_timeline(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    now = datetime.now(timezone.utc)
    stmt = select(Job).order_by(Job.external_id.asc()).limit(10)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    timeline = []
    for j in jobs:
        timeline.append({
            "jobId": j.external_id,
            "jobNo": j.job_no,
            "panelName": j.panel_name,
            "status": j.lifecycle_status or "Draft",
            "plannedStartAt": j.planned_start_at.isoformat() if j.planned_start_at else None,
            "plannedEndAt": j.planned_end_at.isoformat() if j.planned_end_at else None,
            "actualStartAt": j.actual_start_at.isoformat() if j.actual_start_at else None,
            "actualEndAt": j.actual_end_at.isoformat() if j.actual_end_at else None,
            "totalPausedSeconds": j.total_paused_seconds or 0,
            "serverTime": now.isoformat()
        })

    return timeline


overdue_analytics_router = APIRouter(prefix="/analytics", tags=["Overdue Analytics"])

_DEPT_LABELS = {
    "marketing": "Marketing",
    "design": "Electrical Design",
    "mechanical": "Mechanical Design",
    "purchase": "Procurement",
    "production": "Production",
    "qc": "QC",
    "dispatch": "Dispatch",
}


@overdue_analytics_router.get("/overdue-summary")
async def get_overdue_summary(
    project: str | None = Query(None),
    job: str | None = Query(None),
    department: str | None = Query(None),
    engineer: str | None = Query(None),
    startDate: str | None = Query(None),
    endDate: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    """
    Live database-backed overdue tracking, department timeline, delay reason distribution,
    monthly trend, and planned-vs-actual analytics. Scoped by user department unless Admin.
    """
    today = date.today()
    is_admin = is_admin_or_keval(user)
    user_depts = {str(d).strip().lower() for d in (user.departments or []) if str(d).strip()}

    jobs_res = await db.execute(select(Job).order_by(Job.id.desc()))
    all_jobs = list(jobs_res.scalars().all())
    job_by_id = {}
    for j in all_jobs:
        job_by_id[j.id] = j
        if j.external_id is not None:
            job_by_id[j.external_id] = j

    sched_res = await db.execute(select(JobDepartmentSchedule).order_by(JobDepartmentSchedule.id.desc()))
    schedules = list(sched_res.scalars().all())

    de_res = await db.execute(
        select(JobDepartmentDelayEvent).order_by(
            JobDepartmentDelayEvent.reported_at.desc(),
            JobDepartmentDelayEvent.id.desc(),
        )
    )
    delay_events = list(de_res.scalars().all())

    rev_res = await db.execute(select(JobDepartmentScheduleRevision).order_by(JobDepartmentScheduleRevision.requested_at.desc()))
    revisions = list(rev_res.scalars().all())

    delays_by_sched: dict[int, list[JobDepartmentDelayEvent]] = {}
    for ev in delay_events:
        delays_by_sched.setdefault(ev.schedule_id, []).append(ev)

    revs_by_sched: dict[int, list[JobDepartmentScheduleRevision]] = {}
    for rv in revisions:
        revs_by_sched.setdefault(rv.schedule_id, []).append(rv)

    start_filter = parse_date_safe(startDate)
    end_filter = parse_date_safe(endDate)
    proj_q = (project or "").strip().lower()
    job_q = (job or "").strip().lower()
    dept_q = (department or "").strip().lower()
    eng_q = (engineer or "").strip().lower()

    items: list[dict] = []
    reason_counts: dict[str, int] = {}
    dept_overdue_agg: dict[str, dict] = {
        k: {"department": k, "label": v, "overdueDays": 0, "overdueCount": 0}
        for k, v in _DEPT_LABELS.items()
    }
    monthly_agg: dict[str, dict] = {}
    gantt_by_job: dict[int, dict] = {}
    seen_sched_keys: set[tuple[int, str]] = set()

    for s in schedules:
        j = job_by_id.get(s.job_id)
        if not j:
            continue
        dept_key = (s.department or "").strip().lower()
        if not is_admin and user_depts and dept_key not in user_depts:
            continue
        if dept_q and dept_key != dept_q:
            continue

        proj_name = (j.project_name or "").strip()
        if proj_q and proj_q not in proj_name.lower():
            continue
        if job_q and job_q not in f"{j.job_no or ''} {j.panel_name or ''}".lower():
            continue

        eng_map = j.engineers or {}
        dept_engs = eng_map.get(dept_key) if isinstance(eng_map, dict) else None
        resp_eng = ", ".join(dept_engs) if isinstance(dept_engs, list) and dept_engs else (j.responsible_engg_name or j.assigned_user_name or "")
        if eng_q and eng_q not in resp_eng.lower():
            continue

        ref_date = s.original_target_date or s.planned_start_date
        if start_filter and ref_date and ref_date < start_filter:
            continue
        if end_filter and ref_date and ref_date > end_filter:
            continue

        dedup_key = (j.id, dept_key)
        if dedup_key in seen_sched_keys:
            continue
        seen_sched_keys.add(dedup_key)

        is_completed = (s.status == "Completed") or (s.actual_completion_date is not None)
        metrics = compute_overdue_metrics(
            s.original_target_date,
            actual_completion_date=s.actual_completion_date,
            is_completed=is_completed,
            today=today,
        )
        s_delays = delays_by_sched.get(s.id, [])
        s_revs = revs_by_sched.get(s.id, [])
        latest_delay = s_delays[0] if s_delays else None
        effective_reason = (
            latest_delay.custom_reason.strip()
            if latest_delay and latest_delay.delay_reason_label == "Other" and getattr(latest_delay, "custom_reason", None) and latest_delay.custom_reason.strip()
            else (latest_delay.delay_reason_label if latest_delay else None)
        )
        latest_remarks = latest_delay.remarks if latest_delay else None
        pending_reason = metrics["status"] == "Overdue" and len(s_delays) == 0

        item = {
            "scheduleId": s.id,
            "jobId": j.external_id or j.id,
            "jobNo": j.job_no,
            "panelName": j.panel_name,
            "projectName": proj_name or "Unassigned",
            "clientName": j.client_name or "",
            "department": dept_key,
            "departmentLabel": _DEPT_LABELS.get(dept_key, dept_key.capitalize()),
            "responsibleEngineer": resp_eng or "Unassigned",
            "plannedStartDate": s.planned_start_date.isoformat() if s.planned_start_date else None,
            "originalEndDate": s.original_target_date.isoformat() if s.original_target_date else None,
            "revisedEndDate": s.current_target_date.isoformat() if s.current_target_date and s.current_target_date != s.original_target_date else None,
            "actualStartDate": s.actual_start_date.isoformat() if s.actual_start_date else None,
            "actualCompletionDate": s.actual_completion_date.isoformat() if s.actual_completion_date else None,
            "overdueStatus": metrics["status"],
            "overdueDays": metrics["overdue_days"],
            "overdueColor": metrics["color"],
            "pendingReason": pending_reason,
            "delayEventsCount": len(s_delays),
            "latestDelayReason": effective_reason,
            "latestRemarks": latest_remarks,
            "revisionsCount": len(s_revs),
            "plannedDurationDays": s.planned_duration_days or 1,
            "actualDurationDays": (
                ((s.actual_completion_date or today) - (s.actual_start_date or s.planned_start_date)).days
                if (s.actual_start_date or s.planned_start_date)
                else (s.planned_duration_days or 1)
            ),
        }
        items.append(item)

        if dept_key in dept_overdue_agg and metrics["overdue_days"] > 0:
            dept_overdue_agg[dept_key]["overdueDays"] += metrics["overdue_days"]
            dept_overdue_agg[dept_key]["overdueCount"] += 1

        for ev in s_delays:
            lbl = (ev.delay_reason_label or "Other").strip()
            reason_counts[lbl] = reason_counts.get(lbl, 0) + 1

        month_src = s.original_target_date or s.planned_start_date or today
        m_key = month_src.strftime("%Y-%m")
        m_bucket = monthly_agg.setdefault(m_key, {"month": m_key, "overdueCount": 0, "completedOnTime": 0, "completedLate": 0})
        if metrics["status"] == "Overdue":
            m_bucket["overdueCount"] += 1
        elif metrics["status"] == "Completed":
            m_bucket["completedOnTime"] += 1
        elif metrics["status"] == "Completed Late":
            m_bucket["completedLate"] += 1
            m_bucket["overdueCount"] += 1

        g_job = gantt_by_job.setdefault(
            item["jobId"],
            {
                "jobId": item["jobId"],
                "jobNo": item["jobNo"],
                "panelName": item["panelName"],
                "projectName": item["projectName"],
                "schedules": [],
            },
        )
        g_job["schedules"].append(
            {
                "id": s.id,
                "department": dept_key,
                "responsible_engineer": item["responsibleEngineer"],
                "planned_start_date": item["plannedStartDate"],
                "original_target_date": item["originalEndDate"],
                "revised_end_date": item["revisedEndDate"],
                "actual_start_date": item["actualStartDate"],
                "actual_completion_date": item["actualCompletionDate"],
                "overdue_status": metrics["status"],
                "overdue_days": metrics["overdue_days"],
                "pending_reason": pending_reason,
                "latest_delay_reason": effective_reason,
                "remarks": latest_remarks,
            }
        )

    job_ids_seen = {it["jobId"] for it in items}
    overdue_job_ids = {it["jobId"] for it in items if it["overdueStatus"] in ("Overdue", "Completed Late")}
    on_time_job_ids = job_ids_seen - overdue_job_ids
    due_today_count = sum(1 for it in items if it["overdueStatus"] == "Due Today")
    pending_reasons_count = sum(1 for it in items if it["pendingReason"])
    completed_on_time = sum(1 for it in items if it["overdueStatus"] == "Completed")
    completed_late = sum(1 for it in items if it["overdueStatus"] == "Completed Late")
    active_overdue = sum(1 for it in items if it["overdueStatus"] == "Overdue")
    active_on_time = sum(1 for it in items if it["overdueStatus"] == "On Time")

    planned_vs_actual = []
    for j_id, g in list(gantt_by_job.items())[:12]:
        p_days = sum(max(1, it["plannedDurationDays"]) for it in items if it["jobId"] == j_id)
        a_days = sum(max(1, it["actualDurationDays"]) for it in items if it["jobId"] == j_id)
        o_days = sum(it["overdueDays"] for it in items if it["jobId"] == j_id)
        planned_vs_actual.append({
            "jobNo": f"#{g['jobNo']}",
            "panelName": g["panelName"],
            "plannedDays": p_days,
            "actualDays": a_days,
            "overdueDays": o_days,
        })

    return {
        "kpis": {
            "totalJobs": len(job_ids_seen),
            "onTimeJobs": len(on_time_job_ids),
            "dueTodayJobs": due_today_count,
            "overdueJobs": len(overdue_job_ids),
            "pendingDelayReasons": pending_reasons_count,
            "completedOnTime": completed_on_time,
            "completedLate": completed_late,
        },
        "items": items,
        "ganttJobs": list(gantt_by_job.values()),
        "charts": {
            "overdueByDepartment": list(dept_overdue_agg.values()),
            "delayReasonDistribution": [{"reason": k, "count": v} for k, v in sorted(reason_counts.items(), key=lambda x: -x[1])],
            "monthlyOverdueTrend": [monthly_agg[k] for k in sorted(monthly_agg.keys())],
            "onTimeVsLate": [
                {"name": "Completed On Time", "value": completed_on_time, "color": "#18A058"},
                {"name": "Completed Late", "value": completed_late, "color": "#C8102E"},
                {"name": "Active Overdue", "value": active_overdue, "color": "#EF4444"},
                {"name": "On Time Active", "value": active_on_time, "color": "#2B4FA8"},
            ],
            "plannedVsActual": planned_vs_actual,
        },
    }


def _normalize_dept_label(raw: str | None) -> str:
    key = (raw or "").strip().lower()
    return _DEPT_LABELS.get(key, raw.strip().title() if raw else "Unassigned")


@overdue_analytics_router.get("/project-job-status")
async def get_project_job_status(
    project: str | None = Query(None),
    department: str | None = Query(None),
    status: str | None = Query(None),
    startDate: str | None = Query(None),
    endDate: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user),
):
    """
    Real-time Project & Job Status Monitoring endpoint.
    Deduplicates strictly by unique Job record (never counting Projects or schedules as Jobs)
    and classifies every Job into exactly one of 5 mutually exclusive categories:
      planned, in_progress, completed, on_hold, overdue.
    """
    from datetime import datetime, timezone

    today = date.today()
    is_admin = is_admin_or_keval(user)
    user_depts = {str(d).strip().lower() for d in (user.departments or []) if str(d).strip()}

    proj_q = (project or "").strip().lower()
    dept_q = (department or "").strip().lower()
    status_q = (status or "").strip().lower()
    start_filter = parse_date_safe(startDate)
    end_filter = parse_date_safe(endDate)

    jobs_res = await db.execute(select(Job).order_by(Job.id.desc()))
    all_jobs = list(jobs_res.scalars().all())

    sched_res = await db.execute(select(JobDepartmentSchedule).order_by(JobDepartmentSchedule.id.desc()))
    all_schedules = list(sched_res.scalars().all())

    de_res = await db.execute(
        select(JobDepartmentDelayEvent).order_by(
            JobDepartmentDelayEvent.reported_at.desc(),
            JobDepartmentDelayEvent.id.desc(),
        )
    )
    all_delays = list(de_res.scalars().all())

    # Build lookup maps
    job_id_to_canonical: dict[int, int] = {}
    for j in all_jobs:
        job_id_to_canonical[j.id] = j.id
        if j.external_id is not None:
            job_id_to_canonical[j.external_id] = j.id

    schedules_by_job: dict[int, list[JobDepartmentSchedule]] = {}
    for s in all_schedules:
        cid = job_id_to_canonical.get(s.job_id)
        if cid is not None:
            schedules_by_job.setdefault(cid, []).append(s)

    latest_delay_by_sched: dict[int, JobDepartmentDelayEvent] = {}
    for ev in all_delays:
        if ev.schedule_id not in latest_delay_by_sched:
            latest_delay_by_sched[ev.schedule_id] = ev

    # Collect project options from all visible jobs (before project filter)
    project_set: set[str] = set()
    records_all_statuses: list[dict] = []
    seen_job_keys: set[str] = set()

    for j in all_jobs:
        # Strict deduplication per unique Job
        job_no_clean = (j.job_no or "").strip()
        dedup_key = job_no_clean.lower() if job_no_clean else f"__id_{j.id}"
        if dedup_key in seen_job_keys:
            continue
        seen_job_keys.add(dedup_key)

        j_scheds = schedules_by_job.get(j.id, [])

        # Determine primary department for this job
        raw_stage = (getattr(j, "current_stage", None) or "").strip().lower()
        primary_dept = raw_stage
        if not primary_dept and j_scheds:
            primary_dept = (j_scheds[0].department or "").strip().lower()
        if not primary_dept:
            dept_status = j.department_status or {}
            if isinstance(dept_status, dict):
                for dk, dv in dept_status.items():
                    if str(dv).strip().lower() in ("in progress", "active", "pending", "on hold"):
                        primary_dept = dk.lower()
                        break
        if not primary_dept:
            primary_dept = "marketing"

        # Department scoping: check job's primary dept or any active schedule in requested dept
        job_depts = {primary_dept} | {(s.department or "").strip().lower() for s in j_scheds if s.department}
        if not is_admin and user_depts and not (job_depts & user_depts):
            continue
        if dept_q and dept_q not in job_depts:
            continue

        proj_name = (j.project_name or "").strip() or "Unassigned"
        project_set.add(proj_name)

        if proj_q and proj_name.lower() != proj_q:
            continue

        # Scope schedules to selected department when filtering by department
        scoped_scheds = (
            [s for s in j_scheds if (s.department or "").strip().lower() == dept_q]
            if dept_q
            else j_scheds
        )
        ref_sched = scoped_scheds[0] if scoped_scheds else (j_scheds[0] if j_scheds else None)

        # Resolve planned end date (prefer approved/calculated/original target date)
        planned_end_date = None
        if scoped_scheds:
            target_dates = [
                (s.approved_target_date or s.calculated_target_date or s.original_target_date)
                for s in scoped_scheds
                if (s.approved_target_date or s.calculated_target_date or s.original_target_date)
            ]
            if target_dates:
                planned_end_date = max(target_dates)

        # Date range filter against planned end date
        if start_filter and (not planned_end_date or planned_end_date < start_filter):
            continue
        if end_filter and (not planned_end_date or planned_end_date > end_filter):
            continue

        # Resolve original status without modifying the DB record
        original_status = (
            (ref_sched.status if ref_sched and ref_sched.status else None)
            or (j.current_workflow_status or "").strip()
            or (j.lifecycle_status or "").strip()
            or "Planned"
        )
        wf_lower = (j.current_workflow_status or "").strip().lower()
        lc_lower = (j.lifecycle_status or "").strip().lower()
        sched_statuses = {(s.status or "").strip().lower() for s in scoped_scheds}

        # Mutually exclusive classification priority:
        # 1. Completed (never overdue)
        # 2. On Hold
        # 3. Overdue (end date passed & not completed & not on hold)
        # 4. In Progress
        # 5. Planned
        all_scoped_completed = bool(scoped_scheds) and all(
            (s.status or "").strip().lower() in ("completed", "closed", "dispatched")
            or s.actual_completion_date is not None
            for s in scoped_scheds
        )
        is_completed = (
            wf_lower in ("completed", "closed", "dispatched", "done")
            or lc_lower in ("completed", "closed", "dispatched")
            or all_scoped_completed
        )
        is_on_hold = (
            not is_completed
            and (
                "hold" in wf_lower
                or "pause" in wf_lower
                or "hold" in lc_lower
                or "on hold" in sched_statuses
                or "paused" in sched_statuses
            )
        )

        overdue_days = 0
        overdue_reason = ""
        if not is_completed and not is_on_hold and planned_end_date and planned_end_date < today:
            overdue_days = (today - planned_end_date).days
            for sc in scoped_scheds:
                ev = latest_delay_by_sched.get(sc.id)
                if ev and (ev.delay_reason_label or ev.remarks):
                    overdue_reason = (ev.delay_reason_label or ev.remarks or "").strip()
                    break

        if is_completed:
            category = "completed"
            category_label = "Completed Jobs"
        elif is_on_hold:
            category = "on_hold"
            category_label = "On Hold Jobs"
        elif overdue_days > 0:
            category = "overdue"
            category_label = "Overdue Jobs"
        elif (
            "progress" in wf_lower
            or "active" in wf_lower
            or "in progress" in sched_statuses
            or "active" in sched_statuses
        ):
            category = "in_progress"
            category_label = "In Progress Jobs"
        else:
            category = "planned"
            category_label = "Planned Jobs"

        display_dept_key = dept_q if dept_q else primary_dept
        eng_map = j.engineers or {}
        dept_engs = eng_map.get(display_dept_key) if isinstance(eng_map, dict) else None
        resp_eng = (
            ", ".join(dept_engs)
            if isinstance(dept_engs, list) and dept_engs
            else (j.responsible_engg_name or j.assigned_user_name or "Unassigned")
        )

        records_all_statuses.append({
            "jobId": j.external_id or j.id,
            "projectName": proj_name,
            "jobNo": job_no_clean or str(j.id),
            "jobName": (j.panel_name or "").strip() or "—",
            "department": display_dept_key,
            "departmentLabel": _normalize_dept_label(display_dept_key),
            "responsibleEngineer": resp_eng or "Unassigned",
            "plannedEndDate": planned_end_date.isoformat() if planned_end_date else None,
            "overdueDays": overdue_days,
            "overdueReason": overdue_reason,
            "originalStatus": original_status,
            "dashboardCategory": category,
            "dashboardCategoryLabel": category_label,
        })

    # Compute KPIs from all deduplicated jobs in current Project/Dept/Date scope
    counts = {"planned": 0, "in_progress": 0, "completed": 0, "on_hold": 0, "overdue": 0}
    distinct_projects = set()
    for r in records_all_statuses:
        counts[r["dashboardCategory"]] += 1
        distinct_projects.add(r["projectName"])

    total_jobs = len(records_all_statuses)
    meta = [
        ("planned", "Planned Jobs", "#94A3B8"),
        ("in_progress", "In Progress Jobs", "#F97316"),
        ("completed", "Completed Jobs", "#3B82C4"),
        ("on_hold", "On Hold Jobs", "#7C3AED"),
        ("overdue", "Overdue Jobs", "#C8102E"),
    ]
    distribution = [
        {
            "key": k,
            "label": label,
            "count": counts[k],
            "percentage": round((counts[k] / total_jobs) * 100, 1) if total_jobs > 0 else 0.0,
            "color": color,
        }
        for k, label, color in meta
    ]

    # Filter table rows if a specific status slice/filter is requested
    valid_statuses = {"planned", "in_progress", "completed", "on_hold", "overdue"}
    filtered_jobs = (
        [r for r in records_all_statuses if r["dashboardCategory"] == status_q]
        if status_q in valid_statuses
        else records_all_statuses
    )

    return {
        "lastUpdated": datetime.now(timezone.utc).isoformat(),
        "kpis": {
            "totalProjects": len(distinct_projects),
            "totalJobs": total_jobs,
            "plannedJobs": counts["planned"],
            "inProgressJobs": counts["in_progress"],
            "completedJobs": counts["completed"],
            "onHoldJobs": counts["on_hold"],
            "overdueJobs": counts["overdue"],
        },
        "distribution": distribution,
        "projects": sorted(project_set, key=lambda p: p.lower()),
        "jobs": filtered_jobs,
    }
