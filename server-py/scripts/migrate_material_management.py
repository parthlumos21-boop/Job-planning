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

from sqlalchemy import text
from app.db.session import engine
from app.db.base import Base
import app.models  # noqa: F401


STATEMENTS = [
    # 1. materials.specification
    "ALTER TABLE materials ADD COLUMN IF NOT EXISTS specification TEXT DEFAULT ''",
    # 2. material_imports extensions
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS file_hash VARCHAR(64)",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS import_type VARCHAR(30) DEFAULT 'BOM' NOT NULL",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS job_number VARCHAR(100) DEFAULT ''",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS panel_type VARCHAR(150) DEFAULT ''",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL",
    "CREATE INDEX IF NOT EXISTS ix_material_imports_file_hash ON material_imports (file_hash)",
    "CREATE INDEX IF NOT EXISTS ix_material_imports_job_number ON material_imports (job_number)",
    # 3. job_boms.panel_type + updated unique constraint
    "ALTER TABLE job_boms ADD COLUMN IF NOT EXISTS panel_type VARCHAR(150) DEFAULT 'GENERAL' NOT NULL",
    "CREATE INDEX IF NOT EXISTS ix_job_boms_panel_type ON job_boms (panel_type)",
    "ALTER TABLE job_boms DROP CONSTRAINT IF EXISTS uq_job_bom_material",
    """
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_job_bom_panel_material'
      ) THEN
        ALTER TABLE job_boms ADD CONSTRAINT uq_job_bom_panel_material
          UNIQUE (job_id, panel_type, material_id);
      END IF;
    END $$;
    """,
    # 4. material_allocations extensions
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS panel_type VARCHAR(150) DEFAULT ''",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS required_qty NUMERIC(14,2) DEFAULT 0 NOT NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS shortage_qty NUMERIC(14,2) DEFAULT 0 NOT NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS import_id INTEGER REFERENCES material_imports(id) ON DELETE SET NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS reservation_status VARCHAR(30) DEFAULT 'RESERVED' NOT NULL",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_panel_type ON material_allocations (panel_type)",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_reservation_status ON material_allocations (reservation_status)",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_import_id ON material_allocations (import_id)",
]


async def run():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        for stmt in STATEMENTS:
            await conn.execute(text(stmt))
    print("Migration complete: material_management schema ready.")


if __name__ == "__main__":
    asyncio.run(run())
