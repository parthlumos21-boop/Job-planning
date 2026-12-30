"""
Idempotent additive schema migration helper.

Ensures columns, constraints, and indexes added after initial table creation
exist in PostgreSQL without dropping or modifying existing data.
"""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection


CORE_STATEMENTS = [
    "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS client_status VARCHAR(50) DEFAULT ''",
    "ALTER TABLE accounts ADD COLUMN IF NOT EXISTS access_profile JSONB DEFAULT '{}'::jsonb",
    "ALTER TABLE users ADD COLUMN IF NOT EXISTS access_profile JSONB DEFAULT '{}'::jsonb",
]

WAREHOUSE_STATEMENTS = [
    # migrate_warehouse.py
    "ALTER TABLE warehouses ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(50) DEFAULT ''",
    "ALTER TABLE materials ADD COLUMN IF NOT EXISTS default_purchase_location VARCHAR(255) DEFAULT ''",
    "ALTER TABLE material_transactions ADD COLUMN IF NOT EXISTS purchase_location VARCHAR(255) DEFAULT ''",
    "ALTER TABLE material_transactions ADD COLUMN IF NOT EXISTS vendor_name VARCHAR(255) DEFAULT ''",
    # migrate_two_warehouse.py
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
    # migrate_material_management.py
    "ALTER TABLE materials ADD COLUMN IF NOT EXISTS specification TEXT DEFAULT ''",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS file_hash VARCHAR(64)",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS import_type VARCHAR(30) DEFAULT 'BOM' NOT NULL",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS job_number VARCHAR(100) DEFAULT ''",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS panel_type VARCHAR(150) DEFAULT ''",
    "ALTER TABLE material_imports ADD COLUMN IF NOT EXISTS warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL",
    "CREATE INDEX IF NOT EXISTS ix_material_imports_file_hash ON material_imports (file_hash)",
    "CREATE INDEX IF NOT EXISTS ix_material_imports_job_number ON material_imports (job_number)",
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
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS panel_type VARCHAR(150) DEFAULT ''",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS required_qty NUMERIC(14,2) DEFAULT 0 NOT NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS shortage_qty NUMERIC(14,2) DEFAULT 0 NOT NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS import_id INTEGER REFERENCES material_imports(id) ON DELETE SET NULL",
    "ALTER TABLE material_allocations ADD COLUMN IF NOT EXISTS reservation_status VARCHAR(30) DEFAULT 'RESERVED' NOT NULL",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_panel_type ON material_allocations (panel_type)",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_reservation_status ON material_allocations (reservation_status)",
    "CREATE INDEX IF NOT EXISTS ix_material_allocations_import_id ON material_allocations (import_id)",
    "ALTER TABLE warehouse_transfers ADD COLUMN IF NOT EXISTS received_by_user_id INTEGER",
    "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS site_label VARCHAR(255)",
    "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS site_latitude DOUBLE PRECISION",
    "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS site_longitude DOUBLE PRECISION",
    "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS site_place_id VARCHAR(255)",
]


async def ensure_schema(conn: AsyncConnection) -> None:
    """Apply all idempotent additive schema updates on an open connection."""
    for stmt in CORE_STATEMENTS + WAREHOUSE_STATEMENTS:
        await conn.execute(text(stmt))


async def ensure_warehouse_schema(conn: AsyncConnection) -> None:
    """Apply idempotent warehouse and material schema updates on an open connection."""
    for stmt in WAREHOUSE_STATEMENTS:
        await conn.execute(text(stmt))
