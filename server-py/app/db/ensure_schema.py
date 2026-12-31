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
    # Two-warehouse upgrade: 3-decimal precision + partial receipt & return verification tracking
    "ALTER TABLE materials ALTER COLUMN minimum_stock TYPE NUMERIC(14,3)",
    "ALTER TABLE materials ALTER COLUMN reorder_quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_inventory ALTER COLUMN quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_inventory ALTER COLUMN reserved_quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_inventory ALTER COLUMN blocked_quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_inventory ALTER COLUMN in_transit_quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_inventory ALTER COLUMN returned_quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE material_transactions ALTER COLUMN quantity TYPE NUMERIC(14,3)",
    "ALTER TABLE material_transactions ALTER COLUMN balance_after_from TYPE NUMERIC(14,3)",
    "ALTER TABLE material_transactions ALTER COLUMN balance_after_to TYPE NUMERIC(14,3)",
    "ALTER TABLE material_allocations ALTER COLUMN allocated_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_allocations ALTER COLUMN issued_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_allocations ALTER COLUMN remaining_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_allocations ALTER COLUMN required_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_allocations ALTER COLUMN shortage_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE stock_alerts ALTER COLUMN current_stock TYPE NUMERIC(14,3)",
    "ALTER TABLE stock_alerts ALTER COLUMN minimum_stock TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_transfers ALTER COLUMN requested_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_transfers ALTER COLUMN dispatched_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_transfers ALTER COLUMN received_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE warehouse_transfers ADD COLUMN IF NOT EXISTS receipt_history_json JSONB DEFAULT '[]'::jsonb NOT NULL",
    "ALTER TABLE production_consumptions ALTER COLUMN issued_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE production_consumptions ALTER COLUMN consumed_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE production_consumptions ALTER COLUMN unused_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE production_consumptions ALTER COLUMN scrap_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE production_consumptions ALTER COLUMN additional_required_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_returns ALTER COLUMN return_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_returns ALTER COLUMN accepted_reusable_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_returns ALTER COLUMN blocked_inspection_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_returns ALTER COLUMN scrap_rejected_qty TYPE NUMERIC(14,3)",
    "ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS verified_by_user_id INTEGER",
    "ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ",
    "ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS verification_notes TEXT DEFAULT ''",
    "ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS received_by_user_id INTEGER",
    "ALTER TABLE material_returns ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ",
    # Warehouse 1 Internal Work & Dispatch Log
    """
    CREATE TABLE IF NOT EXISTS warehouse1_internal_logs (
        id SERIAL PRIMARY KEY,
        log_ref VARCHAR(80) UNIQUE NOT NULL,
        warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
        material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
        job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
        job_number VARCHAR(100) DEFAULT '',
        panel_name VARCHAR(255) DEFAULT '',
        entry_type VARCHAR(30) NOT NULL DEFAULT 'INTERNAL_USE',
        quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
        site_recipient VARCHAR(255) DEFAULT '',
        invoice_ref_no VARCHAR(120) DEFAULT '',
        amount NUMERIC(14,2),
        remarks TEXT DEFAULT '',
        status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        recorded_by_user_id INTEGER,
        recorded_by_name VARCHAR(200) DEFAULT '',
        reversed_by_name VARCHAR(200) DEFAULT '',
        reversed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
    )
    """,
    "CREATE INDEX IF NOT EXISTS ix_w1_logs_created_desc ON warehouse1_internal_logs (created_at)",
    "CREATE INDEX IF NOT EXISTS ix_w1_logs_entry_type ON warehouse1_internal_logs (entry_type)",
    "CREATE INDEX IF NOT EXISTS ix_w1_logs_status ON warehouse1_internal_logs (status)",
]


async def ensure_schema(conn: AsyncConnection) -> None:
    """Apply all idempotent additive schema updates on an open connection."""
    for stmt in CORE_STATEMENTS + WAREHOUSE_STATEMENTS:
        await conn.execute(text(stmt))


async def ensure_warehouse_schema(conn: AsyncConnection) -> None:
    """Apply idempotent warehouse and material schema updates on an open connection."""
    for stmt in WAREHOUSE_STATEMENTS:
        await conn.execute(text(stmt))
