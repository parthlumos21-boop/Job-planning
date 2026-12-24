from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, func, delete, or_, desc
from sqlalchemy.orm.attributes import flag_modified
from typing import Any
from app.db.session import get_db
from app.api.deps import get_current_user, is_admin_or_keval, is_keval_user
from app.models import Job, Client, User, Account, JobFieldOption, DepartmentAssignment, DepartmentActivity, DepartmentTask, JobHandover, SystemConfig
from app.schemas import (
    UserPayload, FieldUpdateRequest, StatusUpdateRequest,
    BulkSelectRequest, SingleSelectRequest
)

router = APIRouter(prefix="/jobs", tags=["Jobs"])

def is_keval(user: UserPayload) -> bool:
    return is_keval_user(user)


def normalize_dept_key(raw_dept: str | None) -> str:
    s = str(raw_dept or "").strip().lower()
    if not s:
        return ""
    if "mech" in s:
        return "mechanical"
    if "elect" in s or ("design" in s and "mech" not in s):
        return "design"
    if "purch" in s or "proc" in s:
        return "purchase"
    if "disp" in s:
        return "dispatch"
    if "prod" in s or "qc" in s:
        return "production"
    if "market" in s:
        return "marketing"
    return s

def can_manage_core(user: UserPayload) -> bool:
    return (
        user.role in ["admin", "executive"]
        or is_keval(user)
        or "marketing" in user.departments
    )

def visible_departments_for_job(job: Job) -> list[str]:
    visible = set()
    raw_vis = [normalize_dept_key(d) for d in (job.visible_to_departments or []) if d and str(d).strip()]
    raw_vis = [d for d in raw_vis if d]

    # Always include current_department, target_department, and departments with assigned engineers
    if raw_vis and len(set(raw_vis)) < 5:
        for d in raw_vis:
            visible.add(d)
        for cand in (job.target_department, getattr(job, "current_department", None)):
            norm_c = normalize_dept_key(cand)
            if norm_c:
                visible.add(norm_c)
        for dept, engs in (job.engineers or {}).items():
            if engs and isinstance(engs, list) and len(engs) > 0:
                norm_d = normalize_dept_key(dept)
                if norm_d:
                    visible.add(norm_d)
        for dept, f in (job.fields or {}).items():
            if f and isinstance(f, dict) and len(f) > 0:
                norm_d = normalize_dept_key(dept)
                if norm_d:
                    visible.add(norm_d)
        if "dispatch" in visible or "qc" in visible:
            visible.add("production")
        return list(visible)

    # Otherwise, deduce dynamically:
    # 1. Target department is always visible
    tgt = normalize_dept_key(job.target_department)
    if tgt:
        visible.add(tgt)

    # 2. Departments with active form fields
    fields = job.fields or {}
    for dept, f in fields.items():
        if f and isinstance(f, dict) and len(f) > 0:
            norm_d = normalize_dept_key(dept)
            if norm_d:
                visible.add(norm_d)

    # 3. Departments with assigned engineers
    engineers = job.engineers or {}
    for dept, engs in engineers.items():
        if engs and isinstance(engs, list) and len(engs) > 0:
            norm_d = normalize_dept_key(dept)
            if norm_d:
                visible.add(norm_d)

    # 4. Handover indicators
    if job.data_given_to_design and str(job.data_given_to_design).strip():
        visible.add("design")
    h_status = (job.handover_status or "").lower()
    if "design" in h_status or "elect" in h_status:
        visible.add("design")
    if "mechanical" in h_status:
        visible.add("mechanical")

    # 5. Department status for non-marketing departments or when target is marketing
    dept_status = job.department_status or {}
    for d, st in dept_status.items():
        d_lower = normalize_dept_key(d)
        if d_lower == "marketing":
            if tgt == "marketing" or bool(fields.get("marketing")) or bool(engineers.get("marketing")):
                visible.add("marketing")
        elif d_lower and st and str(st).lower() in ["completed", "in_progress", "in progress", "active", "submitted", "ready"]:
            visible.add(d_lower)

    # If completely empty, default to target_department or 'marketing'
    if not visible:
        visible.add(tgt if tgt else "marketing")

    return list(visible)

def format_job_row(j: Job, department: str | None = None) -> dict:
    engineers_dict = j.engineers or {}
    fields_dict = j.fields or {}
    dept_engs = engineers_dict.get(department, []) if department else []
    mkt_engs = engineers_dict.get("marketing", [])
    tgt_engs = engineers_dict.get(j.target_department, []) if j.target_department else []
    
    display_engs = (
        (dept_engs if len(dept_engs) else mkt_engs if len(mkt_engs) else tgt_engs)
        if department else engineers_dict
    )

    return {
        "id": j.external_id or j.id,
        "clientId": j.client_id,
        "clientName": j.client_name or "",
        "srNo": j.sr_no,
        "jobNo": j.job_no or "",
        "panelName": j.panel_name or "",
        "qty": j.qty or "1",
        "projectName": j.project_name or "",
        "typeOfIndustries": j.type_of_industries or (fields_dict.get("marketing") or {}).get("Type of Industries") or "",
        "incomerRating": j.incomer_rating or (fields_dict.get("marketing") or {}).get("Incomer Rating") or "",
        "typeOfPanel": j.type_of_panel or (fields_dict.get("marketing") or {}).get("Type of Panel") or "",
        "responsibleEnggName": j.responsible_engg_name or (fields_dict.get("marketing") or {}).get("Responsible Engg. Name") or (fields_dict.get("marketing") or {}).get("Responsible Engg Name") or "",
        "poNo": j.po_no or (fields_dict.get("marketing") or {}).get("Purchase Order") or (fields_dict.get("marketing") or {}).get("poNo") or "",
        "poDate": j.po_date or (fields_dict.get("marketing") or {}).get("Purchase Order Date") or (fields_dict.get("marketing") or {}).get("poDate") or "",
        "deliveryPeriod": j.delivery_period or (fields_dict.get("marketing") or {}).get("Delivery Period as per P.O.") or (fields_dict.get("marketing") or {}).get("deliveryPeriod") or "",
        "deliveryDate": j.delivery_date or (fields_dict.get("marketing") or {}).get("Delivery Date as per P.O.") or (fields_dict.get("marketing") or {}).get("deliveryDate") or "",
        "dataGivenToDesign": j.data_given_to_design or (fields_dict.get("marketing") or {}).get("Data Given To Design Dept.") or (fields_dict.get("marketing") or {}).get("Data Given To Design") or "",
        "deliveryAddress": j.delivery_address or "",
        "contactPerson": j.contact_person or "",
        "ttl": j.ttl or "",
        "date": j.date or "",
        "currentDepartment": getattr(j, "current_department", "") or "",
        "targetDepartment": j.target_department or "",
        "targetPosition": j.target_position or "",
        "visibleToDepartments": j.visible_to_departments or visible_departments_for_job(j),
        "departmentStatus": j.department_status or {},
        "selected": j.selected or False,
        "createdBy": getattr(j, "createdBy", None) or "",
        "creator": getattr(j, "createdBy", None) or "",
        "departmentFields": fields_dict.get(department, {}) if department else None,
        "marketingFields": fields_dict.get("marketing", {}),
        "engineers": display_engs,
        "fields": fields_dict,
        "allDepartmentsData": fields_dict,
        "lifecycleStatus": j.lifecycle_status or "Draft",
        "plannedStartAt": j.planned_start_at.isoformat() if j.planned_start_at else None,
        "plannedEndAt": j.planned_end_at.isoformat() if j.planned_end_at else None,
        "estimatedDurationSeconds": j.estimated_duration_seconds or 0,
        "actualStartAt": j.actual_start_at.isoformat() if j.actual_start_at else None,
        "actualEndAt": j.actual_end_at.isoformat() if j.actual_end_at else None,
        "totalPausedSeconds": j.total_paused_seconds or 0,
        "pauseStartedAt": j.pause_started_at.isoformat() if j.pause_started_at else None,
        "actualDurationSeconds": j.actual_duration_seconds or 0,
        "progressPercentage": float(getattr(j, "progress_percentage", 0.0) or 0.0),
        "priority": j.priority or "Normal",
        "assignedEngineerId": j.assigned_engineer_id,
        "currentWorkerId": j.current_worker_id,
        "currentWorkerPosition": j.current_worker_position or "",
        "handoverStatus": j.handover_status or "Draft",
        "clientStatus": getattr(j, "client_status", "") or "",
        "planningOwnerId": j.planning_owner_id,
        "planningOwnerName": j.planning_owner_name or "",
        "handoverSubmittedAt": j.handover_submitted_at.isoformat() if j.handover_submitted_at else None,
        "handoverSubmittedBy": (j.handover_checklist or {}).get("submitted_by", ""),
        "handoverNotes": j.handover_notes or "",
        "handoverAcceptedAt": j.handover_accepted_at.isoformat() if j.handover_accepted_at else None,
        "handoverReturnReason": j.handover_return_reason or "",
        "handoverChecklist": j.handover_checklist or {},
        "attachments": j.attachments or [],
        "currentStage": getattr(j, "current_stage", "INCOMING") or "INCOMING",
        "currentAction": getattr(j, "current_action", "Review Incoming Job") or "Review Incoming Job",
        "currentWaitingReason": getattr(j, "current_waiting_reason", "") or "",
        "stageStartedAt": j.stage_started_at.isoformat() if getattr(j, "stage_started_at", None) else None,
        "stageDueDate": j.stage_due_date.isoformat() if getattr(j, "stage_due_date", None) else None,
        "assignmentReasonCategory": getattr(j, "assignment_reason_category", "") or "",
        "assignmentExplanation": getattr(j, "assignment_explanation", "") or "",
        "forwardingReasonCategory": getattr(j, "forwarding_reason_category", "") or "",
        "stageDurations": getattr(j, "stage_durations", {}) or {},
        "previousResponsibleEnggName": getattr(j, "previous_responsible_engg_name", "") or "",
        "returnReason": getattr(j, "return_reason", "") or getattr(j, "handover_return_reason", "") or "",
        "returnComment": getattr(j, "return_comment", "") or "",
        "returnedBy": getattr(j, "returned_by", "") or "",
        "returnedAt": j.returned_at.isoformat() if getattr(j, "returned_at", None) else None,
        "reassignmentHistory": getattr(j, "reassignment_history", []) or [],
        "assignedUserId": getattr(j, "assigned_user_id", None),
        "assignedUserName": getattr(j, "assigned_user_name", "") or "",
    }

async def _ensure_client_record(db: AsyncSession, raw_name: str | None) -> int | None:
    clean = str(raw_name or "").strip()
    if not clean or clean.lower() in ("n.a.", "na", "n/a", "-", "null", "none"):
        return None
    existing = (await db.execute(select(Client).where(func.lower(Client.name) == clean.lower()))).scalars().first()
    if existing:
        return existing.external_id or existing.id
    max_cid = (await db.execute(select(func.max(Client.external_id)))).scalar_one_or_none() or 0
    new_client = Client(external_id=max_cid + 1, name=clean)
    db.add(new_client)
    await db.flush()
    return new_client.external_id or new_client.id


async def _ensure_field_option(db: AsyncSession, field_key: str, raw_value: str | None) -> None:
    clean = str(raw_value or "").strip()[:128]
    if not clean or clean.lower() in ("n.a.", "na", "n/a", "-", "null", "none"):
        return
    existing = (
        await db.execute(
            select(JobFieldOption).where(
                JobFieldOption.field_key == field_key,
                func.lower(JobFieldOption.value) == clean.lower()
            )
        )
    ).scalars().first()
    if not existing:
        db.add(JobFieldOption(field_key=field_key, value=clean, label=clean, sequence=0, active=True))


async def _persist_job_master_options(
    db: AsyncSession,
    *,
    client_name: str | None = None,
    panel_name: str | None = None,
    panel_type: str | None = None,
    industry: str | None = None,
    fields_map: dict[str, Any] | None = None
) -> None:
    await _ensure_client_record(db, client_name)
    await _ensure_field_option(db, "panel_name", panel_name)
    await _ensure_field_option(db, "panel_type", panel_type)
    await _ensure_field_option(db, "industry", industry)
    if isinstance(fields_map, dict):
        mkt = fields_map.get("marketing")
        if isinstance(mkt, dict):
            await _ensure_field_option(db, "packing_type", mkt.get("Packing") or mkt.get("Packing Type"))
            await _ensure_field_option(db, "transportation", mkt.get("Transportation") or mkt.get("Transport"))


# GET /api/jobs/options (Dynamic master dropdown options from PostgreSQL)
@router.get("/options")
async def get_job_options(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    client_rows = (await db.execute(select(Client.name).where(Client.name.isnot(None)))).scalars().all()
    job_client_rows = (await db.execute(select(Job.client_name).where(Job.client_name.isnot(None)).distinct())).scalars().all()
    panel_rows = (await db.execute(select(Job.panel_name).where(Job.panel_name.isnot(None)).distinct())).scalars().all()
    panel_type_rows = (await db.execute(select(Job.type_of_panel).where(Job.type_of_panel.isnot(None)).distinct())).scalars().all()
    ttl_rows = (await db.execute(select(Job.ttl).where(Job.ttl.isnot(None)).distinct())).scalars().all()
    industry_rows = (await db.execute(select(Job.type_of_industries).where(Job.type_of_industries.isnot(None)).distinct())).scalars().all()
    dept_data_rows = (await db.execute(select(Job.fields).where(Job.fields.isnot(None)))).scalars().all()
    field_opt_rows = (
        await db.execute(select(JobFieldOption).where(JobFieldOption.active.is_(True)).order_by(JobFieldOption.sequence.asc()))
    ).scalars().all()

    def _dedupe_sorted(values) -> list[str]:
        seen: dict[str, str] = {}
        for raw in values:
            val = str(raw or "").strip()
            if not val or val.lower() in ("n.a.", "na", "n/a", "-", "null", "none"):
                continue
            key = val.lower()
            if key not in seen:
                seen[key] = val
        return sorted(seen.values(), key=lambda s: s.lower())

    customers_raw = [*client_rows, *job_client_rows]
    panels_raw = list(panel_rows)
    panel_types_raw = [*panel_type_rows, *ttl_rows]
    DEFAULT_INDUSTRIES = [
        "AUTOMATION",
        "AGRICULTURE & FOOD",
        "AUTOMOBILE",
        "SIEMENS",
        "CERAMIC & TILES",
        "CONTRACTOR",
        "CONSULTANT",
        "DAIRY",
        "DATA CENTER",
        "ENGINEERING",
        "ENERGY",
        "FERTILIZER",
        "GOVERNMENT",
        "HOTELS & HOSPITAL",
        "INSTITUTES",
        "INFRASTRUCTURE",
        "IT / COMMERCIAL",
        "OIL & GAS",
        "PHARMACEUTICAL & HEALTH CARE",
        "PAINT / CHEMICAL",
        "PAPER, PRINTING & PACKAGING",
        "PORTS / AIR PORTS",
        "POWER SECTOR",
        "POWER GENERATION",
        "RESIDENTIAL",
        "STEEL / METAL/TUBE/GLASS",
        "SOLAR",
        "TEXTILE",
        "WATER SAGMENT",
        "OTHER",
    ]
    DEFAULT_PACKING_TYPES = ["Polythene", "Woolen", "Others Special"]
    industries_raw = [*DEFAULT_INDUSTRIES, *industry_rows]
    fabricators_raw: list[str] = []
    packing_raw: list[str] = list(DEFAULT_PACKING_TYPES)
    transport_raw: list[str] = []

    for opt in field_opt_rows:
        val = str(opt.value or opt.label or "").strip()
        if not val:
            continue
        if opt.field_key in ("panel_name", "panel"):
            panels_raw.append(val)
        elif opt.field_key in ("panel_type", "type_of_panel", "ttl"):
            panel_types_raw.append(val)
        elif opt.field_key in ("industry", "type_of_industries", "industry_type"):
            industries_raw.append(val)
        elif opt.field_key in ("fabricator", "fabricator_vendor"):
            fabricators_raw.append(val)
        elif opt.field_key in ("packing", "packing_type"):
            packing_raw.append(val)
        elif opt.field_key in ("transportation", "transport"):
            transport_raw.append(val)
        elif opt.field_key in ("customer", "client_name"):
            customers_raw.append(val)

    for d_map in dept_data_rows:
        if not isinstance(d_map, dict):
            continue
        design_map = d_map.get("design")
        if isinstance(design_map, dict):
            for k in ("FABRICATOR", "Fabricator", "VENDOR", "Vendor"):
                v = str(design_map.get(k) or "").strip()
                if v:
                    fabricators_raw.append(v)
        mkt_map = d_map.get("marketing")
        if isinstance(mkt_map, dict):
            for k in ("Packing", "Packing Type"):
                v = str(mkt_map.get(k) or "").strip()
                if v:
                    packing_raw.append(v)
            for k in ("Transportation", "Transport"):
                v = str(mkt_map.get(k) or "").strip()
                if v:
                    transport_raw.append(v)

    users_rows = (await db.execute(select(User).where(User.is_active.is_(True)).order_by(User.name.asc()))).scalars().all()
    acc_rows = (await db.execute(select(Account).order_by(Account.username.asc()))).scalars().all()

    dept_users: dict[str, set[str]] = {
        "marketing": set(),
        "design": set(),
        "mechanical": set(),
        "purchase": set(),
        "production": set(),
        "qcDispatch": set(),
    }
    all_users_set: set[str] = set()

    def _add_user_to_depts(name_val: str | None, depts_val: list | None):
        clean = str(name_val or "").strip()
        if not clean:
            return
        all_users_set.add(clean)
        for d in (depts_val or []):
            norm = normalize_dept_key(d)
            if norm in ("dispatch", "qc"):
                dept_users["qcDispatch"].add(clean)
                dept_users["production"].add(clean)
            elif norm in dept_users:
                dept_users[norm].add(clean)
                if norm == "production":
                    dept_users["qcDispatch"].add(clean)

    for u in users_rows:
        _add_user_to_depts(u.name, u.departments)
    for a in acc_rows:
        _add_user_to_depts(a.username, a.departments)

    return {
        "customers": _dedupe_sorted(customers_raw),
        "panels": _dedupe_sorted(panels_raw),
        "panelTypes": _dedupe_sorted(panel_types_raw),
        "industries": _dedupe_sorted(industries_raw),
        "fabricators": _dedupe_sorted(fabricators_raw),
        "packingTypes": _dedupe_sorted(packing_raw),
        "transports": _dedupe_sorted(transport_raw),
        "usersByDepartment": {k: sorted(v) for k, v in dept_users.items()},
        "allUsers": sorted(all_users_set),
    }


@router.post("/options/import")
async def import_job_options(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    body = await request.json()
    for c in (body.get("customers") or []):
        await _ensure_client_record(db, c)
    for val in (body.get("panels") or []):
        await _ensure_field_option(db, "panel_name", val)
    for val in (body.get("panelTypes") or []):
        await _ensure_field_option(db, "panel_type", val)
    for val in (body.get("industries") or []):
        await _ensure_field_option(db, "industry", val)
    for val in (body.get("packingTypes") or []):
        await _ensure_field_option(db, "packing_type", val)
    for val in (body.get("transports") or []):
        await _ensure_field_option(db, "transportation", val)
    await db.commit()
    return {"ok": True}


# GET /api/jobs/stats
@router.get("/stats")
async def get_job_stats(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = select(Job)
    res = await db.execute(stmt)
    jobs = res.scalars().all()

    total_jobs = len(jobs)
    departments = ["marketing", "design", "mechanical", "purchase", "production"]
    stats: dict[str, Any] = {
        "overall": {
            "total": total_jobs,
            "completed": sum(1 for j in jobs if (j.department_status or {}).get("dispatch") == "completed"),
            "pending": sum(1 for j in jobs if (j.department_status or {}).get("dispatch") != "completed"),
        }
    }

    for dept in departments:
        d_completed = sum(1 for j in jobs if (j.department_status or {}).get(dept) == "completed")
        stats[dept] = {
            "total": total_jobs,
            "completed": d_completed,
            "pending": total_jobs - d_completed
        }

    return stats

# GET /api/jobs/lookup (Optimized lightweight catalog for New Job template pre-fill)
@router.get("/lookup")
async def get_jobs_lookup(
    search: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserPayload = Depends(get_current_user)
):
    stmt = (
        select(
            Job.id,
            Job.external_id,
            Job.job_no,
            Job.panel_name,
            Job.client_name,
            Job.project_name,
            Job.responsible_engg_name,
            Job.target_department,
            Job.current_department,
            Job.lifecycle_status,
            Job.createdBy,
            Job.visible_to_departments,
            Job.assigned_engineer_id,
            Job.handover_status,
            Job.current_workflow_status,
            Job.department_status
        )
        .order_by(Job.id.desc())
    )

    if search and search.strip():
        q_raw = search.strip().replace("#", "")
        q = f"%{q_raw}%"
        stmt = stmt.where(
            or_(
                Job.job_no.ilike(q),
                Job.panel_name.ilike(q),
                Job.client_name.ilike(q),
                Job.project_name.ilike(q),
                Job.responsible_engg_name.ilike(q)
            )
        )

    res = await db.execute(stmt)
    rows = res.all()

    is_admin = (
        current_user.role in ["admin", "executive"]
        or (current_user.username or "").lower() in ["keval v shah", "keval", "kevalvshah", "admin", "admin2"]
    )
    user_depts = [d.lower() for d in (current_user.departments or [])]
    user_name_lower = (current_user.name or current_user.username or "").strip().lower()
    user_uname_lower = (current_user.username or "").strip().lower()

    # Batch-fetch latest handover sender name and all handed-over departments per job (no N+1)
    latest_sender_map: dict[int, str] = {}
    handed_to_depts_map: dict[int, set[str]] = {}
    job_ids_for_ho = [r.id for r in rows]
    if job_ids_for_ho:
        try:
            ho_stmt = (
                select(JobHandover.job_id, JobHandover.performed_by, JobHandover.to_department)
                .where(JobHandover.job_id.in_(job_ids_for_ho))
                .order_by(JobHandover.handover_at.desc(), JobHandover.id.desc())
            )
            ho_res = await db.execute(ho_stmt)
            for ho_job_id, ho_sender, ho_to_dept in ho_res.all():
                if ho_job_id not in latest_sender_map and ho_sender:
                    latest_sender_map[ho_job_id] = str(ho_sender).strip()
                if ho_to_dept:
                    handed_to_depts_map.setdefault(ho_job_id, set()).add(str(ho_to_dept).strip().lower())
        except Exception:
            pass

    output = []
    for r in rows:
        if not is_admin and "marketing" not in user_depts:
            raw_vis = [d.lower() for d in (r.visible_to_departments or [])]
            tgt = (r.target_department or "").lower()
            cur_d = (r.current_department or "").lower()
            h_status = (getattr(r, "handover_status", None) or "").strip().lower()
            is_actually_handed_over = any(
                tok in h_status for tok in ("submitted", "accepted", "completed", "handed")
            )
            is_design_only = any(d in ("design", "electrical") for d in user_depts) and not any(
                "mech" in d for d in user_depts
            )
            is_mech_only = any("mech" in d for d in user_depts) and not any(
                d in ("design", "electrical") for d in user_depts
            )

            ho_to_set = handed_to_depts_map.get(r.id, set())
            if is_design_only:
                targets_design = (
                    cur_d in ("design", "electrical")
                    or tgt in ("design", "electrical")
                    or "design" in raw_vis
                    or "design" in ho_to_set
                    or "electrical" in ho_to_set
                )
                if not (targets_design and (is_actually_handed_over or bool(ho_to_set))):
                    continue
            elif is_mech_only:
                targets_mech = (
                    cur_d == "mechanical"
                    or tgt == "mechanical"
                    or "mechanical" in raw_vis
                    or "mechanical" in ho_to_set
                )
                if not (targets_mech and (is_actually_handed_over or "mechanical" in ho_to_set)):
                    continue
            else:
                is_assigned = (r.responsible_engg_name or "").strip().lower() == user_name_lower or r.assigned_engineer_id == current_user.id
                is_creator = (r.createdBy or "").strip().lower() == user_uname_lower
                has_dept_access = any(d in raw_vis or d == tgt or d == cur_d for d in user_depts)
                if not (has_dept_access or is_assigned or is_creator):
                    continue

        clean_job_no = (r.job_no or "").replace("#", "").strip()
        sender_name = latest_sender_map.get(r.id, "")
        raw_ds = getattr(r, "department_status", None)
        safe_ds = dict(raw_ds) if isinstance(raw_ds, dict) else {}
        output.append({
            "id": r.external_id or r.id,
            "jobNo": clean_job_no,
            "panelName": r.panel_name or "",
            "clientName": r.client_name or "",
            "projectName": r.project_name or "",
            "responsibleEnggName": r.responsible_engg_name or "",
            "handedOverBy": sender_name,
            "senderName": sender_name,
            "department": r.current_department or r.target_department or "marketing",
            "departmentStatus": safe_ds,
            "status": r.lifecycle_status or "Draft",
            "handoverStatus": getattr(r, "handover_status", None) or "",
        })

    return output

async def _attach_handover_summaries(db: AsyncSession, jobs: list[Job], rows: list[dict]) -> list[dict]:
    if not jobs or not rows:
        return rows
    all_ids: list[int] = []
    job_key_map: dict[int, int] = {}
    for j in jobs:
        all_ids.append(j.id)
        job_key_map[j.id] = j.id
        if j.external_id and j.external_id != j.id:
            all_ids.append(j.external_id)
            job_key_map[j.external_id] = j.id

    stmt = (
        select(JobHandover)
        .where(JobHandover.job_id.in_(all_ids))
        .order_by(desc(JobHandover.handover_at), desc(JobHandover.id))
    )
    res = await db.execute(stmt)
    handovers = list(res.scalars().all())

    by_job: dict[int, list[JobHandover]] = {}
    for h in handovers:
        canon_id = job_key_map.get(h.job_id, h.job_id)
        by_job.setdefault(canon_id, []).append(h)

    for j, row in zip(jobs, rows):
        h_list = by_job.get(j.id, [])
        completed_by_dept: dict[str, dict] = {}
        latest = None
        for idx, h in enumerate(h_list):
            from_d = normalize_dept_key(h.from_department) or (h.from_department or "").strip().lower()
            to_d = normalize_dept_key(h.to_department) or (h.to_department or "").strip().lower()
            entry = {
                "status": "Handover Completed",
                "handedOverBy": h.performed_by or "User",
                "fromDepartment": from_d,
                "toDepartment": to_d,
                "handedOverAt": h.handover_at.isoformat() if h.handover_at else None,
                "responsibleEngineer": h.responsible_engg_name or h.target_assigned_user_name or "",
                "acceptedBy": getattr(h, "accepted_by", None) or "",
                "statusAtHandover": h.status_at_handover or "",
            }
            if idx == 0:
                latest = entry
            if from_d and from_d not in completed_by_dept:
                completed_by_dept[from_d] = entry
        row["handoverSummary"] = {
            "hasHandover": len(h_list) > 0,
            "completedByDepartment": completed_by_dept,
            "latestHandover": latest,
        }
    return rows


async def _attach_delay_summaries(db: AsyncSession, jobs: list[Job], rows: list[dict]) -> list[dict]:
    if not jobs or not rows:
        return rows
    from datetime import date as _date
    from app.models import JobDepartmentSchedule, JobDepartmentDelayEvent

    all_ids: list[int] = []
    job_id_to_idx: dict[int, int] = {}
    for idx, j in enumerate(jobs):
        if j.id is not None:
            all_ids.append(j.id)
            job_id_to_idx[j.id] = idx
        if getattr(j, "external_id", None) is not None:
            all_ids.append(j.external_id)
            job_id_to_idx.setdefault(j.external_id, idx)

    if not all_ids:
        return rows

    today_dt = _date.today()
    sched_res = await db.execute(
        select(JobDepartmentSchedule).where(JobDepartmentSchedule.job_id.in_(all_ids))
    )
    scheds = list(sched_res.scalars().all())

    de_res = await db.execute(
        select(JobDepartmentDelayEvent)
        .where(JobDepartmentDelayEvent.job_id.in_(all_ids))
        .order_by(JobDepartmentDelayEvent.reported_at.desc(), JobDepartmentDelayEvent.id.desc())
    )
    delay_events = list(de_res.scalars().all())

    delay_by_job_idx: dict[int, int] = {}
    notes_by_job_idx: dict[int, str] = {}
    for s in scheds:
        idx = job_id_to_idx.get(s.job_id)
        if idx is None:
            continue
        is_done = str(s.status or "").lower() == "completed" or s.actual_completion_date is not None
        target_dt = s.current_target_date or s.approved_target_date or s.original_target_date
        live_days = max(0, (today_dt - target_dt).days) if (not is_done and target_dt and target_dt < today_dt) else 0
        eff_days = max(live_days, int(s.total_delay_days or 0), int(s.raw_delay_days or 0)) if (not is_done or live_days > 0) else int(s.total_delay_days or 0)
        if eff_days > delay_by_job_idx.get(idx, 0):
            delay_by_job_idx[idx] = eff_days
        if not notes_by_job_idx.get(idx) and getattr(s, "notes", None):
            notes_by_job_idx[idx] = str(s.notes).strip()

    reason_by_job_idx: dict[int, str] = {}
    for ev in delay_events:
        idx = job_id_to_idx.get(ev.job_id)
        if idx is None or idx in reason_by_job_idx:
            continue
        parts = [str(ev.delay_reason_label or "").strip(), str(ev.remarks or "").strip()]
        combined = " — ".join(p for p in parts if p)
        if combined:
            reason_by_job_idx[idx] = combined

    for idx, row in enumerate(rows):
        row["delayDays"] = delay_by_job_idx.get(idx, 0)
        row["latestDelayReason"] = reason_by_job_idx.get(idx) or notes_by_job_idx.get(idx) or ""

    return rows


# GET /api/jobs
@router.get("")
async def list_jobs(
    department: str | None = Query(None),
    user_name: str | None = Query(None, alias="user"),
    client: str | None = Query(None),
    search: str | None = Query(None),
    selectedOnly: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: UserPayload = Depends(get_current_user)
):
    stmt = select(Job).order_by(Job.external_id.desc())
    res = await db.execute(stmt)
    jobs = list(res.scalars().all())

    is_admin = (
        current_user.role in ["admin", "executive"]
        or (current_user.username or "").lower() in ["keval v shah", "keval", "kevalvshah", "admin", "admin2"]
    )
    user_depts = [normalize_dept_key(d) for d in (current_user.departments or []) if d and str(d).strip()]
    user_depts = [d for d in user_depts if d]

    # Department filtering & security isolation
    req_dept = normalize_dept_key(department) if department else None
    effective_dept = req_dept or department
    if not is_admin:
        # Department users are locked strictly to their own authorized department(s)
        # If an explicit department is requested, it must be within user_depts
        target_dept = req_dept if (req_dept and req_dept in user_depts) else (user_depts[0] if user_depts else None)
        effective_dept = target_dept
        user_name_lower = (current_user.name or current_user.username or "").strip().lower()
        user_uname_lower = (current_user.username or "").strip().lower()

        def _is_assigned_engineer(j: Job, dept_k: str | None) -> bool:
            if not user_name_lower:
                return False
            resp_parts = [p.strip().lower() for p in (j.responsible_engg_name or "").split(",") if p.strip()]
            if user_name_lower in resp_parts:
                return True
            eng_map = j.engineers or {}
            if isinstance(eng_map, dict) and dept_k:
                dept_engs = eng_map.get(dept_k) or []
                if isinstance(dept_engs, list) and any(str(e).strip().lower() == user_name_lower for e in dept_engs):
                    return True
            return False

        # Include jobs this user or department already handed over so they never disappear
        handover_job_ids: set[int] = set()
        h_res = await db.execute(select(JobHandover.job_id, JobHandover.performed_by, JobHandover.from_department, JobHandover.to_department))
        for h_jid, h_by, h_from, h_to in h_res.all():
            h_by_l = (h_by or "").strip().lower()
            h_from_n = normalize_dept_key(h_from)
            h_to_n = normalize_dept_key(h_to)
            if (
                (user_name_lower and h_by_l == user_name_lower)
                or (user_uname_lower and h_by_l == user_uname_lower)
                or (target_dept and (h_from_n == target_dept or h_to_n == target_dept))
                or (user_depts and (h_from_n in user_depts or h_to_n in user_depts))
            ):
                handover_job_ids.add(h_jid)

        if target_dept:
            jobs = [
                j for j in jobs
                if target_dept in visible_departments_for_job(j)
                or (getattr(j, "createdBy", "") or "").strip().lower() == user_uname_lower
                or _is_assigned_engineer(j, target_dept)
                or j.assigned_engineer_id == current_user.id
                or j.id in handover_job_ids
                or j.external_id in handover_job_ids
            ]
        elif user_depts:
            jobs = [
                j for j in jobs
                if any(d in visible_departments_for_job(j) for d in user_depts)
                or (getattr(j, "createdBy", "") or "").strip().lower() == user_uname_lower
                or any(_is_assigned_engineer(j, d) for d in user_depts)
                or j.assigned_engineer_id == current_user.id
                or j.id in handover_job_ids
                or j.external_id in handover_job_ids
            ]
    else:
        # Admin / Keval V Shah can filter by any department from dropdown or view all
        if department and department.lower() != "all":
            norm_dept_filter = normalize_dept_key(department)
            jobs = [j for j in jobs if norm_dept_filter in visible_departments_for_job(j)]

    # In-memory or relational filtering
    if client:
        jobs = [j for j in jobs if str(j.client_id) == client or (j.client_name and client.lower() in j.client_name.lower())]

    if user_name:
        needle = user_name.strip().upper()
        filtered = []
        for j in jobs:
            eng_map = j.engineers or {}
            scopes = [effective_dept] if effective_dept else list(eng_map.keys())
            matched = False
            for dept_key in scopes:
                for name in eng_map.get(dept_key, []):
                    if needle in str(name).upper():
                        matched = True
                        break
                if matched:
                    break
            if matched:
                filtered.append(j)
        jobs = filtered

    if search and search.strip():
        q = search.strip().lower()
        q_num = q.replace("job-", "").replace("job", "").replace("#", "").strip()
        jobs = [
            j for j in jobs
            if q in (j.job_no or "").strip().lower()
            or q in (j.job_no or "").replace("#", "").strip().lower()
            or (q_num and q_num in (j.job_no or "").replace("#", "").strip().lower())
            or q in (j.client_name or "").lower()
            or q in (j.project_name or "").lower()
            or q in (j.panel_name or "").lower()
            or q in (j.responsible_engg_name or "").lower()
            or q in (j.lifecycle_status or "").lower()
            or q in (j.target_department or "").lower()
        ]

    if selectedOnly == "true":
        jobs = [j for j in jobs if j.selected]

    rows = [format_job_row(j, effective_dept) for j in jobs]
    rows = await _attach_handover_summaries(db, jobs, rows)
    rows = await _attach_delay_summaries(db, jobs, rows)
    return {"count": len(rows), "jobs": rows}

# GET /api/jobs/marketing-dashboard
@router.get("/marketing-dashboard")
async def get_marketing_dashboard(
    scope: str = Query("all"),
    search: str | None = Query(None),
    status: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    from datetime import datetime, timezone

    stmt = select(Job).order_by(Job.id.desc())
    res = await db.execute(stmt)
    all_jobs = list(res.scalars().all())

    user_role = (user.role or "").lower()
    user_depts = [d.lower() for d in (user.departments or [])]
    is_mkt_lead = user_role in ["mktadmin", "marketing_lead", "admin", "executive"]
    user_name_lower = (user.name or user.username or "").strip().lower()

    # Marketing scope filter
    mkt_jobs = []
    for j in all_jobs:
        vis_depts = [d.lower() for d in (j.visible_to_departments or visible_departments_for_job(j))]
        tgt = (j.target_department or "").lower()
        has_mkt_data = bool((j.fields or {}).get("marketing"))
        is_mkt = "marketing" in vis_depts or tgt == "marketing" or has_mkt_data
        if is_mkt:
            mkt_jobs.append(j)

    if scope == "my":
        scoped_jobs = []
        for j in mkt_jobs:
            is_resp = (j.responsible_engg_name or "").strip().lower() == user_name_lower or j.assigned_engineer_id == user.id
            is_creator = (j.createdBy or "").strip().lower() == (user.username or "").strip().lower()
            if is_resp or is_creator or is_mkt_lead:
                scoped_jobs.append(j)
    else:
        scoped_jobs = mkt_jobs

    now = datetime.now(timezone.utc)
    today_dt = now.date()

    # Pre-calculate overall stats & counts across all scoped marketing jobs
    active_count = 0
    due_soon_count = 0
    overdue_count = 0
    handover_pending_count = 0

    tab_counts = {
        "all": len(scoped_jobs),
        "my_open": 0,
        "in_progress": 0,
        "ready_to_release": 0,
        "awaiting_acceptance": 0,
        "returned": 0,
        "overdue": 0
    }

    for j in scoped_jobs:
        is_completed = (j.lifecycle_status or "").lower() == "completed" or j.actual_end_at is not None or (j.department_status or {}).get("dispatch") == "completed"
        h_status = (j.handover_status or "").lower()
        is_handed_over = "submitted" in h_status or "pending" in h_status or (j.target_department or "").lower() == "design"
        is_returned = "returned" in h_status or bool(j.handover_return_reason)
        is_ready = bool(j.data_given_to_design and str(j.data_given_to_design).strip()) and not is_handed_over and not is_completed

        exp_date_raw = j.stage_due_date or j.planned_end_at
        if not exp_date_raw and j.delivery_date:
            try:
                from datetime import datetime as dt
                exp_date_raw = dt.fromisoformat(str(j.delivery_date)[:10]).replace(tzinfo=timezone.utc)
            except Exception:
                exp_date_raw = None

        is_overdue = False
        if not is_completed and exp_date_raw:
            exp_date = exp_date_raw.date() if hasattr(exp_date_raw, "date") else exp_date_raw
            diff_days = (exp_date - today_dt).days
            if diff_days < 0:
                is_overdue = True
                overdue_count += 1
            elif 0 <= diff_days <= 3:
                due_soon_count += 1

        if not is_completed:
            active_count += 1
            tab_counts["in_progress"] += 1
            h_stat = (j.handover_status or "Draft").lower()
            if "submitted" in h_stat or "pending" in h_stat or h_stat == "draft":
                if (j.target_department or "").lower() in ["design", "planning", ""]:
                    handover_pending_count += 1

        is_my_job = (j.responsible_engg_name or "").strip().lower() == user_name_lower or j.assigned_engineer_id == user.id or (j.createdBy or "").strip().lower() == (user.username or "").strip().lower()
        if is_my_job and not is_completed:
            tab_counts["my_open"] += 1

        if is_ready:
            tab_counts["ready_to_release"] += 1
        if is_handed_over:
            tab_counts["awaiting_acceptance"] += 1
        if is_returned:
            tab_counts["returned"] += 1
        if is_overdue:
            tab_counts["overdue"] += 1

    # Optional search filtering (alphanumeric, case-insensitive across 5 fields)
    if search and search.strip():
        q = search.strip().lower()
        filtered = []
        for j in scoped_jobs:
            clean_no = (j.job_no or "").replace("#", "").strip().lower()
            raw_no = (j.job_no or "").strip().lower()
            matches_job = q in clean_no or q in raw_no
            matches_client = q in (j.client_name or "").lower()
            matches_project = q in (j.project_name or "").lower()
            matches_panel = q in (j.panel_name or "").lower()
            matches_engg = q in (j.responsible_engg_name or "").lower()
            if matches_job or matches_client or matches_project or matches_panel or matches_engg:
                filtered.append(j)
        scoped_jobs = filtered

    # Optional status filtering
    if status and status != "all":
        status_filtered = []
        for j in scoped_jobs:
            is_completed = (j.lifecycle_status or "").lower() == "completed" or j.actual_end_at is not None or (j.department_status or {}).get("dispatch") == "completed"
            h_status = (j.handover_status or "").lower()
            is_handed_over = "submitted" in h_status or "pending" in h_status or (j.target_department or "").lower() == "design"
            is_returned = "returned" in h_status or bool(j.handover_return_reason)
            is_ready = bool(j.data_given_to_design and str(j.data_given_to_design).strip()) and not is_handed_over and not is_completed

            exp_date_raw = j.stage_due_date or j.planned_end_at
            if not exp_date_raw and j.delivery_date:
                try:
                    from datetime import datetime as dt
                    exp_date_raw = dt.fromisoformat(str(j.delivery_date)[:10]).replace(tzinfo=timezone.utc)
                except Exception:
                    exp_date_raw = None
            is_overdue = False
            if not is_completed and exp_date_raw:
                exp_date = exp_date_raw.date() if hasattr(exp_date_raw, "date") else exp_date_raw
                if (exp_date - today_dt).days < 0:
                    is_overdue = True

            is_my_job = (j.responsible_engg_name or "").strip().lower() == user_name_lower or j.assigned_engineer_id == user.id or (j.createdBy or "").strip().lower() == (user.username or "").strip().lower()

            if status == "my_open":
                if is_my_job and not is_completed:
                    status_filtered.append(j)
            elif status == "in_progress":
                if not is_completed:
                    status_filtered.append(j)
            elif status == "ready_to_release":
                if is_ready:
                    status_filtered.append(j)
            elif status == "awaiting_acceptance":
                if is_handed_over:
                    status_filtered.append(j)
            elif status == "returned":
                if is_returned:
                    status_filtered.append(j)
            elif status == "overdue":
                if is_overdue:
                    status_filtered.append(j)
            else:
                status_filtered.append(j)
        scoped_jobs = status_filtered

    formatted_rows = [format_job_row(j, "marketing") for j in scoped_jobs]
    formatted_rows = await _attach_handover_summaries(db, scoped_jobs, formatted_rows)

    act_stmt = select(DepartmentActivity).where(DepartmentActivity.department == "marketing").order_by(DepartmentActivity.id.desc()).limit(15)
    act_res = await db.execute(act_stmt)
    activities = [
        {
            "id": a.id,
            "jobId": a.job_id,
            "action": a.action,
            "updatedBy": a.updated_by,
            "createdAt": a.created_at.isoformat() if a.created_at else None,
            "notes": (a.new_value or {}).get("notes") or ""
        }
        for a in act_res.scalars().all()
    ]

    # Aggregate marketing tasks metrics
    from app.models import MarketingTask
    from sqlalchemy import or_
    mkt_tasks_stmt = select(MarketingTask)
    if scope == "my" and user.id:
        user_name = (user.name or user.username or "").strip().lower()
        mkt_tasks_stmt = mkt_tasks_stmt.where(
            or_(
                MarketingTask.assigned_to_user_id == user.id,
                MarketingTask.created_by_user_id == user.id,
                func.lower(MarketingTask.assigned_to_name) == user_name
            )
        )
    tasks_res = await db.execute(mkt_tasks_stmt)
    all_mkt_tasks = tasks_res.scalars().all()

    my_open_tasks = 0
    tasks_due_today = 0
    tasks_overdue = 0
    task_est_hrs = 0.0
    task_act_hrs = 0.0
    blocked_job_ids = set()

    for t in all_mkt_tasks:
        st = str(getattr(t, "status", "") or "").lower()
        t_est = float(getattr(t, "estimated_effort", 0.0) or 0.0)
        t_act = float(getattr(t, "actual_effort", 0.0) or 0.0)
        t_unit = str(getattr(t, "effort_unit", "hours") or "hours")
        est = t_est if t_unit == "hours" else (t_est / 60.0)
        act = t_act if t_unit == "hours" else (t_act / 60.0)
        task_est_hrs += est
        task_act_hrs += act

        if st not in ["completed", "cancelled"]:
            my_open_tasks += 1
            t_target = getattr(t, "target_date", None)
            if t_target and hasattr(t_target, "isoformat"):
                t_dt = t_target if hasattr(t_target, "year") else None
                if t_dt:
                    diff = (t_dt - today_dt).days
                    if diff == 0:
                        tasks_due_today += 1
                    elif diff < 0:
                        tasks_overdue += 1
            if getattr(t, "is_mandatory_for_readiness", False):
                blocked_job_ids.add(int(getattr(t, "job_id", 0)))

    task_summary = {
        "openTasks": my_open_tasks,
        "dueToday": tasks_due_today,
        "overdue": tasks_overdue,
        "totalEstimatedHours": round(task_est_hrs, 2),
        "totalActualHours": round(task_act_hrs, 2),
        "jobsBlockedByTasksCount": len(blocked_job_ids)
    }

    return {
        "jobs": formatted_rows,
        "count": len(formatted_rows),
        "stats": {
            "activeJobs": active_count,
            "dueSoon": due_soon_count,
            "overdue": overdue_count,
            "designHandoverPending": handover_pending_count
        },
        "taskSummary": task_summary,
        "tabCounts": tab_counts,
        "isLead": is_mkt_lead,
        "recentActivity": activities
    }


PROJECT_MASTER_CONFIG_KEY = "project_masters_v1"


async def _load_project_masters(db: AsyncSession) -> dict[str, dict]:
    res = await db.execute(select(SystemConfig).where(SystemConfig.key == PROJECT_MASTER_CONFIG_KEY))
    cfg = res.scalars().first()
    if cfg and isinstance(cfg.field_defs, dict):
        return dict(cfg.field_defs)
    return {}


async def _save_project_masters(db: AsyncSession, masters: dict[str, dict]) -> None:
    res = await db.execute(select(SystemConfig).where(SystemConfig.key == PROJECT_MASTER_CONFIG_KEY))
    cfg = res.scalars().first()
    if not cfg:
        cfg = SystemConfig(key=PROJECT_MASTER_CONFIG_KEY, departments=[], field_defs=masters)
        db.add(cfg)
    else:
        cfg.field_defs = masters
        flag_modified(cfg, "field_defs")
    await db.commit()


# GET /api/jobs/projects
@router.get("/projects")
async def list_projects(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    masters = await _load_project_masters(db)
    jobs_res = await db.execute(select(Job).order_by(desc(Job.id)))
    all_jobs = list(jobs_res.scalars().all())

    projects_map: dict[str, dict] = {}
    for norm_k, meta in masters.items():
        if isinstance(meta, dict) and meta.get("name"):
            projects_map[norm_k] = {
                "name": meta.get("name", ""),
                "description": meta.get("description", ""),
                "startDate": meta.get("startDate", ""),
                "endDate": meta.get("endDate", ""),
                "status": meta.get("status", "Active"),
                "jobCount": 0,
            }

    for j in all_jobs:
        p_name = (j.project_name or "").strip()
        if not p_name:
            continue
        norm_k = p_name.lower()
        if norm_k not in projects_map:
            projects_map[norm_k] = {
                "name": p_name,
                "description": "",
                "startDate": "",
                "endDate": "",
                "status": "Active",
                "jobCount": 0,
            }
        projects_map[norm_k]["jobCount"] += 1

    return {"projects": sorted(projects_map.values(), key=lambda p: p["name"].lower())}


# POST /api/jobs/projects
@router.post("/projects")
async def upsert_project(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    body = await request.json()
    name = str(body.get("name") or "").strip()
    if not name:
        raise HTTPException(status_code=400, detail="Project Name is required")

    norm_k = name.lower()
    masters = await _load_project_masters(db)
    is_edit = bool(body.get("isEdit"))
    if not is_edit and norm_k in masters:
        raise HTTPException(status_code=409, detail=f"Project '{name}' already exists.")

    masters[norm_k] = {
        "name": name,
        "description": str(body.get("description") or "").strip(),
        "startDate": str(body.get("startDate") or "").strip(),
        "endDate": str(body.get("endDate") or "").strip(),
        "status": str(body.get("status") or "Active").strip() or "Active",
    }
    await _save_project_masters(db, masters)
    return {"ok": True, "project": masters[norm_k]}


# GET /api/jobs/projects/{project_name}/history
def _is_job_dispatched_or_completed(job: Job) -> bool:
    dep_status = getattr(job, "department_status", None) or {}
    if isinstance(dep_status, dict) and str(dep_status.get("dispatch", "")).lower() == "completed":
        return True
    lifecycle = str(getattr(job, "lifecycle_status", "") or "").lower()
    workflow = str(getattr(job, "current_workflow_status", "") or "").lower()
    stage = str(getattr(job, "current_stage", "") or "").lower()
    return (
        lifecycle in ("completed", "dispatched")
        or workflow in ("completed", "dispatched")
        or stage in ("completed", "dispatched")
    )


def _derive_job_status_label(job: Job) -> str:
    if _is_job_dispatched_or_completed(job):
        dep_status = getattr(job, "department_status", None) or {}
        if isinstance(dep_status, dict) and str(dep_status.get("dispatch", "")).lower() == "completed":
            return "Dispatched"
        return "Completed"
    workflow = str(getattr(job, "current_workflow_status", "") or "").strip()
    if workflow and workflow.lower() not in ("draft", "none"):
        return workflow
    lifecycle = str(getattr(job, "lifecycle_status", "") or "").strip()
    if lifecycle and lifecycle.lower() not in ("none",):
        return lifecycle
    return "Active"


@router.get("/projects/{project_name}/history")
async def get_project_job_history(
    project_name: str,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    from urllib.parse import unquote
    clean_name = unquote(project_name or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Project name is required")

    norm_name = clean_name.lower()
    jobs_stmt = (
        select(Job)
        .where(func.lower(func.trim(Job.project_name)) == norm_name)
        .order_by(desc(Job.created_at), desc(Job.id))
    )
    jobs_res = await db.execute(jobs_stmt)
    project_jobs = list(jobs_res.scalars().all())

    # Apply existing department visibility for non-admin users
    is_admin = (user.role or "").lower() in ("admin", "superadmin", "executive") or (user.username or "").lower() == "kevalvshah"
    if not is_admin:
        user_depts = {str(d).lower().strip() for d in (user.departments or []) if d}
        visible_jobs = []
        for j in project_jobs:
            vis = {str(d).lower().strip() for d in (j.visible_to_departments or []) if d}
            if (
                not vis
                or not user_depts
                or bool(vis.intersection(user_depts))
                or (j.createdBy or "").lower() == (user.username or "").lower()
                or (j.current_department or "").lower() in user_depts
            ):
                visible_jobs.append(j)
        project_jobs = visible_jobs

    all_ids: list[int] = []
    for j in project_jobs:
        all_ids.append(j.id)
        if j.external_id and j.external_id != j.id:
            all_ids.append(j.external_id)

    acts_by_job: dict[int, list[DepartmentActivity]] = {}
    if all_ids:
        acts_stmt = (
            select(DepartmentActivity)
            .where(
                DepartmentActivity.job_id.in_(all_ids),
                DepartmentActivity.action.in_(["JOB_CREATED", "JOB_DISPATCHED", "JOB_COMPLETED"])
            )
            .order_by(desc(DepartmentActivity.created_at), desc(DepartmentActivity.id))
        )
        acts_res = await db.execute(acts_stmt)
        for act in acts_res.scalars().all():
            acts_by_job.setdefault(act.job_id, []).append(act)

    masters = await _load_project_masters(db)
    meta = masters.get(norm_name, {}) if isinstance(masters, dict) else {}

    serialized_jobs = []
    addition_history = []
    dispatched_count = 0
    active_count = 0

    for idx, j in enumerate(project_jobs):
        is_latest = idx == 0
        is_dispatched = _is_job_dispatched_or_completed(j)
        if is_dispatched:
            dispatched_count += 1
        else:
            active_count += 1

        job_acts = acts_by_job.get(j.id, []) + acts_by_job.get(j.external_id, [])
        created_act = next((a for a in job_acts if a.action == "JOB_CREATED"), None)
        dispatch_act = next((a for a in job_acts if a.action in ("JOB_DISPATCHED", "JOB_COMPLETED")), None)

        added_at = (
            created_act.created_at.isoformat()
            if created_act and created_act.created_at
            else (j.created_at.isoformat() if j.created_at else None)
        )
        added_by = (
            created_act.updated_by
            if created_act and created_act.updated_by
            else (j.createdBy or "Admin")
        )
        dispatched_at = (
            dispatch_act.created_at.isoformat()
            if dispatch_act and dispatch_act.created_at
            else (j.actual_end_at.isoformat() if is_dispatched and j.actual_end_at else None)
        )
        dispatched_by = (dispatch_act.updated_by if dispatch_act and dispatch_act.updated_by else None)
        status_label = _derive_job_status_label(j)
        category = "dispatched" if is_dispatched else ("new" if is_latest else "active")

        entry = {
            "id": j.external_id,
            "dbId": j.id,
            "jobNo": j.job_no,
            "panelName": j.panel_name or "",
            "qty": str(j.qty or "1"),
            "projectName": j.project_name or clean_name,
            "clientName": j.client_name or "",
            "responsibleEnggName": j.responsible_engg_name or j.assigned_user_name or "",
            "currentDepartment": j.current_department or j.target_department or "marketing",
            "addedBy": added_by,
            "addedAt": added_at,
            "status": status_label,
            "category": category,
            "isLatest": is_latest,
            "isDispatched": is_dispatched,
            "dispatchedAt": dispatched_at,
            "dispatchedBy": dispatched_by,
        }
        serialized_jobs.append(entry)
        addition_history.append({
            "id": f"job-add-{j.id}",
            "jobId": j.external_id,
            "jobNo": j.job_no,
            "panelName": j.panel_name or "",
            "qty": str(j.qty or "1"),
            "clientName": j.client_name or "",
            "responsibleEnggName": j.responsible_engg_name or j.assigned_user_name or "",
            "addedBy": added_by,
            "addedAt": added_at,
            "status": status_label,
            "category": category,
            "isLatest": is_latest,
            "dispatchedAt": dispatched_at,
            "dispatchedBy": dispatched_by,
        })

    client_name = next((j.client_name for j in project_jobs if j.client_name), "")
    project_status = meta.get("status") or ("Completed" if project_jobs and active_count == 0 else "Active")
    latest_job = serialized_jobs[0] if serialized_jobs else None

    return {
        "project": {
            "name": meta.get("name") or (project_jobs[0].project_name if project_jobs else clean_name),
            "clientName": client_name,
            "status": project_status,
        },
        "stats": {
            "totalJobs": len(serialized_jobs),
            "activeJobs": active_count,
            "dispatchedJobs": dispatched_count,
            "latestJobNo": latest_job["jobNo"] if latest_job else None,
            "latestAddedAt": latest_job["addedAt"] if latest_job else None,
        },
        "jobs": serialized_jobs,
        "additionHistory": addition_history,
    }


# POST /api/jobs
@router.post("")
async def create_job(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    body = await request.json()

    raw_job_no = str(body.get("jobNo", "")).strip()
    if raw_job_no:
        dup_stmt = select(Job).where(func.lower(Job.job_no) == raw_job_no.lower())
        existing = (await db.execute(dup_stmt)).scalars().first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"Job #{raw_job_no} already exists in the system (Panel: '{existing.panel_name}'). Please choose a unique Job Number or edit the existing job."
            )

    # Determine next external_id
    max_id_res = await db.execute(select(func.max(Job.external_id)))
    max_id = max_id_res.scalar_one_or_none() or 0
    next_id = max_id + 1

    client_name = body.get("clientName", "")
    raw_client_id = body.get("clientId")
    try:
        client_id = int(raw_client_id) if raw_client_id not in (None, "") else None
    except (TypeError, ValueError):
        client_id = None
    if not client_id and client_name:
        client_id = await _ensure_client_record(db, client_name)

    raw_assigned_eng_id = body.get("assignedEngineerId")
    try:
        candidate_eng_id = int(raw_assigned_eng_id) if raw_assigned_eng_id not in (None, "") else None
    except (TypeError, ValueError):
        candidate_eng_id = None

    assigned_engineer_id = None
    resp_engg_name = str(body.get("responsibleEnggName") or "").strip()
    if candidate_eng_id is not None:
        matched_user = (
            await db.execute(
                select(User).where(or_(User.id == candidate_eng_id, User.external_id == candidate_eng_id))
            )
        ).scalars().first()
        if matched_user:
            assigned_engineer_id = matched_user.id
    if assigned_engineer_id is None and resp_engg_name:
        matched_by_name = (
            await db.execute(select(User).where(func.lower(User.name) == resp_engg_name.lower()))
        ).scalars().first()
        if matched_by_name:
            assigned_engineer_id = matched_by_name.id

    raw_sr_no = body.get("srNo")
    try:
        sr_no = int(raw_sr_no) if raw_sr_no not in (None, "") else next_id
    except (TypeError, ValueError):
        sr_no = next_id

    new_job = Job(
        external_id=next_id,
        client_id=client_id or 1,
        client_name=client_name,
        sr_no=sr_no,
        job_no=raw_job_no or str(next_id),
        panel_name=body.get("panelName", ""),
        project_name=body.get("projectName", ""),
        responsible_engg_name=body.get("responsibleEnggName", ""),
        assigned_engineer_id=assigned_engineer_id,
        handover_status=body.get("handoverStatus", "Draft"),
        handover_checklist=body.get("handoverChecklist", {}),
        attachments=body.get("attachments", []),
        po_no=body.get("poNo") or body.get("po_no") or "",
        po_date=body.get("poDate") or body.get("po_date") or "",
        delivery_period=body.get("deliveryPeriod") or body.get("delivery_period") or "",
        delivery_date=body.get("deliveryDate") or body.get("delivery_date") or "",
        data_given_to_design=body.get("dataGivenToDesign") or body.get("data_given_to_design") or "",
        delivery_address=body.get("deliveryAddress") or body.get("delivery_address") or "",
        contact_person=body.get("contactPerson") or body.get("contact_person") or "",
        type_of_industries=body.get("typeOfIndustries") or body.get("type_of_industries") or "",
        incomer_rating=body.get("incomerRating") or body.get("incomer_rating") or "",
        type_of_panel=body.get("typeOfPanel") or body.get("type_of_panel") or "",
        qty=str(body.get("qty", "1")),
        date=body.get("date", ""),
        ttl=body.get("ttl", ""),
        target_department=body.get("targetDepartment", "marketing"),
        target_position=body.get("targetPosition", ""),
        createdBy=user.name or user.username,
        visible_to_departments=list(set(
            ["marketing", str(body.get("targetDepartment", "marketing") or "marketing").lower().strip()]
            + [d.lower().strip() for d in (user.departments or []) if d and str(d).strip()]
            + [str(d).lower().strip() for d in (body.get("visibleToDepartments") or []) if d and str(d).strip()]
        )),
        selected=False,
        fields={
            **(body.get("fields") or body.get("allDepartmentsData") or {}),
            "complexity": body.get("complexity") or (body.get("fields") or {}).get("complexity") or "medium",
            "priority": body.get("priority") or (body.get("fields") or {}).get("priority") or "normal"
        },
        engineers=body.get("engineers", {}),
        department_status=body.get("departmentStatus", {
            "marketing": "pending",
            "design": "pending",
            "mechanical": "pending",
            "purchase": "pending",
            "production": "pending",
            "dispatch": "pending"
        })
    )

    db.add(new_job)
    try:
        await _persist_job_master_options(
            db,
            client_name=client_name,
            panel_name=body.get("panelName"),
            panel_type=body.get("typeOfPanel") or body.get("type_of_panel"),
            industry=body.get("typeOfIndustries") or body.get("type_of_industries"),
            fields_map=(body.get("fields") or body.get("allDepartmentsData"))
        )
        await db.flush()
    except Exception as flush_exc:
        await db.rollback()
        err_str = str(flush_exc).lower()
        if "unique" in err_str or "duplicate" in err_str or "uq_jobs_job_no_lower" in err_str:
            raise HTTPException(
                status_code=409,
                detail=f"Job #{raw_job_no or new_job.job_no} already exists. Please use a unique Job Number."
            )
        import logging
        logging.getLogger("uvicorn.error").exception("create_job flush failed")
        raise HTTPException(status_code=500, detail=f"Database error while preparing job: {flush_exc}")

    u_dept = (user.departments[0] if user.departments else "marketing").lower()

    # Always record an idempotent JOB_CREATED audit event for every created job
    reservation_id = body.get("reservationId")
    if reservation_id not in (None, ""):
        from app.services.job_number_service import commit_reservation_in_tx
        await commit_reservation_in_tx(
            db=db,
            reservation_id=int(reservation_id),
            job_id=new_job.id,
            job_no=new_job.job_no,
            username=user.username,
        )

    existing_created_stmt = select(DepartmentActivity).where(
        DepartmentActivity.job_id == new_job.id,
        DepartmentActivity.action == "JOB_CREATED"
    )
    existing_created = (await db.execute(existing_created_stmt)).scalars().first()
    if not existing_created:
        job_act = DepartmentActivity(
            job_id=new_job.id,
            department=new_job.target_department or u_dept,
            action="JOB_CREATED",
            new_value={
                "job_no": new_job.job_no,
                "panel_name": new_job.panel_name,
                "qty": str(new_job.qty or "1"),
                "project_name": new_job.project_name,
                "client_name": new_job.client_name,
                "responsible_engineer": new_job.responsible_engg_name or "",
                "status": new_job.lifecycle_status or "Draft",
                "created_by": user.username
            },
            updated_by=user.username
        )
        db.add(job_act)

    # Create and link DepartmentTask if myTask payload is present
    my_task = body.get("myTask") or (body.get("fields") or {}).get("myTask")
    if my_task and isinstance(my_task, dict):
        try:
            est_hours = float(my_task.get("estimatedEffortHours") or 0.0)
        except Exception:
            est_hours = 0.0

        s_date_str = str(my_task.get("taskStartDate") or "").strip()[:10]
        e_date_str = str(my_task.get("taskEndDate") or "").strip()[:10]
        t_date_raw = str(my_task.get("taskTargetCompletionDate") or "").strip()
        t_date_str = t_date_raw[:10]

        from datetime import datetime, date, timezone
        s_date = None
        e_date = None
        t_date = None
        if s_date_str:
            try:
                s_date = datetime.strptime(s_date_str, "%Y-%m-%d").date()
            except Exception:
                pass
        if e_date_str:
            try:
                e_date = datetime.strptime(e_date_str, "%Y-%m-%d").date()
            except Exception:
                pass
        if t_date_str:
            try:
                t_date = datetime.strptime(t_date_str, "%Y-%m-%d").date()
            except Exception:
                pass

        if not s_date:
            s_date = date.today()
        if not e_date:
            e_date = t_date or s_date
        if not t_date:
            t_date = e_date

        # Persist planned start/end and stage due date on the Job record
        if not getattr(new_job, "planned_start_at", None):
            new_job.planned_start_at = datetime(s_date.year, s_date.month, s_date.day, tzinfo=timezone.utc)
        if not getattr(new_job, "planned_end_at", None):
            new_job.planned_end_at = datetime(e_date.year, e_date.month, e_date.day, tzinfo=timezone.utc)
        if not getattr(new_job, "stage_due_date", None):
            new_job.stage_due_date = datetime(e_date.year, e_date.month, e_date.day, tzinfo=timezone.utc)

        verified_account_id = (
            await db.execute(
                select(Account.id).where(
                    or_(
                        Account.id == user.id,
                        func.lower(Account.username) == (user.username or "").strip().lower(),
                    )
                )
            )
        ).scalar_one_or_none()

        dept_task = DepartmentTask(
            job_id=new_job.id,
            department=u_dept,
            task_name=f"{u_dept.title()} Engineering Task",
            description=f"Department task for Job #{new_job.job_no}",
            assigned_user_id=verified_account_id,
            assigned_user_name=user.name or user.username,
            created_by_user_id=verified_account_id,
            created_by_name=user.name or user.username,
            start_date=s_date,
            target_date=e_date,
            estimated_effort_hours=est_hours,
            actual_effort_hours=0.0,
            progress_percentage=0,
            status="Overdue" if e_date < date.today() else "In Progress"
        )
        db.add(dept_task)

        # Ensure a JobDepartmentSchedule exists so overdue & timeline tracking work immediately
        from app.models import JobDepartmentSchedule
        existing_sched = (
            await db.execute(
                select(JobDepartmentSchedule).where(
                    JobDepartmentSchedule.job_id == new_job.id,
                    JobDepartmentSchedule.department == u_dept,
                )
            )
        ).scalar_one_or_none()
        today_dt = date.today()
        overdue_days_cnt = max(0, (today_dt - e_date).days) if e_date < today_dt else 0
        sched_status = "Overdue" if overdue_days_cnt > 0 else "In Progress"
        if existing_sched is None:
            db.add(
                JobDepartmentSchedule(
                    job_id=new_job.id,
                    department=u_dept,
                    planned_start_date=s_date,
                    original_target_date=e_date,
                    calculated_target_date=e_date,
                    approved_target_date=e_date,
                    current_target_date=e_date,
                    actual_start_date=s_date,
                    planned_duration_days=max(1, (e_date - s_date).days + 1),
                    raw_delay_days=overdue_days_cnt,
                    total_delay_days=overdue_days_cnt,
                    status=sched_status,
                )
            )

        # Audit Activity: TASK_CREATED
        act = DepartmentActivity(
            job_id=new_job.id,
            department=u_dept,
            action="TASK_CREATED",
            new_value={
                "task_name": dept_task.task_name,
                "estimated_effort_hours": est_hours,
                "start_date": str(s_date),
                "end_date": str(e_date),
                "target_date": str(e_date),
                "target_week": t_date_raw,
                "overdue_days": overdue_days_cnt,
                "assigned_user": user.name or user.username
            },
            updated_by=user.username
        )
        db.add(act)

        # Store task summary in job.fields["myTask"]
        curr_fields: dict[str, Any] = dict(getattr(new_job, "fields", None) or {})
        curr_fields["myTask"] = {
            "estimatedEffortHours": est_hours,
            "taskStartDate": str(s_date),
            "taskEndDate": str(e_date),
            "taskTargetCompletionDate": t_date_raw or str(e_date)
        }
        setattr(new_job, "fields", curr_fields)
        flag_modified(new_job, "fields")

    try:
        await db.commit()
    except Exception as commit_exc:
        await db.rollback()
        err_str = str(commit_exc).lower()
        if "unique" in err_str or "duplicate" in err_str or "uq_jobs_job_no_lower" in err_str:
            raise HTTPException(
                status_code=409,
                detail=f"Job #{raw_job_no or new_job.job_no} already exists. Please use a unique Job Number."
            )
        import logging
        logging.getLogger("uvicorn.error").exception("create_job commit failed")
        raise HTTPException(status_code=500, detail=f"Database error while saving job: {commit_exc}")
    await db.refresh(new_job)

    # Automatically initialize dynamic department timeline schedules
    try:
        from app.api.v1.planning import initialize_job_timeline_internal
        await initialize_job_timeline_internal(new_job.id, db)
    except Exception as e:
        import logging
        logging.getLogger("uvicorn.error").warning(f"Could not auto-initialize timeline for job {new_job.id}: {e}")

    return format_job_row(new_job)

# POST /api/jobs/select
@router.post("/select")
async def select_job(
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    body = await request.json()
    ids = body.get("ids", [])
    selected = body.get("selected", False)
    if ids:
        target_id = ids[0]
        stmt = select(Job).where(Job.external_id == target_id)
        res = await db.execute(stmt)
        job = res.scalar_one_or_none()
        if job:
            job.selected = selected
            await db.commit()
            return {"id": job.external_id, "selected": job.selected}
    return {"ok": True}

# POST /api/jobs/select-bulk
@router.post("/select-bulk")
async def select_bulk_jobs(
    req: BulkSelectRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = update(Job).where(Job.external_id.in_(req.ids)).values(selected=req.selected)
    res = await db.execute(stmt)
    await db.commit()
    return {"updated": res.rowcount}

# POST /api/jobs/clear-selection
@router.post("/clear-selection")
async def clear_all_selections(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = update(Job).values(selected=False)
    await db.execute(stmt)
    await db.commit()
    return {"ok": True}

def check_user_job_access(job: Job, user: UserPayload) -> bool:
    user_role = (user.role or "").lower()
    if user_role in ["admin", "executive"] or is_keval(user):
        return True
    if user_role in ["mktadmin", "marketing_lead"]:
        return True

    user_name_lower = (user.name or user.username or "").strip().lower()
    user_depts = [normalize_dept_key(d) for d in (user.departments or []) if d and str(d).strip()]
    user_depts = [d for d in user_depts if d]

    # Direct assignments (supports comma-separated multi-owner names & job.engineers)
    if user_name_lower:
        resp_parts = [p.strip().lower() for p in (job.responsible_engg_name or "").split(",") if p.strip()]
        if user_name_lower in resp_parts:
            return True
        eng_map = job.engineers or {}
        if isinstance(eng_map, dict):
            for dept_engs in eng_map.values():
                if isinstance(dept_engs, list) and any(str(e).strip().lower() == user_name_lower for e in dept_engs):
                    return True
    if job.assigned_engineer_id == user.id or job.planning_owner_id == user.id or job.current_worker_id == user.id:
        return True
    if (job.createdBy or "").strip().lower() == (user.username or "").strip().lower():
        return True

    # Department scopes
    vis_depts = [normalize_dept_key(d) for d in (job.visible_to_departments or visible_departments_for_job(job)) if d]
    tgt_dept = normalize_dept_key(job.target_department)

    for dept in user_depts:
        if dept in vis_depts or dept == tgt_dept:
            return True
        if job.fields and job.fields.get(dept):
            return True

    return False

# GET /api/jobs/{id}
@router.get("/{id}")
async def get_job(
    id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = select(Job).where(or_(Job.external_id == id, Job.id == id)).order_by((Job.external_id == id).desc())
    res = await db.execute(stmt)
    job = res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    h_stmt = (
        select(JobHandover)
        .where(JobHandover.job_id.in_([job.id, job.external_id]))
        .order_by(desc(JobHandover.handover_at), desc(JobHandover.id))
    )
    h_res = await db.execute(h_stmt)
    handover_rows = h_res.scalars().all()

    has_access = check_user_job_access(job, user)
    if not has_access:
        user_name_l = (user.name or "").strip().lower()
        user_uname_l = (user.username or "").strip().lower()
        user_depts_set = {normalize_dept_key(d) for d in (user.departments or []) if d and str(d).strip()}
        for h in handover_rows:
            h_by_l = (h.performed_by or "").strip().lower()
            h_from_n = normalize_dept_key(h.from_department)
            h_to_n = normalize_dept_key(h.to_department)
            if (
                (user_name_l and h_by_l == user_name_l)
                or (user_uname_l and h_by_l == user_uname_l)
                or (user_depts_set and (h_from_n in user_depts_set or h_to_n in user_depts_set))
            ):
                has_access = True
                break

    if not has_access:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to view this job record."
        )

    row = format_job_row(job)
    confirmed_depts: dict[str, bool] = {}
    for h in handover_rows:
        h_type = str(getattr(h, "handover_type", None) or "FORWARD").strip().upper()
        h_status = str(getattr(h, "status_at_handover", None) or getattr(h, "status", None) or "").strip().upper()
        from_key = normalize_dept_key(h.from_department)
        if (
            from_key
            and h_type not in {"CLARIFICATION", "RETURN", "RETURNED"}
            and not any(tok in h_status for tok in ("RETURNED", "REJECTED", "CLARIFICATION", "CANCELLED"))
        ):
            confirmed_depts[from_key] = True
    row["handoverConfirmedDepartments"] = confirmed_depts
    marketing_resp = str(getattr(job, "responsible_engg_name", None) or "").strip()
    job_engineers = getattr(job, "engineers", None) or {}
    history = [serialize_handover_row(h, marketing_resp=marketing_resp, job_engineers=job_engineers) for h in handover_rows]
    dept_handovers: dict[str, list[dict]] = {}
    for item in history:
        for dk in {item.get("senderDepartment"), item.get("toDepartment")}:
            if dk:
                dept_handovers.setdefault(dk, []).append(item)
    row["handoverHistory"] = history
    row["departmentHandovers"] = dept_handovers
    row["latestHandover"] = history[0] if history else None
    return row


def serialize_handover_row(
    h: JobHandover,
    marketing_resp: str = "",
    job_engineers: dict[str, Any] | None = None,
) -> dict[str, Any]:
    to_dept = normalize_dept_key(h.to_department)
    from_dept = normalize_dept_key(h.from_department)
    assigned_name = str(h.target_assigned_user_name or "").strip()
    fallback_resp = str(h.responsible_engg_name or "").strip()

    # Never leak Marketing's responsible_engg_name into non-Marketing handovers
    if not assigned_name and fallback_resp:
        if to_dept == "marketing" or not marketing_resp or fallback_resp.lower() != marketing_resp.lower():
            assigned_name = fallback_resp

    # Fall back strictly to destination department assignment on the same job
    if not assigned_name and isinstance(job_engineers, dict) and to_dept:
        dept_engs = job_engineers.get(to_dept)
        if isinstance(dept_engs, list):
            names = [str(x).strip() for x in dept_engs if str(x or "").strip()]
            if to_dept != "marketing" and marketing_resp:
                names = [n for n in names if n.lower() != marketing_resp.lower()]
            assigned_name = ", ".join(names)
        elif isinstance(dept_engs, str) and dept_engs.strip():
            cand = dept_engs.strip()
            if to_dept == "marketing" or not marketing_resp or cand.lower() != marketing_resp.lower():
                assigned_name = cand

    accepted_at = getattr(h, "accepted_at", None)
    return {
        "id": h.id,
        "senderId": h.from_worker_id,
        "senderName": h.performed_by or "",
        "senderDepartment": from_dept,
        "receiverId": h.target_assigned_user_id,
        "assignedToUserId": h.target_assigned_user_id,
        "assignedToUserName": assigned_name,
        "receiverName": assigned_name,
        "toDepartment": to_dept,
        "handoverType": str(getattr(h, "handover_type", None) or "FORWARD").strip().upper(),
        "handoverDate": h.handover_at.isoformat() if h.handover_at else None,
        "acceptanceDate": accepted_at.isoformat() if accepted_at else None,
        "remarks": h.notes or "",
        "status": h.status_at_handover or "Pending Acceptance",
    }

# PATCH /api/jobs/{id}/select
@router.patch("/{id}/select")
async def patch_select_job(
    id: int,
    req: SingleSelectRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = select(Job).where(or_(Job.external_id == id, Job.id == id))
    res = await db.execute(stmt)
    job = res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    setattr(job, "selected", req.selected)
    await db.commit()
    return {"id": job.external_id, "selected": job.selected}

# PATCH /api/jobs/{id}/field
@router.patch("/{id}/field")
async def patch_job_field(
    id: int,
    req: FieldUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = select(Job).where(or_(Job.external_id == id, Job.id == id))
    res = await db.execute(stmt)
    job = res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    def normalize_dept(d: str) -> str:
        s = (d or "").lower()
        if "market" in s: return "marketing"
        if "mech" in s: return "mechanical"
        if "elect" in s or "design" in s: return "design"
        if "purch" in s or "proc" in s: return "purchase"
        if "prod" in s or "qc" in s or "disp" in s: return "production"
        return s

    raw_dept = "marketing" if req.department == "marketing-lock" else req.department
    target_dept = normalize_dept(raw_dept)

    user_dept_keys = {normalize_dept(d) for d in (user.departments or [])}
    is_admin = user.role in ["admin", "executive"] or is_keval(user)

    if (target_dept in ["core", "marketing"]) and not is_admin and "marketing" not in user_dept_keys:
        raise HTTPException(status_code=403, detail="Only admins and marketing can edit core and marketing fields")

    if not is_admin and target_dept not in ["core", "marketing"] and target_dept not in user_dept_keys:
        raise HTTPException(
            status_code=403,
            detail=f"Forbidden: You are not authorized to update fields in the '{target_dept}' department"
        )

    current_fields: dict[str, Any] = dict(getattr(job, "fields", None) or {})
    dept_raw = current_fields.get(raw_dept)
    dept_target = current_fields.get(target_dept)
    dept_source = dept_raw if isinstance(dept_raw, dict) else (dept_target if isinstance(dept_target, dict) else {})
    dept_fields: dict[str, Any] = dict(dept_source)
    prev_field_val = dept_fields.get(req.field)
    dept_fields[req.field] = req.value
    current_fields[raw_dept] = dept_fields
    if raw_dept != target_dept:
        current_fields[target_dept] = dept_fields
    setattr(job, "fields", current_fields)
    flag_modified(job, "fields")

    # If updating core fields, sync directly to PostgreSQL columns in jobs table
    if target_dept in ["core", "marketing"]:
        f_key = req.field.lower().replace(" ", "").replace(".", "").replace("_", "")
        val_str = str(req.value or "").strip()
        field_attr_map = {
            "jobno": "job_no",
            "nameofpanel": "panel_name",
            "panelname": "panel_name",
            "projectname": "project_name",
            "clientname": "client_name",
            "customername": "client_name",
            "responsibleenggname": "responsible_engg_name",
            "responsibleengineer": "responsible_engg_name",
            "responsibleengg": "responsible_engg_name",
            "typeofindustries": "type_of_industries",
            "typeofpanel": "type_of_panel",
            "incomerrating": "incomer_rating",
            "qty": "qty",
            "pono": "po_no",
            "purchaseorder": "po_no",
            "podate": "po_date",
            "purchaseorderdate": "po_date",
            "deliveryperiod": "delivery_period",
            "deliveryperiodasperpo": "delivery_period",
            "deliverydate": "delivery_date",
            "deliverydateasperpo": "delivery_date",
            "datagiventodesign": "data_given_to_design",
            "datagiventodesigndept": "data_given_to_design",
            "deliveryaddress": "delivery_address",
            "contactperson": "contact_person",
            "contactpersonphno": "contact_person",
        }
        target_attr = field_attr_map.get(f_key)
        if target_attr:
            final_val = (val_str or "1") if target_attr == "qty" else val_str
            setattr(job, target_attr, final_val)
        elif f_key in ("projectcomplexity", "complexity"):
            if prev_field_val is None:
                prev_field_val = current_fields.get("complexity")
            current_fields["complexity"] = val_str
            mkt_fields = dict(current_fields.get("marketing") or {})
            mkt_fields["Project Complexity"] = val_str
            current_fields["marketing"] = mkt_fields
            setattr(job, "fields", current_fields)
            flag_modified(job, "fields")

    if str(prev_field_val or "").strip() != str(req.value or "").strip():
        db.add(DepartmentActivity(
            job_id=job.id,
            department=target_dept,
            action="FIELD_UPDATED",
            old_value={"field": req.field, "value": prev_field_val},
            new_value={"field": req.field, "value": req.value, "note": f"{req.field}: {req.value or '—'}"},
            updated_by=user.name or user.username,
        ))

    if req.field in ("panelName", "panel_name", "Name of Panel"):
        await _ensure_field_option(db, "panel_name", str(req.value or ""))
    elif req.field in ("clientName", "client_name", "Customer Name"):
        await _ensure_client_record(db, str(req.value or ""))
    elif req.field in ("typeOfPanel", "type_of_panel"):
        await _ensure_field_option(db, "panel_type", str(req.value or ""))
    elif req.field in ("typeOfIndustries", "type_of_industries", "Type of Industries"):
        await _ensure_field_option(db, "industry", str(req.value or ""))
    elif req.field in ("Packing", "Packing Type"):
        await _ensure_field_option(db, "packing_type", str(req.value or ""))
    elif req.field in ("Transportation", "Transport"):
        await _ensure_field_option(db, "transportation", str(req.value or ""))

    await db.commit()
    await db.refresh(job)
    return {"ok": True}

# PATCH /api/jobs/{id}/status
@router.patch("/{id}/status")
async def patch_job_status(
    id: int,
    req: StatusUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    if req.status not in ["pending", "completed"]:
        raise HTTPException(status_code=400, detail="Invalid status")

    stmt = select(Job).where(or_(Job.external_id == id, Job.id == id))
    res = await db.execute(stmt)
    job = res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    current_status: dict[str, Any] = dict(getattr(job, "department_status", None) or {})
    old_dept_status = current_status.get(req.department)
    current_status[req.department] = req.status
    setattr(job, "department_status", current_status)
    flag_modified(job, "department_status")

    # Record idempotent Dispatch activity when Dispatch stage is completed
    if req.department.lower() == "dispatch" and req.status == "completed" and old_dept_status != "completed":
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc)
        if not job.actual_end_at:
            job.actual_end_at = now
        existing_dispatch = (await db.execute(
            select(DepartmentActivity).where(
                DepartmentActivity.job_id == job.id,
                DepartmentActivity.action == "JOB_DISPATCHED"
            )
        )).scalars().first()
        if not existing_dispatch:
            db.add(DepartmentActivity(
                job_id=job.id,
                department="dispatch",
                action="JOB_DISPATCHED",
                old_value={"dispatch_status": old_dept_status or "pending"},
                new_value={
                    "dispatch_status": "completed",
                    "status": "Dispatched",
                    "job_no": job.job_no,
                    "notes": "Job marked as Dispatched"
                },
                updated_by=user.username
            ))

    await db.commit()
    return {"ok": True}

# DELETE /api/jobs/{id}
@router.delete("/{id}")
async def delete_job(
    id: int,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    if not is_keval_user(user):
        raise HTTPException(status_code=403, detail="Only Keval V Shah can delete jobs")

    job_res = await db.execute(select(Job).where(or_(Job.external_id == id, Job.id == id)))
    job = job_res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    from app.models import (
        JobDelayRecord,
        JobAssignmentHistory,
        JobTargetDateRevision,
        JobExecutionSession,
        JobProgressHistory,
        DepartmentAssignment,
        DepartmentActivity,
        MarketingTask,
        JobDocument,
        JobDepartmentSchedule,
        DepartmentExtensionRequest,
        JobDepartmentDelayEvent,
        JobDepartmentScheduleRevision,
    )
    job_ids = [job.id] + ([job.external_id] if job.external_id is not None else [])
    for model_cls in (
        JobDelayRecord,
        JobAssignmentHistory,
        JobTargetDateRevision,
        JobHandover,
        JobExecutionSession,
        JobProgressHistory,
        DepartmentAssignment,
        DepartmentActivity,
        MarketingTask,
        DepartmentTask,
        JobDocument,
        JobDepartmentSchedule,
        DepartmentExtensionRequest,
        JobDepartmentDelayEvent,
        JobDepartmentScheduleRevision,
    ):
        await db.execute(delete(model_cls).where(model_cls.job_id.in_(job_ids)))

    # Permanently retire any committed job number reservation so it is NEVER reused
    from datetime import datetime, timezone
    from app.models import JobNumberReservation
    res_stmt = select(JobNumberReservation).where(JobNumberReservation.job_id == job.id)
    for res_row in (await db.execute(res_stmt)).scalars().all():
        res_row.status = "CANCELLED"
        res_row.job_id = None
        res_row.cancelled_at = datetime.now(timezone.utc)

    await db.execute(delete(Job).where(Job.id == job.id))
    await db.commit()
    return {"ok": True}
