"""Idempotent seed script that initializes only the 4 configurable Warehouse records (zero demo inventory)."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select
from app.db.session import engine, AsyncSessionLocal
from app.db.base import Base
import app.models  # noqa: F401
from app.models.warehouse import Warehouse


WAREHOUSES_SEED = [
    {
        "code": "WH-MAIN",
        "name": "Main Warehouse",
        "type": "Primary Hub",
        "address": "Plot 42, GIDC Vatva Phase IV",
        "city": "Ahmedabad",
        "state": "Gujarat",
        "pincode": "382445",
        "latitude": 22.9676,
        "longitude": 72.6424,
        "marker_color": "#C8102E",
        "manager_name": "",
        "capacity": 2500,
        "is_active": True,
    },
    {
        "code": "WH-CENT",
        "name": "Central Store",
        "type": "Distribution Store",
        "address": "Makarpura GIDC Industrial Estate",
        "city": "Vadodara",
        "state": "Gujarat",
        "pincode": "390010",
        "latitude": 22.2587,
        "longitude": 73.1869,
        "marker_color": "#2563EB",
        "manager_name": "",
        "capacity": 1800,
        "is_active": True,
    },
    {
        "code": "WH-PROJ",
        "name": "Project Store",
        "type": "Project Staging",
        "address": "Sachin GIDC Sector 3",
        "city": "Surat",
        "state": "Gujarat",
        "pincode": "394230",
        "latitude": 21.0938,
        "longitude": 72.8712,
        "marker_color": "#059669",
        "manager_name": "",
        "capacity": 1200,
        "is_active": True,
    },
    {
        "code": "WH-RESV",
        "name": "Reserve Stock",
        "type": "Buffer & Spares",
        "address": "Lodhika GIDC Metoda",
        "city": "Rajkot",
        "state": "Gujarat",
        "pincode": "360021",
        "latitude": 22.2121,
        "longitude": 70.6634,
        "marker_color": "#D97706",
        "manager_name": "",
        "capacity": 900,
        "is_active": True,
    },
]


async def seed():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        existing_wh = (await db.execute(select(Warehouse))).scalars().all()
        if not existing_wh:
            for w in WAREHOUSES_SEED:
                db.add(Warehouse(**w))
            await db.commit()
        print("Warehouse configurable locations initialized (0 demo stock).")


if __name__ == "__main__":
    asyncio.run(seed())
