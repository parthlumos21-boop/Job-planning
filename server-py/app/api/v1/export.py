import io
import re
from datetime import datetime, date
from typing import TypedDict, Any, cast
from fastapi import APIRouter, Depends, Query, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import openpyxl
from openpyxl.worksheet.worksheet import Worksheet
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from app.db.session import get_db
from app.api.deps import get_current_user
from app.models import Job, JobDepartmentSchedule, JobDepartmentDelayEvent
from app.schemas import UserPayload

router = APIRouter(prefix="/export", tags=["Export"])

BRAND_RED = "C8102E"
SLATE_BORDER = Border(
    left=Side(style="thin", color="E2E8F0"),
    right=Side(style="thin", color="E2E8F0"),
    top=Side(style="thin", color="E2E8F0"),
    bottom=Side(style="thin", color="E2E8F0"),
)
ZEBRA_FILL = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
WHITE_FILL = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
SUBHEADER_FILL = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")

STATUS_STYLES = {
    "completed": (PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid"), Font(name="Calibri", size=10, bold=True, color="166534")),
    "in_progress": (PatternFill(start_color="DBEAFE", end_color="DBEAFE", fill_type="solid"), Font(name="Calibri", size=10, bold=True, color="1E40AF")),
    "in progress": (PatternFill(start_color="DBEAFE", end_color="DBEAFE", fill_type="solid"), Font(name="Calibri", size=10, bold=True, color="1E40AF")),
    "pending": (PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"), Font(name="Calibri", size=10, bold=True, color="92400E")),
    "overdue": (PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"), Font(name="Calibri", size=10, bold=True, color="991B1B")),
}


class DeptExportConfig(TypedDict):
    key: str
    title: str
    color: str
    headers: list[str]


def _clean_job_no(raw: str | None) -> str:
    s = str(raw or "").strip()
    return re.sub(r"_mk[a-z0-9]+$", "", s, flags=re.IGNORECASE)


def _fmt_date(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, (date, datetime)):
        return val.strftime("%d-%m-%Y")
    s = str(val).strip()
    if not s:
        return ""
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
    return s


def get_field_val(fields: dict | None, *candidate_keys) -> str:
    """Helper to safely extract field values matching exact or normalized keys."""
    if not fields or not isinstance(fields, dict):
        return ""
    for k in candidate_keys:
        if k in fields and fields[k] is not None and str(fields[k]).strip() != "":
            return str(fields[k])
    norm_map = {
        "".join(ch for ch in str(k).lower() if ch.isalnum()): str(v)
        for k, v in fields.items()
        if v is not None and str(v).strip() != ""
    }
    for k in candidate_keys:
        norm_key = "".join(ch for ch in str(k).lower() if ch.isalnum())
        if norm_key in norm_map:
            return norm_map[norm_key]
    return ""


def _style_banner(ws: Worksheet, max_col: int, title: str, subtitle: str, fill_hex: str) -> None:
    end_col = get_column_letter(max(max_col, 1))
    ws.merge_cells(f"A1:{end_col}1")
    ws.merge_cells(f"A2:{end_col}2")

    title_cell = ws["A1"]
    title_cell.value = title
    title_cell.font = Font(name="Calibri", size=13, bold=True, color="FFFFFF")
    title_cell.fill = PatternFill(start_color=fill_hex, end_color=fill_hex, fill_type="solid")
    title_cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[1].height = 28

    sub_cell = ws["A2"]
    sub_cell.value = subtitle
    sub_cell.font = Font(name="Calibri", size=9.5, italic=True, color="475569")
    sub_cell.fill = SUBHEADER_FILL
    sub_cell.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 20


def _style_table_header(ws: Worksheet, row_num: int, num_cols: int, fill_hex: str) -> None:
    ws.row_dimensions[row_num].height = 26
    fill = PatternFill(start_color=fill_hex, end_color=fill_hex, fill_type="solid")
    font = Font(name="Calibri", size=10.5, bold=True, color="FFFFFF")
    align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for col_idx in range(1, num_cols + 1):
        cell = ws.cell(row=row_num, column=col_idx)
        cell.font = font
        cell.fill = fill
        cell.alignment = align
        cell.border = SLATE_BORDER


def _apply_status_style(cell: Any, status_text: str) -> None:
    key = str(status_text or "").strip().lower()
    if key in STATUS_STYLES:
        fill, font = STATUS_STYLES[key]
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center")


def _finalize_sheet(ws: Worksheet, min_width: int = 12, max_width: int = 38) -> None:
    for col in ws.columns:
        if not col:
            continue
        col_idx = col[0].column
        if col_idx is None:
            continue
        max_len = 0
        for cell in col:
            if cell.row in (1, 2):
                continue
            val = str(cell.value or "")
            max_len = max(max_len, len(val))
        col_letter = get_column_letter(col_idx)
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, min_width), max_width)

    ws.views.sheetView[0].showGridLines = True
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0


DEPT_CONFIGS: list[DeptExportConfig] = [
    {
        "key": "marketing",
        "title": "Marketing Register",
        "color": "0B5CAD",
        "headers": [
            "Sr. No.", "Job No.", "Customer", "Name of Panel", "Qty.", "Type of Industries",
            "Project Name", "Incomer Rating", "Type of Panel", "Responsible Engg. Name",
            "Purchase Order", "Purchase Order Date", "Delivery Period as per P.O.",
            "Delivery Date as per P.O.", "Data Given To Design Dept.", "Delivery Address",
            "Contact Person & Ph. No.", "Transportation", "Packing", "Inspection Call Date", "Status"
        ]
    },
    {
        "key": "design",
        "title": "Electrical Design Register",
        "color": "1E8449",
        "headers": [
            "Sr. No.", "Job No.", "Name of Panel", "Qty.", "Client Name",
            "Planned Date", "Drawing Submission Date", "Drawing Submission Engineer Name",
            "Rev R0 GA START DATE", "Rev R0 GA END DATE", "Rev R0 GA Engineer",
            "Rev R0 SLD START DATE", "Rev R0 SLD END DATE", "Rev R0 SLD Engineer",
            "Rev R0 BOQ START DATE", "Rev R0 BOQ END DATE", "Rev R0 BOQ Engineer",
            "Rev R0 CONTROL START DATE", "Rev R0 CONTROL END DATE", "Rev R0 CONTROL Engineer",
            "Rev R0 PDF Date", "Rev R0 PDF Engineer", "CLIENT SUBMISSION DATE R0",
            "Rev R1 GA START DATE", "Rev R1 GA END DATE", "Rev R1 GA Engineer",
            "Rev R1 SLD START DATE", "Rev R1 SLD END DATE", "Rev R1 SLD Engineer",
            "Rev R1 BOQ START DATE", "Rev R1 BOQ END DATE", "Rev R1 BOQ Engineer",
            "Rev R1 CONTROL START DATE", "Rev R1 CONTROL END DATE", "Rev R1 CONTROL Engineer",
            "Rev R1 PDF Date", "Rev R1 PDF Engineer", "CLIENT SUBMISSION DATE R1",
            "Rev R2 GA START DATE", "Rev R2 GA END DATE", "Rev R2 GA Engineer",
            "Rev R2 SLD START DATE", "Rev R2 SLD END DATE", "Rev R2 SLD Engineer",
            "Rev R2 BOQ START DATE", "Rev R2 BOQ END DATE", "Rev R2 BOQ Engineer",
            "Rev R2 CONTROL START DATE", "Rev R2 CONTROL END DATE", "Rev R2 CONTROL Engineer",
            "Rev R2 PDF Date", "Rev R2 PDF Engineer", "CLIENT SUBMISSION DATE R2",
            "Final Approved Drawings Received Date", "BOM Released To Purchase",
            "SO No. of ERP System", "BOM Prepare Engnieer Name", "Status"
        ]
    },
    {
        "key": "purchase",
        "title": "Purchase Register",
        "color": "B7950B",
        "headers": [
            "Sr. No.", "Job No.", "Name of Panel", "Qty.", "Client Name",
            "Switchgear PO Number", "Switchgear Date", "Misc PO Number", "Misc Date", "Status"
        ]
    },
    {
        "key": "mechanical",
        "title": "Mechanical Register",
        "color": "7D3C98",
        "headers": [
            "Sr. No.", "Job No.", "Name of Panel", "Qty.", "Client Name",
            "Drafting File Handover Date", "DFT Prepare Engineer", "Release to programme",
            "Programmer Engineer Name", "Programme Start date", "Programme End date",
            "Programming release to", "Puching & Laser Start", "Puching & Laser End",
            "Drawing start Date", "Drawing Complete Date", "Drawign Prepare",
            "Door Details Sent Date", "Door Details Prepare Engineer Name", "Door and Service Plate",
            "Bending start date", "Bending complete", "Name of Fabricator",
            "Welding start date", "Welding complete", "Name of Fabrication Engineer",
            "Release to Painting", "Recived to painting", "Name of painter",
            "Panel Assembly Start", "Panel Assembly Complete", "Name of Assembler",
            "Painting and Asembley Responsible Job engg. Name",
            "Fabrication Release Date", "Swati / Oursource Fabricator Name",
            "Fabrication Prepare Engnieer Name", "EXECUTION FILE DATE",
            "EXECUTION (PDF) PREPARED ENGINEER", "AS BUILT SUBMISSION DATE",
            "AS BUILT PREPARED BY ENGINEER (PRODUCTION)",
            "AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)",
            "Status"
        ]
    },
    {
        "key": "production",
        "title": "Production & QC Register",
        "color": "C0392B",
        "headers": [
            "Sr. No.", "Job No.", "Name of Panel", "Qty.", "Client Name",
            "Responsible Job Engineer", "Busbar Work Start Date", "Busbar Work Complete Date",
            "Responsible Fitter", "Wiring Start Date", "Wiring Complete Date",
            "Responsible Wireman", "Testing Start Date", "Testing Complete Date",
            "Testing Done By Engineer", "Actual Inspection Date",
            "Compliance / Dispatch Clearance Date", "Status"
        ]
    },
    {
        "key": "dispatch",
        "title": "Dispatch Register",
        "color": "117864",
        "headers": [
            "Sr. No.", "Job No.", "Name of Panel", "Qty.", "Client Name",
            "Packing Start Date", "Packing Complete Date",
            "Name of Responsible Person Checked Before Packing", "Dispatch Date", "Status"
        ]
    }
]


def _build_executive_summary_sheet(
    wb: openpyxl.Workbook,
    jobs: list[Job],
    overdue_by_dept: dict[str, set[int]],
    delay_by_job: dict[int, tuple[int, str]],
    exported_by: str,
    generated_at: str,
) -> None:
    ws = cast(Worksheet, wb.create_sheet(title="Executive Summary"))
    summary_headers = [
        "Department", "Total Jobs", "Completed", "In Progress", "Pending", "Overdue", "Progress %"
    ]
    master_headers = [
        "Sr. No.", "Job No.", "Project Name", "Customer", "Panel Name", "Qty.",
        "Current Department", "Creator / Engineer", "Workflow Status",
        "Delivery Date", "Delay (Days)", "Latest Delay Reason"
    ]
    max_col = len(master_headers)

    _style_banner(
        ws,
        max_col=max_col,
        title="SWATI SWITCHGEARS — ALL DEPARTMENTS JOB PLANNING REPORT",
        subtitle=f"Generated on {generated_at}  |  Exported By: {exported_by}  |  Total Unique Jobs: {len(jobs)}",
        fill_hex=BRAND_RED,
    )

    # Section A Title
    ws.row_dimensions[3].height = 10
    ws.merge_cells("A4:G4")
    sec_a = ws["A4"]
    sec_a.value = "All Department Job Planning Summary"
    sec_a.font = Font(name="Calibri", size=11, bold=True, color=BRAND_RED)
    sec_a.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[4].height = 22

    for c_idx, h in enumerate(summary_headers, start=1):
        ws.cell(row=5, column=c_idx, value=h)
    _style_table_header(ws, row_num=5, num_cols=len(summary_headers), fill_hex=BRAND_RED)

    dept_labels = [
        ("marketing", "Marketing"),
        ("design", "Design – Electrical"),
        ("mechanical", "Design – Mechanical"),
        ("purchase", "Purchase"),
        ("production", "Production & QC"),
        ("dispatch", "Dispatch"),
    ]

    sum_row = 6
    grand_total = grand_done = grand_prog = grand_pend = grand_over = 0
    for idx, (dkey, dlabel) in enumerate(dept_labels):
        total = completed = in_prog = 0
        for j in jobs:
            ds = dict(j.department_status) if isinstance(j.department_status, dict) else {}
            cur = str(j.current_department or "").strip().lower()
            tgt = str(j.target_department or "").strip().lower()
            vis = [str(v).strip().lower() for v in (j.visible_to_departments or [])]
            lc = str(j.lifecycle_status or "").strip().lower()
            st = str(ds.get(dkey, "")).strip().lower()

            belongs = (
                st in ("completed", "in_progress")
                or cur == dkey
                or tgt == dkey
                or dkey in vis
                or (dkey == "marketing" and st != "completed")
                or (dkey == "dispatch" and lc == "completed")
            )
            if not belongs:
                continue
            total += 1
            if st == "completed" or (dkey == "dispatch" and lc == "completed"):
                completed += 1
            elif st == "in_progress":
                in_prog += 1

        pending = max(0, total - completed - in_prog)
        overdue = len(overdue_by_dept.get(dkey, set()))
        pct = round((completed / total) * 100) if total > 0 else 0

        grand_total += total
        grand_done += completed
        grand_prog += in_prog
        grand_pend += pending
        grand_over += overdue

        row_vals = [dlabel, total, completed, in_prog, pending, overdue, f"{pct}%"]
        fill = ZEBRA_FILL if idx % 2 == 1 else WHITE_FILL
        ws.row_dimensions[sum_row].height = 20
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=sum_row, column=c_idx, value=val)
            cell.font = Font(name="Calibri", size=10, bold=(c_idx in (1, 6) and (c_idx == 1 or overdue > 0)), color=BRAND_RED if (c_idx == 6 and overdue > 0) else "1E293B")
            cell.fill = fill
            cell.border = SLATE_BORDER
            cell.alignment = Alignment(horizontal="left" if c_idx == 1 else "center", vertical="center")
        sum_row += 1

    # Summary Total Row
    avg_pct = round((grand_done / grand_total) * 100) if grand_total > 0 else 0
    ws.row_dimensions[sum_row].height = 22
    for c_idx, val in enumerate(["Total Across Stages", grand_total, grand_done, grand_prog, grand_pend, grand_over, f"{avg_pct}%"], start=1):
        cell = ws.cell(row=sum_row, column=c_idx, value=val)
        cell.font = Font(name="Calibri", size=10, bold=True, color="0F172A")
        cell.fill = SUBHEADER_FILL
        cell.border = SLATE_BORDER
        cell.alignment = Alignment(horizontal="left" if c_idx == 1 else "center", vertical="center")

    # Section B: Master Job Register
    sec_b_row = sum_row + 2
    ws.merge_cells(f"A{sec_b_row}:{get_column_letter(max_col)}{sec_b_row}")
    sec_b = ws.cell(row=sec_b_row, column=1, value="Master Job Register (All Jobs)")
    sec_b.font = Font(name="Calibri", size=11, bold=True, color=BRAND_RED)
    sec_b.alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[sec_b_row].height = 22

    header_row = sec_b_row + 1
    for c_idx, h in enumerate(master_headers, start=1):
        ws.cell(row=header_row, column=c_idx, value=h)
    _style_table_header(ws, row_num=header_row, num_cols=len(master_headers), fill_hex=BRAND_RED)

    for idx, j in enumerate(jobs, start=1):
        r = header_row + idx
        delay_days, delay_reason = delay_by_job.get(j.id, (0, ""))
        creator_eng = getattr(j, "createdBy", None) or getattr(j, "created_by", None) or j.responsible_engg_name or j.assigned_user_name or ""
        cur_dept = str(j.current_department or "marketing").strip().capitalize()
        wf_status = j.current_workflow_status or j.handover_status or j.lifecycle_status or "Active"
        row_vals = [
            idx,
            _clean_job_no(j.job_no),
            j.project_name or "",
            j.client_name or "",
            j.panel_name or "",
            j.qty or "1",
            cur_dept,
            creator_eng,
            wf_status,
            _fmt_date(j.delivery_date),
            delay_days if delay_days > 0 else 0,
            delay_reason or "",
        ]
        fill = ZEBRA_FILL if idx % 2 == 0 else WHITE_FILL
        ws.row_dimensions[r].height = 20
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws.cell(row=r, column=c_idx, value=val)
            cell.font = Font(name="Calibri", size=10, bold=(c_idx == 2), color=BRAND_RED if (c_idx == 11 and delay_days > 0) else "1E293B")
            cell.fill = fill
            cell.border = SLATE_BORDER
            cell.alignment = Alignment(
                horizontal="center" if c_idx in (1, 6, 10, 11) else "left",
                vertical="center",
                wrap_text=True,
            )

    ws.freeze_panes = f"A{header_row + 1}"
    ws.auto_filter.ref = f"A{header_row}:{get_column_letter(len(master_headers))}{header_row + max(len(jobs), 1)}"
    _finalize_sheet(ws, min_width=11, max_width=36)


@router.get("", response_description="Export department jobs to Excel")
@router.get("/xlsx", response_description="Export department jobs to Excel")
async def export_excel(
    department: str | None = Query(None),
    selectedOnly: str | None = Query(None),
    ids: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    if department == "marketing":
        user_name = (user.username or user.name or "").strip().lower()
        if user_name != "keval v shah" and (user.role or "").lower() not in ["admin", "superadmin", "executive"]:
            raise HTTPException(
                status_code=403,
                detail="Marketing report export is exclusively accessible to Keval V Shah."
            )

    stmt = select(Job).order_by(Job.external_id.asc())

    if ids:
        id_list = []
        for x in ids.split(","):
            try:
                id_list.append(int(x.strip()))
            except ValueError:
                pass
        if id_list:
            stmt = stmt.where(Job.external_id.in_(id_list))

    if selectedOnly == "true":
        stmt = stmt.where(Job.selected.is_(True))

    res = await db.execute(stmt)
    jobs = list(res.scalars().all())

    # Load schedules & delay events for overdue/delay metrics
    sched_res = await db.execute(select(JobDepartmentSchedule).order_by(JobDepartmentSchedule.id.desc()))
    schedules = list(sched_res.scalars().all())
    de_res = await db.execute(
        select(JobDepartmentDelayEvent).order_by(
            JobDepartmentDelayEvent.reported_at.desc(),
            JobDepartmentDelayEvent.id.desc(),
        )
    )
    delay_events = list(de_res.scalars().all())
    delays_by_sched: dict[int, JobDepartmentDelayEvent] = {}
    for ev in delay_events:
        if ev.schedule_id not in delays_by_sched:
            delays_by_sched[ev.schedule_id] = ev

    today = date.today()
    overdue_by_dept: dict[str, set[int]] = {}
    delay_by_job: dict[int, tuple[int, str]] = {}
    for s in schedules:
        is_done = (s.status == "Completed") or (s.actual_completion_date is not None)
        d_days = 0
        if not is_done and s.original_target_date and s.original_target_date < today:
            d_days = (today - s.original_target_date).days
        d_key = str(s.department or "").strip().lower()
        if d_days > 0 and d_key:
            overdue_by_dept.setdefault(d_key, set()).add(s.job_id)

        ev = delays_by_sched.get(s.id)
        reason = ""
        if ev:
            if ev.delay_reason_label == "Other" and getattr(ev, "custom_reason", None):
                reason = str(ev.custom_reason).strip()
            else:
                reason = str(ev.delay_reason_label or "").strip()

        prev_days, prev_reason = delay_by_job.get(s.job_id, (0, ""))
        if d_days > prev_days or (reason and not prev_reason):
            delay_by_job[s.job_id] = (max(d_days, prev_days), reason or prev_reason)

    wb = openpyxl.Workbook()
    if wb.active is not None:
        wb.remove(wb.active)

    exported_by = user.name or user.username or "Admin"
    generated_at = datetime.now().strftime("%d-%m-%Y %H:%M")

    if not department:
        _build_executive_summary_sheet(
            wb=wb,
            jobs=jobs,
            overdue_by_dept=overdue_by_dept,
            delay_by_job=delay_by_job,
            exported_by=exported_by,
            generated_at=generated_at,
        )

    depts_to_export = [d for d in DEPT_CONFIGS if not department or d["key"] == department]
    if not depts_to_export:
        depts_to_export = DEPT_CONFIGS

    for cfg in depts_to_export:
        ws = cast(Worksheet, wb.create_sheet(title=cfg["title"][:31]))
        headers = cfg["headers"]
        fill_color = cfg["color"]
        dept_key = cfg["key"]

        _style_banner(
            ws,
            max_col=len(headers),
            title=f"SWATI SWITCHGEARS — {cfg['title'].upper()}",
            subtitle=f"Generated on {generated_at}  |  Exported By: {exported_by}  |  Records: {len(jobs)}",
            fill_hex=fill_color,
        )

        # Write Header at Row 3
        for col_idx, h in enumerate(headers, start=1):
            ws.cell(row=3, column=col_idx, value=h)
        _style_table_header(ws, row_num=3, num_cols=len(headers), fill_hex=fill_color)

        # Write Data Rows starting at Row 4
        for row_idx, j in enumerate(jobs, start=1):
            raw_fields = getattr(j, "fields", None)
            fields_all: dict[str, Any] = dict(raw_fields) if isinstance(raw_fields, dict) else {}
            raw_dept = fields_all.get(dept_key)
            df: dict[str, Any] = dict(raw_dept) if isinstance(raw_dept, dict) else {}
            dept_fields: dict[str, Any] = {**fields_all, **df}

            raw_mkt = fields_all.get("marketing")
            mkt_df: dict[str, Any] = dict(raw_mkt) if isinstance(raw_mkt, dict) else {}
            mkt_fields: dict[str, Any] = {**fields_all, **mkt_df}

            raw_status = getattr(j, "department_status", None)
            status_map: dict[str, Any] = dict(raw_status) if isinstance(raw_status, dict) else {}
            status_val = status_map.get(dept_key, "pending")
            status_text = status_val.replace("_", " ").title() if isinstance(status_val, str) else "Pending"

            job_no_clean = _clean_job_no(j.job_no)

            if dept_key == "marketing":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.client_name or "",
                    j.panel_name or "",
                    j.qty or "1",
                    j.type_of_industries or get_field_val(mkt_fields, "Type of Industries"),
                    j.project_name or "",
                    j.incomer_rating or get_field_val(mkt_fields, "Incomer Rating"),
                    j.type_of_panel or get_field_val(mkt_fields, "Type of Panel"),
                    j.responsible_engg_name or get_field_val(mkt_fields, "Responsible Engg. Name", "Responsible Engg Name"),
                    j.po_no or get_field_val(mkt_fields, "Purchase Order", "poNo"),
                    _fmt_date(j.po_date or get_field_val(mkt_fields, "Purchase Order Date", "poDate")),
                    j.delivery_period or get_field_val(mkt_fields, "Delivery Period as per P.O.", "deliveryPeriod"),
                    _fmt_date(j.delivery_date or get_field_val(mkt_fields, "Delivery Date as per P.O.", "deliveryDate")),
                    _fmt_date(j.data_given_to_design or get_field_val(mkt_fields, "Data Given To Design Dept.", "Data Given To Design")),
                    j.delivery_address or get_field_val(mkt_fields, "Delivery Address"),
                    j.contact_person or get_field_val(mkt_fields, "Contact Person & Ph. No.", "Contact Number"),
                    get_field_val(dept_fields, "Transportation"),
                    get_field_val(dept_fields, "Packing"),
                    _fmt_date(get_field_val(dept_fields, "Inspection Call date", "Inspection Call Date", "Inspection Call")),
                    status_text,
                ]

            elif dept_key == "design":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    _fmt_date(get_field_val(dept_fields, "Design Planned Date", "Planned Date")),
                    _fmt_date(get_field_val(dept_fields, "Drawing Submission Date")),
                    get_field_val(dept_fields, "Drawing Submission Engineer Name"),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 GA START DATE", "Rev R0 GA Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 GA END DATE", "Rev R0 GA End Date")),
                    get_field_val(dept_fields, "Rev R0 GA Name of Peson", "Rev R0 GA Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 SLD START DATE", "Rev R0 SLD Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 SLD END DATE", "Rev R0 SLD End Date")),
                    get_field_val(dept_fields, "Rev R0 SLD Name of Peson", "Rev R0 SLD Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 BOQ START DATE", "Rev R0 BOQ Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 BOQ END DATE", "Rev R0 BOQ End Date")),
                    get_field_val(dept_fields, "Rev R0 BOQ Name of Peson", "Rev R0 BOQ Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 CONTROL START DATE", "Rev R0 CONTROL Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 CONTROL END DATE", "Rev R0 CONTROL End Date")),
                    get_field_val(dept_fields, "Rev R0 CONTROL Name of Peson", "Rev R0 CONTROL Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R0 PDF", "Rev R0 PDF Date")),
                    get_field_val(dept_fields, "Rev R0 PDF Name of Peson", "Rev R0 PDF Name of Person", "Rev R0 PDF Name"),
                    _fmt_date(get_field_val(dept_fields, "CLIENT SUBMISSION DATE R0", "Client Submission Date R0")),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 GA START DATE", "Rev R1 GA Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 GA END DATE", "Rev R1 GA End Date")),
                    get_field_val(dept_fields, "Rev R1 GA Name of Peson", "Rev R1 GA Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 SLD START DATE", "Rev R1 SLD Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 SLD END DATE", "Rev R1 SLD End Date")),
                    get_field_val(dept_fields, "Rev R1 SLD Name of Peson", "Rev R1 SLD Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 BOQ START DATE", "Rev R1 BOQ Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 BOQ END DATE", "Rev R1 BOQ End Date")),
                    get_field_val(dept_fields, "Rev R1 BOQ Name of Peson", "Rev R1 BOQ Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 CONTROL START DATE", "Rev R1 CONTROL Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 CONTROL END DATE", "Rev R1 CONTROL End Date")),
                    get_field_val(dept_fields, "Rev R1 CONTROL Name of Peson", "Rev R1 CONTROL Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R1 PDF", "Rev R1 PDF Date")),
                    get_field_val(dept_fields, "Rev R1 PDF Name of Peson", "Rev R1 PDF Name of Person", "Rev R1 PDF Name"),
                    _fmt_date(get_field_val(dept_fields, "CLIENT SUBMISSION DATE R1", "Client Submission Date R1")),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 GA START DATE", "Rev R2 GA Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 GA END DATE", "Rev R2 GA End Date")),
                    get_field_val(dept_fields, "Rev R2 GA Name of Peson", "Rev R2 GA Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 SLD START DATE", "Rev R2 SLD Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 SLD END DATE", "Rev R2 SLD End Date")),
                    get_field_val(dept_fields, "Rev R2 SLD Name of Peson", "Rev R2 SLD Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 BOQ START DATE", "Rev R2 BOQ Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 BOQ END DATE", "Rev R2 BOQ End Date")),
                    get_field_val(dept_fields, "Rev R2 BOQ Name of Peson", "Rev R2 BOQ Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 CONTROL START DATE", "Rev R2 CONTROL Start Date")),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 CONTROL END DATE", "Rev R2 CONTROL End Date")),
                    get_field_val(dept_fields, "Rev R2 CONTROL Name of Peson", "Rev R2 CONTROL Name of Person"),
                    _fmt_date(get_field_val(dept_fields, "Rev R2 PDF", "Rev R2 PDF Date")),
                    get_field_val(dept_fields, "Rev R2 PDF Name of Peson", "Rev R2 PDF Name of Person", "Rev R2 PDF Name"),
                    _fmt_date(get_field_val(dept_fields, "CLIENT SUBMISSION DATE R2", "Client Submission Date R2")),
                    _fmt_date(get_field_val(dept_fields, "Final Approved Drawings Received Date")),
                    _fmt_date(get_field_val(dept_fields, "BOM Released To Purchase")),
                    get_field_val(dept_fields, "SO No. of ERP System"),
                    get_field_val(dept_fields, "BOM Prepare Engnieer Name"),
                    status_text,
                ]

            elif dept_key == "purchase":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    get_field_val(dept_fields, "Switchgear PO Number", "Switchgears PO No."),
                    _fmt_date(get_field_val(dept_fields, "Switchgear Date", "Date")),
                    get_field_val(dept_fields, "Misc PO Number", "Misc PO No."),
                    _fmt_date(get_field_val(dept_fields, "Misc Date", "Date (Misc)")),
                    status_text,
                ]

            elif dept_key == "mechanical":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    _fmt_date(get_field_val(dept_fields, "Drafting File Handover Date")),
                    get_field_val(dept_fields, "DFT Prepare Engineer", "DPT Prepare Engineer"),
                    _fmt_date(get_field_val(dept_fields, "Release to programme")),
                    get_field_val(dept_fields, "Programmer Engineer Name"),
                    _fmt_date(get_field_val(dept_fields, "Programme Start date")),
                    _fmt_date(get_field_val(dept_fields, "Programme End date")),
                    get_field_val(dept_fields, "Programming release to"),
                    _fmt_date(get_field_val(dept_fields, "Puching & Laser Start")),
                    _fmt_date(get_field_val(dept_fields, "Puching & Laser End")),
                    _fmt_date(get_field_val(dept_fields, "Drawing start Date")),
                    _fmt_date(get_field_val(dept_fields, "Drawing Complete Date")),
                    get_field_val(dept_fields, "Drawign Prepare"),
                    _fmt_date(get_field_val(dept_fields, "Door Details Sent Date")),
                    get_field_val(dept_fields, "Door Details Prepare Engineer Name"),
                    get_field_val(dept_fields, "Door and Service Plate"),
                    _fmt_date(get_field_val(dept_fields, "Bending start date")),
                    _fmt_date(get_field_val(dept_fields, "Bending complete")),
                    get_field_val(dept_fields, "Name of Fabricator"),
                    _fmt_date(get_field_val(dept_fields, "Welding start date")),
                    _fmt_date(get_field_val(dept_fields, "Welding complete")),
                    get_field_val(dept_fields, "Name of Fabrication Engineer"),
                    _fmt_date(get_field_val(dept_fields, "Release to Painting")),
                    _fmt_date(get_field_val(dept_fields, "Recived to painting")),
                    get_field_val(dept_fields, "Name of painter"),
                    _fmt_date(get_field_val(dept_fields, "Panel Assembly Start")),
                    _fmt_date(get_field_val(dept_fields, "Panel Assembly Complete")),
                    get_field_val(dept_fields, "Name of Assembler"),
                    get_field_val(dept_fields, "Painting and Asembley Responsible Job engg. Name"),
                    _fmt_date(get_field_val(dept_fields, "Fabrication Release Date")),
                    get_field_val(dept_fields, "Swati / Oursource Fabricator Name"),
                    get_field_val(dept_fields, "Fabrication Prepare Engnieer Name"),
                    _fmt_date(get_field_val(dept_fields, "EXECUTION FILE DATE")),
                    get_field_val(dept_fields, "EXECUTION (PDF) PREPARED ENGINEER"),
                    _fmt_date(get_field_val(dept_fields, "AS BUILT SUBMISSION DATE")),
                    get_field_val(dept_fields, "AS BUILT PREPARED BY ENGINEER (PRODUCTION)"),
                    get_field_val(dept_fields, "AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)"),
                    status_text,
                ]

            elif dept_key == "production":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    get_field_val(dept_fields, "Responsible Job Engineer"),
                    _fmt_date(get_field_val(dept_fields, "Busbar Work Start Date", "Busbar work start date")),
                    _fmt_date(get_field_val(dept_fields, "Busbar Work Complete Date", "Busbar work complete")),
                    get_field_val(dept_fields, "Responsible Fitter", "Name of responsible Fiter"),
                    _fmt_date(get_field_val(dept_fields, "Wiring Start Date", "Wiring start Date")),
                    _fmt_date(get_field_val(dept_fields, "Wiring Complete Date")),
                    get_field_val(dept_fields, "Responsible Wireman", "Name of ressponsible wireman"),
                    _fmt_date(get_field_val(dept_fields, "Testing Start Date", "Testing start date")),
                    _fmt_date(get_field_val(dept_fields, "Testing Complete Date", "Testing completedate")),
                    get_field_val(dept_fields, "Testing Done By Engineer", "Testing done by engg."),
                    _fmt_date(get_field_val(dept_fields, "Actual Inspection Date", "Actual Inspection date")),
                    _fmt_date(get_field_val(dept_fields, "Compliance / Dispatch Clearance Date", "Compliance/ Dispatch clearence Date")),
                    status_text,
                ]

            elif dept_key == "dispatch":
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    _fmt_date(get_field_val(dept_fields, "Packing Start Date", "Packing start date")),
                    _fmt_date(get_field_val(dept_fields, "Packing Complete Date", "Packing complete date")),
                    get_field_val(dept_fields, "Name of Responsible Person Checked Before Packing", "Name of responsible person cheked"),
                    _fmt_date(get_field_val(dept_fields, "Dispatch Date", "Dispatch date")),
                    status_text,
                ]

            else:
                row_data = [
                    row_idx,
                    job_no_clean,
                    j.panel_name or "",
                    j.qty or "1",
                    j.client_name or "",
                    *[get_field_val(dept_fields, h) for h in headers[5:-1]],
                    status_text,
                ]

            excel_row = row_idx + 3
            fill = ZEBRA_FILL if row_idx % 2 == 0 else WHITE_FILL
            ws.row_dimensions[excel_row].height = 20
            for col_idx, val in enumerate(row_data, start=1):
                cell = ws.cell(row=excel_row, column=col_idx, value=val)
                cell.font = Font(name="Calibri", size=10, bold=(col_idx == 2))
                cell.fill = fill
                cell.border = SLATE_BORDER
                cell.alignment = Alignment(
                    horizontal="center" if col_idx in (1, 5 if dept_key == "marketing" else 4) else "left",
                    vertical="center",
                    wrap_text=True,
                )
            _apply_status_style(ws.cell(row=excel_row, column=len(row_data)), status_text)

        ws.freeze_panes = "A4"
        ws.auto_filter.ref = f"A3:{get_column_letter(len(headers))}{3 + max(len(jobs), 1)}"
        _finalize_sheet(ws)

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)

    filename = f"Job_Register_{department or 'Master'}.xlsx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
