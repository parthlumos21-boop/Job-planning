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
    ]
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


def extract_job_field_value(job: Any, field_def: dict[str, Any], dept_key: str = "marketing") -> str:
    """Resolve a dynamic field value from ORM Job attributes or nested fields JSONB."""
    candidates = [field_def.get("key"), field_def.get("label"), *(field_def.get("aliases") or [])]
    candidates = [c for c in candidates if c]

    for cand in candidates:
        if hasattr(job, cand):
            val = getattr(job, cand)
            if _is_non_empty(val):
                return str(val).strip()

    fields_dict = getattr(job, "fields", None) or {}
    if isinstance(fields_dict, dict):
        for cand in candidates:
            if _is_non_empty(fields_dict.get(cand)):
                return str(fields_dict[cand]).strip()
        dept_fields = fields_dict.get(dept_key) or {}
        if isinstance(dept_fields, dict):
            for cand in candidates:
                if _is_non_empty(dept_fields.get(cand)):
                    return str(dept_fields[cand]).strip()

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
