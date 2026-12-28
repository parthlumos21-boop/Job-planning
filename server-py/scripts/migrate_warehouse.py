"""Idempotent migration script for Warehouse Management tables & columns in PostgreSQL."""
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
        await conn.execute(
            text("ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(50) DEFAULT ''")
        )
        await conn.execute(
            text("ALTER TABLE materials ADD COLUMN IF NOT EXISTS default_purchase_location VARCHAR(255) DEFAULT ''")
        )
        await conn.execute(
            text("ALTER TABLE material_transactions ADD COLUMN IF NOT EXISTS purchase_location VARCHAR(255) DEFAULT ''")
        )
        await conn.execute(
            text("ALTER TABLE material_transactions ADD COLUMN IF NOT EXISTS vendor_name VARCHAR(255) DEFAULT ''")
        )
    print("Warehouse migration completed successfully.")


if __name__ == "__main__":
    asyncio.run(migrate())
