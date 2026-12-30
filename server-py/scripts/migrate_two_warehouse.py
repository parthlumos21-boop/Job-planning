"""Idempotent migration script for Two-Warehouse Material Management tables & columns."""
import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.db.session import engine
from app.db.base import Base
from app.db.ensure_schema import ensure_warehouse_schema
import app.models  # noqa: F401


async def migrate():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_warehouse_schema(conn)
    print("Two-Warehouse migration completed successfully.")


if __name__ == "__main__":
    asyncio.run(migrate())
