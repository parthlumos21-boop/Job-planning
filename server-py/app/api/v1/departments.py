from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm.attributes import flag_modified
from app.db.session import get_db
from app.api.deps import get_current_user, require_admin
from app.models import SystemConfig, Account, User
from app.schemas import UserPayload
from app.core.department_fields import (
    REQUIRED_FIELDS_CONFIG_KEY,
    get_department_required_fields,
)

router = APIRouter(prefix="/departments", tags=["Departments"])

DEFAULT_DEPARTMENTS = [
    {"key": "marketing", "name": "Marketing"},
    {"key": "design", "name": "Design- Electrical"},
    {"key": "purchase", "name": "Procurement"},
    {"key": "mechanical", "name": "Design- Mechanical"},
    {"key": "production", "name": "Production & QC & Dispatch"}
]

@router.get("")
async def get_departments(
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    stmt = select(SystemConfig).where(SystemConfig.key == "system_config")
    res = await db.execute(stmt)
    cfg = res.scalar_one_or_none()

    departments = cfg.departments if cfg and cfg.departments else DEFAULT_DEPARTMENTS
    field_defs = cfg.field_defs if cfg and cfg.field_defs else {}

    output = []
    for d in departments:
        output.append({
            "key": d["key"],
            "name": d["name"],
            "fields": field_defs.get(d["key"], [])
        })
    return output

@router.get("/{key}/users")
async def get_department_users(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    # Fetch accounts / users assigned to this department
    stmt = select(Account).order_by(Account.username.asc())
    res = await db.execute(stmt)
    accounts = res.scalars().all()

    dept_users = [
        {"name": a.username, "departments": a.departments or []}
        for a in accounts
        if key in (a.departments or []) or a.role in ["admin", "executive"]
    ]
    return dept_users


class RequiredFieldItem(BaseModel):
    key: str
    label: str
    aliases: list[str] = []
    required: bool = True


class UpdateRequiredFieldsRequest(BaseModel):
    fields: list[RequiredFieldItem]


@router.get("/{key}/required-fields")
async def get_required_fields_for_department(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    fields = await get_department_required_fields(db, key)
    return {"department": key.strip().lower(), "fields": fields}


@router.put("/{key}/required-fields")
async def update_required_fields_for_department(
    key: str,
    body: UpdateRequiredFieldsRequest,
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(require_admin)
):
    norm_dept = key.strip().lower()
    stmt = select(SystemConfig).where(SystemConfig.key == REQUIRED_FIELDS_CONFIG_KEY)
    res = await db.execute(stmt)
    cfg = res.scalar_one_or_none()

    serialized = [item.model_dump() for item in body.fields]
    if not cfg:
        cfg = SystemConfig(
            key=REQUIRED_FIELDS_CONFIG_KEY,
            departments=[],
            field_defs={norm_dept: serialized},
        )
        db.add(cfg)
    else:
        field_defs = dict(cfg.field_defs or {})
        field_defs[norm_dept] = serialized
        cfg.field_defs = field_defs
        flag_modified(cfg, "field_defs")

    await db.commit()
    return {"success": True, "department": norm_dept, "fields": serialized}
