"""Idempotent migration script for Two-Warehouse Material Management tables & columns."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text
from app.db.session import engine
from app.db.base import Base
import app.models  # noqa: F401


async def migrate():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        stmts = [
            "ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS warehouse_role VARCHAR(30) DEFAULT 'AUXILIARY'",
            "ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS is_default_main BOOLEAN DEFAULT FALSE",
            "ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS is_default_production BOOLEAN DEFAULT FALSE",
            "ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS capacity_unit VARCHAR(30) DEFAULT 'units'",
            "ALTER TABLE materials ADD COLUMN IF NOT EXISTS barcode VARCHAR(120)",
            "ALTER TABLE materials ADD COLUMN IF NOT EXISTS is_raw_material BOOLEAN DEFAULT TRUE",
            "ALTER TABLE warehouse_inventory ADD COLUMN IF NOT EXISTS blocked_quantity NUMERIC(14,2) DEFAULT 0",
            "ALTER TABLE warehouse_inventory ADD COLUMN IF NOT EXISTS in_transit_quantity NUMERIC(14,2) DEFAULT 0",
            "ALTER TABLE warehouse_inventory ADD COLUMN IF NOT EXISTS returned_quantity NUMERIC(14,2) DEFAULT 0",
            "ALTER TABLE warehouse_inventory ADD COLUMN IF NOT EXISTS shelf VARCHAR(50) DEFAULT ''",
            "ALTER TABLE warehouse_inventory ADD COLUMN IF NOT EXISTS bin VARCHAR(50) DEFAULT ''",
        ]
        for sql in stmts:
            await conn.execute(text(sql))
    print("Two-Warehouse migration completed successfully.")


if __name__ == "__main__":
    asyncio.run(migrate())
