"""
Idempotent additive migration for Automatic Material Import & Reservation Dashboard.
Safe to run multiple times; never drops existing data or tables.
"""
import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.db.session import engine
from app.db.base import Base
from app.db.ensure_schema import ensure_warehouse_schema
import app.models  # noqa: F401


async def run():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_warehouse_schema(conn)
    print("Migration complete: material_management schema ready.")


if __name__ == "__main__":
    asyncio.run(run())
