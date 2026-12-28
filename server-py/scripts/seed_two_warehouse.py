"""Ensure Main Warehouse 1 (MAIN) and Production Warehouse 2 (PRODUCTION) exist as configurable records."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select
from app.db.session import AsyncSessionLocal
from app.models.warehouse import Warehouse


async def seed():
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(select(Warehouse).order_by(Warehouse.id))).scalars().all()
        main_wh = next((w for w in rows if w.is_default_main or w.warehouse_role == "MAIN" or w.code == "WH-MAIN"), None)
        prod_wh = next((w for w in rows if w.is_default_production or w.warehouse_role == "PRODUCTION" or w.code == "WH-PROD"), None)

        if main_wh:
            main_wh.warehouse_role = "MAIN"
            main_wh.is_default_main = True
            if "Moraiya" not in (main_wh.address or ""):
                main_wh.address = "36 Subhlaxmi Industrial Estate, Vil Moraiya, Changodar"
                main_wh.city = "Ahmedabad"
                main_wh.state = "Gujarat"
                main_wh.pincode = "382213"
                main_wh.latitude = 22.9108
                main_wh.longitude = 72.4048
        else:
            db.add(Warehouse(
                code="WH-MAIN",
                name="Main Warehouse 1",
                type="Main Hub",
                address="36 Subhlaxmi Industrial Estate, Vil Moraiya, Changodar",
                city="Ahmedabad",
                state="Gujarat",
                pincode="382213",
                latitude=22.9108,
                longitude=72.4048,
                marker_color="#C8102E",
                capacity=5000,
                is_active=True,
                warehouse_role="MAIN",
                is_default_main=True,
                is_default_production=False,
            ))

        if prod_wh:
            prod_wh.warehouse_role = "PRODUCTION"
            prod_wh.is_default_production = True
        else:
            # Reuse WH-CENT if present and no WH-PROD exists yet, else create WH-PROD
            cent_wh = next((w for w in rows if w.code == "WH-CENT"), None)
            if cent_wh:
                cent_wh.name = "Production Warehouse 2"
                cent_wh.warehouse_role = "PRODUCTION"
                cent_wh.is_default_production = True
            else:
                db.add(Warehouse(
                    code="WH-PROD",
                    name="Production Warehouse 2",
                    type="Production Store",
                    address="Makarpura GIDC Industrial Estate",
                    city="Vadodara",
                    state="Gujarat",
                    pincode="390010",
                    latitude=22.2587,
                    longitude=73.1869,
                    marker_color="#2563EB",
                    capacity=3000,
                    is_active=True,
                    warehouse_role="PRODUCTION",
                    is_default_main=False,
                    is_default_production=True,
                ))

        await db.commit()
    print("Two-Warehouse configurable records ready (Main Warehouse 1 & Production Warehouse 2).")


if __name__ == "__main__":
    asyncio.run(seed())
