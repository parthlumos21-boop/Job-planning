from fastapi import APIRouter, Depends, Query, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.db.session import get_db
from app.api.deps import get_current_user, require_admin
from app.models import Account, User
from app.schemas import UserPayload
from app.core.security import hash_password


def require_keval_user(current_user: UserPayload) -> None:
    username = (current_user.username or "").strip().lower()
    if "keval" not in username:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Keval V Shah can add or manage users in Job Planning"
        )

router = APIRouter(prefix="/users", tags=["Users"])


def make_email(name: str) -> str:
    slug = "".join(ch for ch in (name or "").strip().lower() if ch.isalnum())
    return f"{slug or 'user'}@swatiswitchgears.com"


def _normalize_dept_key(raw: str | None) -> str:
    s = str(raw or "").strip().lower()
    if not s:
        return ""
    if "mech" in s:
        return "mechanical"
    if "elect" in s or s == "design" or ("design" in s and "mech" not in s):
        return "design"
    if "purch" in s or "proc" in s:
        return "purchase"
    if "prod" in s or "qc" in s or "quality" in s or "disp" in s:
        return "production"
    if "market" in s:
        return "marketing"
    return s

DEFAULT_ROLE_PERMISSIONS = {
    "user": {
        "view_dashboard_tasks": True,
        "update_workflow_status": True,
        "material_master_stock_view": True,
        "approve_imports_transfers": False,
        "release_reservations_delete": False,
        "edit_map_locations": False,
        "stock_ledger_reports_exports": False,
    },
    "executive": {
        "view_dashboard_tasks": True,
        "update_workflow_status": True,
        "material_master_stock_view": True,
        "approve_imports_transfers": True,
        "release_reservations_delete": False,
        "edit_map_locations": False,
        "stock_ledger_reports_exports": True,
    },
    "admin": {
        "view_dashboard_tasks": True,
        "update_workflow_status": True,
        "material_master_stock_view": True,
        "approve_imports_transfers": True,
        "release_reservations_delete": True,
        "edit_map_locations": True,
        "stock_ledger_reports_exports": True,
    },
}


def _resolve_user_permissions(name: str, role: str | None, access_profile: dict | None = None) -> dict[str, bool]:
    if "keval" in (name or "").strip().lower():
        return dict(DEFAULT_ROLE_PERMISSIONS["admin"])
    r = (role or "user").strip().lower()
    base_key = "admin" if r in {"admin", "superadmin"} else ("executive" if r == "executive" else "user")
    resolved = dict(DEFAULT_ROLE_PERMISSIONS[base_key])
    overrides = (access_profile or {}).get("permissions")
    if isinstance(overrides, dict):
        for k in resolved:
            if isinstance(overrides.get(k), bool):
                resolved[k] = overrides[k]
    return resolved


def _resolve_warehouse_role(role: str | None, depts: list[str] | None, access_profile: dict | None = None) -> str:
    explicit = str((access_profile or {}).get("warehouseRole") or "").strip()
    if explicit in {"Warehouse Admin", "Warehouse 1 User", "Warehouse 2 User", "Management"}:
        return explicit
    r = (role or "").strip().lower()
    if r in {"admin", "superadmin", "executive"}:
        return "Warehouse Admin"
    ds = [str(d or "").strip().lower() for d in (depts or [])]
    if any(x in ds for x in ("warehouse 1", "wh1", "w1")):
        return "Warehouse 1 User"
    if any(x in ds for x in ("warehouse 2", "wh2", "w2")):
        return "Warehouse 2 User"
    return "Management"


def _sync_warehouse_dept_tags(depts: list[str], warehouse_role: str | None) -> list[str]:
    base = [
        d.strip().lower()
        for d in (depts or [])
        if d and d.strip().lower() not in {"warehouse 1", "wh1", "w1", "warehouse 2", "wh2", "w2"}
    ]
    if warehouse_role == "Warehouse 1 User":
        base.append("warehouse 1")
    elif warehouse_role == "Warehouse 2 User":
        base.append("warehouse 2")
    return base


def _build_access_summary(name: str, role: str | None, depts: list[str] | None, access_profile: dict | None = None) -> dict:
    r_lower = (role or "user").strip().lower()
    is_keval = "keval" in (name or "").strip().lower()
    is_admin = r_lower in {"admin", "superadmin", "executive"} or is_keval
    wh_role = _resolve_warehouse_role(role, depts, access_profile)
    job_depts = [
        _normalize_dept_key(d)
        for d in (depts or [])
        if d and str(d).strip().lower() not in {"warehouse 1", "wh1", "w1", "warehouse 2", "wh2", "w2"}
    ]
    unique_job_depts = sorted(set(d for d in job_depts if d))
    perms = _resolve_user_permissions(name, role, access_profile)
    enabled_count = sum(1 for v in perms.values() if v)
    total_perms = len(perms) or 7
    if is_keval:
        scope_pct = 100
        level = "Super Admin"
    elif is_admin:
        scope_pct = max(50, round((enabled_count / total_perms) * 95))
        level = "Admin"
    else:
        perm_pts = round((enabled_count / total_perms) * 55)
        dept_pts = min(25, len(unique_job_depts) * 6)
        wh_pts = 15 if wh_role in {"Warehouse 1 User", "Warehouse 2 User"} else 5
        scope_pct = min(95, perm_pts + dept_pts + wh_pts)
        level = "Department User"
    return {
        "level": level,
        "scopePercent": scope_pct,
        "enabledPermissions": enabled_count,
        "totalPermissions": total_perms,
        "jobDeptCount": len(unique_job_depts),
        "warehouseRole": wh_role,
        "canManageUsers": is_keval,
        "canEditMap": is_admin or wh_role == "Warehouse Admin" or perms.get("edit_map_locations", False),
    }


class CreateUserRequest(BaseModel):
    name: str
    email: str | None = None
    departments: list[str] = []
    role: str = "user"
    createAccount: bool = True
    password: str = "password123"
    warehouseRole: str | None = None
    accessProfile: dict | None = None

@router.get("")
async def get_users(
    department: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
    user: UserPayload = Depends(get_current_user)
):
    user_role = (user.role or "").lower()
    user_name = (user.username or "").lower()
    is_admin = user_role in ["admin", "executive", "superadmin"] or "keval" in user_name

    # Pre-fetch all accounts into dictionary for quick role & password lookup
    acc_stmt = select(Account).order_by(Account.username.asc())
    acc_res = await db.execute(acc_stmt)
    accounts = acc_res.scalars().all()
    account_map = {a.username.lower(): a for a in accounts}

    # Query User table first
    u_stmt = select(User).where(User.is_active.is_(True)).order_by(User.name.asc())
    u_res = await db.execute(u_stmt)
    users_list = u_res.scalars().all()

    output = []
    seen_names = set()

    target_dept = _normalize_dept_key(department) if department else None

    for u in users_list:
        depts = u.departments or []
        norm_depts = [_normalize_dept_key(d) for d in depts if d]
        if target_dept and target_dept not in norm_depts:
            continue
        clean_name = u.name.strip()
        seen_names.add(clean_name.lower())
        matched_acc = account_map.get(clean_name.lower())
        role = matched_acc.role.capitalize() if matched_acc and matched_acc.role else "User"
        pw = (matched_acc.password if matched_acc and matched_acc.password else u.password) or "password123"
        acc_profile = (matched_acc.access_profile if matched_acc and matched_acc.access_profile else None) or u.access_profile or {}
        wh_role = _resolve_warehouse_role(role, depts, acc_profile)

        output.append({
            "id": u.id,
            "externalId": u.external_id or u.id,
            "name": clean_name,
            "username": clean_name,
            "email": u.email or "",
            "departments": depts,
            "role": role,
            "warehouseRole": wh_role,
            "permissions": _resolve_user_permissions(clean_name, role, acc_profile),
            "accessProfile": acc_profile,
            "accessSummary": _build_access_summary(clean_name, role, depts, acc_profile),
            "password": pw if is_admin else "••••••••",
            "jobCount": 0,
            "userType": "user",
            "uniqueKey": f"user_{u.id}_{clean_name}"
        })

    # Also include Accounts that might not be in users table
    for a in accounts:
        clean_user = a.username.strip()
        if clean_user.lower() in seen_names:
            continue
        depts = a.departments or []
        norm_depts = [_normalize_dept_key(d) for d in depts if d]
        if target_dept and target_dept not in norm_depts and (a.role or "").lower() not in ["admin", "executive"]:
            continue
        role = (a.role or "user").capitalize()
        pw = a.password or "password123"
        acc_profile = a.access_profile or {}
        wh_role = _resolve_warehouse_role(role, depts, acc_profile)

        output.append({
            "id": 10000 + a.id,
            "externalId": 10000 + a.id,
            "name": clean_user,
            "username": clean_user,
            "departments": depts,
            "role": role,
            "warehouseRole": wh_role,
            "permissions": _resolve_user_permissions(clean_user, role, acc_profile),
            "accessProfile": acc_profile,
            "accessSummary": _build_access_summary(clean_user, role, depts, acc_profile),
            "password": pw if is_admin else "••••••••",
            "jobCount": 0,
            "userType": "account",
            "uniqueKey": f"account_{a.id}_{clean_user}"
        })

    return output

@router.post("")
async def create_user(
    body: CreateUserRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserPayload = Depends(get_current_user)
):
    # Verify Keval V Shah privileges only
    require_keval_user(current_user)

    clean_name = body.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="User name is required")

    # Check if User with same name already exists
    u_stmt = select(User).where(func.lower(User.name) == clean_name.lower())
    u_res = await db.execute(u_stmt)
    existing_user = u_res.scalars().first()
    if existing_user:
        raise HTTPException(status_code=400, detail=f"User '{clean_name}' already exists in Job Planning")

    clean_depts = _sync_warehouse_dept_tags(body.departments, body.warehouseRole)
    plain_pw = body.password.strip() if body.password and body.password.strip() else "password123"
    acc_profile = dict(body.accessProfile or {})
    if body.warehouseRole:
        acc_profile["warehouseRole"] = body.warehouseRole

    clean_email = (body.email or "").strip().lower() or make_email(clean_name)

    # Insert into users table
    new_user = User(
        name=clean_name,
        email=clean_email,
        departments=clean_depts,
        access_profile=acc_profile,
        password=plain_pw,
        is_active=True
    )
    db.add(new_user)
    await db.flush()
    new_user.external_id = new_user.id

    # If createAccount is True, also create Account for login
    created_account = None
    if body.createAccount:
        acc_stmt = select(Account).where(func.lower(Account.username) == clean_name.lower())
        acc_res = await db.execute(acc_stmt)
        existing_acc = acc_res.scalars().first()
        if not existing_acc:
            hashed_pwd = hash_password(plain_pw)
            created_account = Account(
                username=clean_name.lower(),
                email=clean_email,
                password=plain_pw,
                hashed_password=hashed_pwd,
                role=body.role or "user",
                departments=clean_depts,
                access_profile=acc_profile,
            )
            db.add(created_account)

    await db.commit()
    await db.refresh(new_user)

    return {
        "success": True,
        "message": f"User '{clean_name}' created successfully",
        "user": {
            "id": new_user.id,
            "externalId": new_user.external_id or new_user.id,
            "name": new_user.name,
            "username": new_user.name,
            "email": new_user.email or "",
            "departments": new_user.departments or [],
            "role": ((created_account.role if created_account else body.role) or "user").capitalize(),
            "password": plain_pw,
            "jobCount": 0,
            "userType": "account" if created_account else "user",
            "uniqueKey": f"user_{new_user.id}_{new_user.name}"
        }
    }

class UpdateUserRequest(BaseModel):
    name: str | None = None
    email: str | None = None
    departments: list[str] | None = None
    role: str | None = None
    password: str | None = None
    warehouseRole: str | None = None
    accessProfile: dict | None = None

@router.put("/{user_id}")
async def update_user(
    user_id: int,
    body: UpdateUserRequest,
    db: AsyncSession = Depends(get_db),
    current_user: UserPayload = Depends(get_current_user)
):
    require_keval_user(current_user)

    # Determine if it's an account-only record (id >= 10000) or user record
    if user_id >= 10000:
        acc_id = user_id - 10000
        acc = await db.get(Account, acc_id)
        if not acc:
            raise HTTPException(status_code=404, detail="Account not found")

        old_name = acc.username
        if body.name and body.name.strip():
            acc.username = body.name.strip().lower()
        if body.departments is not None:
            acc.departments = _sync_warehouse_dept_tags(body.departments, body.warehouseRole)
        elif body.warehouseRole is not None:
            acc.departments = _sync_warehouse_dept_tags(acc.departments or [], body.warehouseRole)
        if body.role is not None:
            acc.role = body.role.strip().lower()
        if body.warehouseRole is not None or body.accessProfile is not None:
            next_prof = dict(acc.access_profile or {})
            if body.accessProfile:
                next_prof.update(body.accessProfile)
            if body.warehouseRole is not None:
                if body.warehouseRole == "Auto":
                    next_prof.pop("warehouseRole", None)
                else:
                    next_prof["warehouseRole"] = body.warehouseRole
            acc.access_profile = next_prof
        if body.password and body.password.strip():
            acc.password = body.password.strip()
            acc.hashed_password = hash_password(body.password.strip())

        # Also sync matching User in users table if exists
        u_stmt = select(User).where(
            func.lower(User.name).in_([
                old_name.lower(),
                acc.username.lower(),
                old_name.lower().replace(" ", ""),
                acc.username.lower().replace(" ", "")
            ])
        )
        u_res = await db.execute(u_stmt)
        matched_user = u_res.scalars().first()
        if matched_user:
            if body.password and body.password.strip():
                matched_user.password = body.password.strip()
            if body.departments is not None:
                matched_user.departments = acc.departments

        await db.commit()
        await db.refresh(acc)

        return {
            "success": True,
            "message": f"Account '{acc.username}' updated successfully",
            "user": {
                "id": user_id,
                "externalId": user_id,
                "name": acc.username,
                "username": acc.username,
                "departments": acc.departments or [],
                "role": (acc.role or "user").capitalize(),
                "password": acc.password or "password123",
                "userType": "account",
                "uniqueKey": f"account_{acc.id}_{acc.username}"
            }
        }

    # Otherwise User table
    u = await db.get(User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found")

    old_name = u.name
    if body.name and body.name.strip():
        u.name = body.name.strip()
    if body.email is not None:
        u.email = body.email.strip().lower() or None
    if body.departments is not None:
        u.departments = _sync_warehouse_dept_tags(body.departments, body.warehouseRole)
    elif body.warehouseRole is not None:
        u.departments = _sync_warehouse_dept_tags(u.departments or [], body.warehouseRole)
    if body.warehouseRole is not None or body.accessProfile is not None:
        next_prof = dict(u.access_profile or {})
        if body.accessProfile:
            next_prof.update(body.accessProfile)
        if body.warehouseRole is not None:
            if body.warehouseRole == "Auto":
                next_prof.pop("warehouseRole", None)
            else:
                next_prof["warehouseRole"] = body.warehouseRole
        u.access_profile = next_prof
    if body.password and body.password.strip():
        u.password = body.password.strip()

    # Also update or create matching Account
    name_variants = [
        old_name.lower(),
        old_name.lower().replace(" ", ""),
        u.name.lower(),
        u.name.lower().replace(" ", "")
    ]
    acc_stmt = select(Account).where(func.lower(Account.username).in_(name_variants))
    acc_res = await db.execute(acc_stmt)
    matching_acc = acc_res.scalars().first()

    clean_new_password = body.password.strip() if (body.password and body.password.strip()) else None

    if matching_acc:
        if body.name and body.name.strip():
            # if username doesn't have spaces keep it clean
            matching_acc.username = body.name.strip().lower().replace(" ", "") if " " in body.name else body.name.strip().lower()
        if body.departments is not None or body.warehouseRole is not None:
            matching_acc.departments = u.departments
        if body.warehouseRole is not None or body.accessProfile is not None:
            matching_acc.access_profile = u.access_profile
        if body.role is not None:
            matching_acc.role = body.role.strip().lower()
        if clean_new_password:
            matching_acc.password = clean_new_password
            matching_acc.hashed_password = hash_password(clean_new_password)
    else:
        # Create an account so this user can log in with new credentials
        acc_username = u.name.strip().lower().replace(" ", "")
        acc_pw = clean_new_password or u.password or "password123"
        matching_acc = Account(
            username=acc_username,
            hashed_password=hash_password(acc_pw),
            password=acc_pw,
            role=body.role.strip().lower() if body.role else "user",
            departments=u.departments or []
        )
        db.add(matching_acc)

    await db.commit()
    await db.refresh(u)
    await db.refresh(matching_acc)

    user_role = (matching_acc.role if matching_acc and matching_acc.role else (body.role or "user")).capitalize()

    return {
        "success": True,
        "message": f"User '{u.name}' updated successfully in PostgreSQL",
        "user": {
            "id": u.id,
            "externalId": u.external_id or u.id,
            "name": u.name,
            "username": matching_acc.username if matching_acc else u.name.lower().replace(" ", ""),
            "email": u.email or "",
            "departments": u.departments or [],
            "role": user_role,
            "password": u.password or (matching_acc.password if matching_acc else "password123"),
            "userType": "user",
            "uniqueKey": f"user_{u.id}_{u.name}"
        }
    }

@router.delete("/{user_id}")
async def delete_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: UserPayload = Depends(get_current_user)
):
    require_keval_user(current_user)

    # If account-only id
    if user_id >= 10000:
        acc_id = user_id - 10000
        acc = await db.get(Account, acc_id)
        if acc:
            await db.delete(acc)
            await db.commit()
            return {"success": True, "message": f"Account '{acc.username}' deleted successfully"}
        raise HTTPException(status_code=404, detail="Account not found")

    # User table
    u = await db.get(User, user_id)
    if not u:
        raise HTTPException(status_code=404, detail="User not found")

    user_name = u.name

    # Check and delete matching account as well
    acc_stmt = select(Account).where(func.lower(Account.username) == user_name.lower())
    acc_res = await db.execute(acc_stmt)
    matching_acc = acc_res.scalars().first()
    if matching_acc:
        await db.delete(matching_acc)

    await db.delete(u)
    await db.commit()

    return {"success": True, "message": f"User '{user_name}' deleted successfully from PostgreSQL"}
