from typing import Any
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified
from app.models import SystemConfig

REQUIRED_FIELDS_CONFIG_KEY = "department_required_fields"

DEFAULT_DEPARTMENT_REQUIRED_FIELDS: dict[str, list[dict[str, Any]]] = {
    "marketing": [
        {
            "key": "jobNo",
            "label": "Job Number",
            "aliases": ["jobNo", "job_no", "Job No.", "Job No", "Job Number"],
            "required": True,
        },
        {
            "key": "panelName",
            "label": "Panel Name",
            "aliases": ["panelName", "panel_name", "Name of Panel", "Panel Name"],
            "required": True,
        },
        {
            "key": "qty",
            "label": "Quantity",
            "aliases": ["qty", "Qty", "Quantity"],
            "required": True,
        },
        {
            "key": "typeOfIndustries",
            "label": "Industry Type",
            "aliases": ["typeOfIndustries", "type_of_industries", "Type of Industries", "Industry Type"],
            "required": True,
        },
        {
            "key": "projectName",
            "label": "Project Name",
            "aliases": ["projectName", "project_name", "Project Name"],
            "required": True,
        },
        {
            "key": "clientName",
            "label": "Customer Name",
            "aliases": ["clientName", "client_name", "customerName", "Customer Name", "Customer"],
            "required": True,
        },
        {
            "key": "typeOfPanel",
            "label": "Panel Type",
            "aliases": ["typeOfPanel", "type_of_panel", "panelType", "Type of Panel", "Panel Type"],
            "required": True,
        },
        {
            "key": "complexity",
            "label": "Project Complexity",
            "aliases": ["complexity", "projectComplexity", "Project Complexity"],
            "required": True,
        },
        {
            "key": "priority",
            "label": "Job Priority",
            "aliases": ["priority", "jobPriority", "Job Priority"],
            "required": True,
        },
        {
            "key": "responsibleEnggName",
            "label": "Responsible Engineer",
            "aliases": [
                "responsibleEnggName",
                "responsible_engg_name",
                "responsibleEngineer",
                "Responsible Engg. Name",
                "Responsible Engg Name",
                "Responsible Engineer",
            ],
            "required": True,
        },
        {
            "key": "poDate",
            "label": "Purchase Order Date",
            "aliases": ["poDate", "po_date", "purchaseOrderDate", "Purchase Order Date"],
            "required": True,
        },
        {
            "key": "dataGivenToDesign",
            "label": "Data Given to Design",
            "aliases": [
                "dataGivenToDesign",
                "data_given_to_design",
                "Data Given To Design",
                "Data Given To Design Dept.",
                "Data Given to Design",
            ],
            "required": True,
        },
    ],
    "design": [
        {"key": "Design Planned Date", "label": "Planned Date", "aliases": ["Design Planned Date", "Planned Date."], "required": True},
        {"key": "Drawing Submission Date", "label": "Drawing Submission Date", "aliases": ["Drawing Submission Date"], "required": True},
        {"key": "Drawing Submission Engineer Name", "label": "Drawing Submission Engineer Name", "aliases": ["Drawing Submission Engineer Name"], "required": True},
        {"key": "Final Approved Drawings Received Date", "label": "Final Approved Drawings Received Date", "aliases": ["Final Approved Drawings Received Date"], "required": True},
        {"key": "BOM Released To Purchase", "label": "BOM Released To Purchase", "aliases": ["BOM Released To Purchase", "BOM Released To ERP System"], "required": True},
        {"key": "BOM Prepare Engnieer Name", "label": "BOM Prepare Engineer Name", "aliases": ["BOM Prepare Engnieer Name", "BOM Prepare Engineer Name"], "required": True},
    ],
    "mechanical": [
        {"key": "Drawing start Date", "label": "Drawing start Date", "aliases": ["Drawing start Date"], "required": True},
        {"key": "Drawing Complete Date", "label": "Drawing Complete Date", "aliases": ["Drawing Complete Date", "Drawing Complete Date and Release to Programme"], "required": True},
        {"key": "Drawign Prepare", "label": "Drawing Prepare", "aliases": ["Drawign Prepare", "Drawign Prepare Enigneer Name"], "required": True},
        {"key": "Name of Fabricator", "label": "Name of Fabricator", "aliases": ["Name of Fabricator"], "required": True},
        {"key": "Name of Fabrication Engineer", "label": "Name of Fabrication Engineer", "aliases": ["Name of Fabrication Engineer"], "required": True},
        {"key": "Painting and Asembley Responsible Job engg. Name", "label": "Painting and Asembley", "aliases": ["Painting and Asembley Responsible Job engg. Name", "Painting and Asembley"], "required": True},
    ],
    "purchase": [
        {"key": "Switchgear PO Number", "label": "Switchgear PO Number", "aliases": ["Switchgear PO Number", "Switchgears PO No."], "required": True},
        {"key": "Switchgear Date", "label": "Switchgear Date", "aliases": ["Switchgear Date"], "required": True},
        {"key": "Misc PO Number", "label": "Misc PO Number", "aliases": ["Misc PO Number", "Misc PO No."], "required": True},
        {"key": "Misc Date", "label": "Misc Date", "aliases": ["Misc Date"], "required": True},
    ],
    "production": [
        {"key": "Responsible Job Engineer", "label": "Responsible Job engg. Name", "aliases": ["Responsible Job Engineer", "Responsible Job engg. Name"], "required": True},
        {"key": "Responsible Fitter", "label": "Name of responsible Fiter", "aliases": ["Responsible Fitter", "Name of responsible Fiter"], "required": True},
        {"key": "Responsible Wireman", "label": "Name of ressponsible wireman", "aliases": ["Responsible Wireman", "Name of ressponsible wireman"], "required": True},
        {"key": "Testing Done By Engineer", "label": "Testing done by engg.", "aliases": ["Testing Done By Engineer", "Testing done by engg."], "required": True},
        {"key": "Actual Inspection Date", "label": "Actual Inspection date", "aliases": ["Actual Inspection Date", "Actual Inspection date"], "required": True},
        {"key": "Compliance / Dispatch Clearance Date", "label": "Compliance / Dispatch clearance Date", "aliases": ["Compliance / Dispatch Clearance Date", "Compliance/ Dispatch clearence Date"], "required": True},
        {"key": "Dispatch Date", "label": "Dispatch date", "aliases": ["Dispatch Date", "Dispatch date"], "required": True},
    ],
}


async def get_department_required_fields(db: AsyncSession, dept_key: str) -> list[dict[str, Any]]:
    """Fetch dynamic required fields for a department, seeding defaults if missing."""
    norm_dept = (dept_key or "").strip().lower()
    stmt = select(SystemConfig).where(SystemConfig.key == REQUIRED_FIELDS_CONFIG_KEY)
    res = await db.execute(stmt)
    cfg = res.scalar_one_or_none()

    if not cfg:
        defaults = dict(DEFAULT_DEPARTMENT_REQUIRED_FIELDS)
        cfg = SystemConfig(
            key=REQUIRED_FIELDS_CONFIG_KEY,
            departments=[],
            field_defs=defaults,
        )
        db.add(cfg)
        await db.commit()
        await db.refresh(cfg)
        return list(defaults.get(norm_dept, []))

    field_defs = dict(cfg.field_defs or {})
    if norm_dept not in field_defs and norm_dept in DEFAULT_DEPARTMENT_REQUIRED_FIELDS:
        field_defs[norm_dept] = list(DEFAULT_DEPARTMENT_REQUIRED_FIELDS[norm_dept])
        cfg.field_defs = field_defs
        flag_modified(cfg, "field_defs")
        await db.commit()

    return list(field_defs.get(norm_dept, []))


def _is_non_empty(val: Any) -> bool:
    if val is None:
        return False
    s = str(val).strip()
    return s != "" and s.lower() not in {"null", "undefined", "none", "n/a", "-"}


def _format_field_value(val: Any) -> str:
    if isinstance(val, (list, tuple)):
        items = [str(v).strip() for v in val if _is_non_empty(v)]
        return ", ".join(items)
    return str(val).strip() if _is_non_empty(val) else ""


def _lookup_dict_value(d: dict[str, Any], candidates: list[str]) -> str:
    for cand in candidates:
        formatted = _format_field_value(d.get(cand))
        if formatted:
            return formatted
    norm_candidates = {c.strip().lower() for c in candidates if c}
    for k, v in d.items():
        if isinstance(k, str) and k.strip().lower() in norm_candidates:
            formatted = _format_field_value(v)
            if formatted:
                return formatted
    return ""


def extract_job_field_value(job: Any, field_def: dict[str, Any], dept_key: str = "marketing") -> str:
    """Resolve a dynamic field value from ORM Job attributes, nested fields JSONB, or assigned engineers."""
    candidates = [field_def.get("key"), field_def.get("label"), *(field_def.get("aliases") or [])]
    candidates = [c for c in candidates if c]

    for cand in candidates:
        if hasattr(job, cand):
            formatted = _format_field_value(getattr(job, cand))
            if formatted:
                return formatted

    buckets = [dept_key]
    if dept_key == "design":
        buckets.append("mechanical")
    elif dept_key == "production":
        buckets.extend(["dispatch", "qc"])

    fields_dict = getattr(job, "fields", None) or {}
    if isinstance(fields_dict, dict):
        found = _lookup_dict_value(fields_dict, candidates)
        if found:
            return found
        for b in buckets:
            dept_fields = fields_dict.get(b) or {}
            if isinstance(dept_fields, dict):
                found = _lookup_dict_value(dept_fields, candidates)
                if found:
                    return found

    if any("engineer" in c.lower() or "engnieer" in c.lower() for c in candidates):
        engineers_dict = getattr(job, "engineers", None) or {}
        if isinstance(engineers_dict, dict):
            for b in buckets:
                formatted = _format_field_value(engineers_dict.get(b))
                if formatted:
                    return formatted

    return ""


def get_missing_required_fields(job: Any, field_defs: list[dict[str, Any]], dept_key: str = "marketing") -> list[str]:
    """Return display labels of required fields that are currently missing/empty on the job."""
    missing: list[str] = []
    for field_def in field_defs:
        if not field_def.get("required", True):
            continue
        if not extract_job_field_value(job, field_def, dept_key=dept_key):
            missing.append(field_def.get("label") or field_def.get("key") or "Unnamed Field")
    return missing
