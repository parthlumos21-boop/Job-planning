"""
Idempotent script to sync canonical department engineers/staff into `users` and `accounts`
so they appear in User Management and can log in via Email ID or Username with `role='user'`
(strictly isolated from Admin routes/APIs).
"""

import asyncio
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select, func
from app.db.session import AsyncSessionLocal
from app.models import User, Account
from app.core.security import hash_password

DEFAULT_PASSWORD = os.getenv("DEFAULT_USER_PASSWORD", "password123")
EMAIL_DOMAIN = os.getenv("DEFAULT_USER_EMAIL_DOMAIN", "swatiswitchgears.com")

DEPARTMENT_USERS = {
    "marketing": [
        "Jay", "HKC", "Naim Vhora", "Nita Bhavsar", "Krunal Panel", "Hasmukh",
        "Jigar Patel", "Krunal Patel", "JAGRUTI PARMAR", "Bhavesh prajapati",
        "ATISH", "Jay Pandya", "Vaibhavi Patel", "Tajammul Solkar", "RAJESHREE PARMAR",
    ],
    "design": [
        "ROHIT", "JANAK", "PRINCE", "AASIF", "JAIVIK", "KEYUR", "KINJAL", "MEET",
    ],
    "mechanical": [
        "HITESH", "MAHETAB", "DISHANT PANCHAL",
    ],
    "production": [
        "Shailesh", "MIT", "Tejas", "Rajveer", "SHAILESH CHAUHAN", "Bhim",
        "Jagat Doriya", "Gore lal", "Imtyaz", "Shubham pandey", "SUSHIL",
        "Mahesh", "Jignesh", "Pandi ji", "SAURABH NIGAM", "Chirag Panchal",
        "NAVAL", "PIYUSH GAJERA", "Ravinder Kalu", "Praveen", "VIPUL",
    ],
}


def make_email(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", ".", name.strip().lower()).strip(".")
    return f"{slug}@{EMAIL_DOMAIN}"


async def sync_users() -> None:
    hashed_pw = hash_password(DEFAULT_PASSWORD)
    created_users = 0
    updated_users = 0
    created_accounts = 0

    async with AsyncSessionLocal() as db:
        for dept, names in DEPARTMENT_USERS.items():
            for raw_name in names:
                name = raw_name.strip()
                email = make_email(name)

                # Upsert User
                u_stmt = select(User).where(func.lower(User.name) == name.lower())
                u_res = await db.execute(u_stmt)
                user_obj = u_res.scalars().first()

                if not user_obj:
                    user_obj = User(
                        name=name,
                        email=email,
                        departments=[dept],
                        password=DEFAULT_PASSWORD,
                        is_active=True,
                    )
                    db.add(user_obj)
                    await db.flush()
                    user_obj.external_id = user_obj.id
                    created_users += 1
                else:
                    existing_depts = [d.lower() for d in (user_obj.departments or []) if d]
                    if dept not in existing_depts:
                        existing_depts.append(dept)
                        user_obj.departments = existing_depts
                    if not getattr(user_obj, "email", None):
                        user_obj.email = email
                    updated_users += 1

                # Upsert Account (never overwrite admin/executive/superadmin accounts)
                acc_stmt = select(Account).where(func.lower(Account.username) == name.lower())
                acc_res = await db.execute(acc_stmt)
                acc_obj = acc_res.scalars().first()

                if not acc_obj:
                    acc_obj = Account(
                        username=name.lower(),
                        email=email,
                        password=DEFAULT_PASSWORD,
                        hashed_password=hashed_pw,
                        role="user",
                        departments=[dept],
                    )
                    db.add(acc_obj)
                    created_accounts += 1
                elif (acc_obj.role or "").lower() not in ("admin", "executive", "superadmin"):
                    acc_depts = [d.lower() for d in (acc_obj.departments or []) if d]
                    if dept not in acc_depts:
                        acc_depts.append(dept)
                        acc_obj.departments = acc_depts
                    if not getattr(acc_obj, "email", None):
                        acc_obj.email = email

        await db.commit()

    print(
        f"Sync complete: created_users={created_users}, "
        f"updated_users={updated_users}, created_accounts={created_accounts}"
    )


if __name__ == "__main__":
    asyncio.run(sync_users())
