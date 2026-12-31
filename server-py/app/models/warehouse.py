from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    Text,
    Numeric,
    Float,
    ForeignKey,
    UniqueConstraint,
    CheckConstraint,
    Index,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from app.db.base import Base


class Warehouse(Base):
    __tablename__ = "warehouses"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(50), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    type = Column(String(100), default="General")
    address = Column(Text, default="")
    city = Column(String(100), default="", index=True)
    state = Column(String(100), default="Gujarat")
    pincode = Column(String(20), default="")
    latitude = Column(Float, nullable=False, default=23.0225)
    longitude = Column(Float, nullable=False, default=72.5714)
    marker_color = Column(String(20), default="#C8102E")
    image_url = Column(Text, default="")
    manager_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    manager_name = Column(String(200), default="")
    contact_phone = Column(String(50), default="")
    capacity = Column(Numeric(14, 2), default=1000)
    capacity_unit = Column(String(30), default="units")
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    warehouse_role = Column(String(30), default="AUXILIARY", nullable=False, index=True)  # MAIN, PRODUCTION, AUXILIARY
    is_default_main = Column(Boolean, default=False, nullable=False)
    is_default_production = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Material(Base):
    __tablename__ = "materials"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(100), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False, index=True)
    category = Column(String(100), nullable=False, default="Others", index=True)
    unit = Column(String(50), nullable=False, default="pcs")
    minimum_stock = Column(Numeric(14, 3), nullable=False, default=10)
    reorder_quantity = Column(Numeric(14, 3), nullable=False, default=25)
    unit_cost = Column(Numeric(14, 2), nullable=False, default=0)
    default_purchase_location = Column(String(255), default="")
    barcode = Column(String(120), unique=True, nullable=True, index=True)
    is_raw_material = Column(Boolean, default=True, nullable=False)
    specification = Column(Text, default="")
    description = Column(Text, default="")
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class WarehouseInventory(Base):
    __tablename__ = "warehouse_inventory"
    __table_args__ = (
        UniqueConstraint("warehouse_id", "material_id", name="uq_warehouse_material"),
        CheckConstraint("quantity >= 0", name="ck_wh_inv_qty_non_negative"),
        CheckConstraint("reserved_quantity >= 0", name="ck_wh_inv_res_non_negative"),
        CheckConstraint("blocked_quantity >= 0", name="ck_wh_inv_blk_non_negative"),
        CheckConstraint("in_transit_quantity >= 0", name="ck_wh_inv_tr_non_negative"),
    )

    id = Column(Integer, primary_key=True, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity = Column(Numeric(14, 3), nullable=False, default=0)
    reserved_quantity = Column(Numeric(14, 3), nullable=False, default=0)
    blocked_quantity = Column(Numeric(14, 3), nullable=False, default=0)
    in_transit_quantity = Column(Numeric(14, 3), nullable=False, default=0)
    returned_quantity = Column(Numeric(14, 3), nullable=False, default=0)
    rack_location = Column(String(100), default="")
    shelf = Column(String(50), default="")
    bin = Column(String(50), default="")
    last_movement_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MaterialTransaction(Base):
    __tablename__ = "material_transactions"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_mat_tx_qty_positive"),
        Index("ix_mat_tx_created_desc", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    idempotency_key = Column(String(120), unique=True, nullable=True, index=True)
    transaction_type = Column(String(40), nullable=False, index=True)  # INWARD, OUTWARD, TRANSFER, ADJUSTMENT, ALLOCATION_ISSUE
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    from_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True)
    to_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True)
    quantity = Column(Numeric(14, 3), nullable=False)
    balance_after_from = Column(Numeric(14, 3), nullable=True)
    balance_after_to = Column(Numeric(14, 3), nullable=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), default="")
    project_name = Column(String(255), default="")
    department = Column(String(100), default="")
    reference_no = Column(String(120), default="")
    purchase_location = Column(String(255), default="")
    vendor_name = Column(String(255), default="")
    notes = Column(Text, default="")
    performed_by_user_id = Column(Integer, nullable=True)
    performed_by_name = Column(String(200), default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class MaterialRequest(Base):
    __tablename__ = "material_requests"

    id = Column(Integer, primary_key=True, index=True)
    request_number = Column(String(80), unique=True, nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    project_name = Column(String(255), default="")
    customer_name = Column(String(255), default="")
    department = Column(String(100), nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False)
    items_json = Column(JSONB, nullable=False, default=list)
    status = Column(String(40), nullable=False, default="PENDING", index=True)
    requested_by_user_id = Column(Integer, nullable=True)
    requested_by_name = Column(String(200), default="")
    approved_by_user_id = Column(Integer, nullable=True)
    approved_by_name = Column(String(200), default="")
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MaterialAllocation(Base):
    __tablename__ = "material_allocations"

    id = Column(Integer, primary_key=True, index=True)
    request_id = Column(Integer, ForeignKey("material_requests.id", ondelete="CASCADE"), nullable=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    project_name = Column(String(255), default="")
    customer_name = Column(String(255), default="")
    department = Column(String(100), default="")
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False)
    allocated_qty = Column(Numeric(14, 3), nullable=False, default=0)
    issued_qty = Column(Numeric(14, 3), nullable=False, default=0)
    remaining_qty = Column(Numeric(14, 3), nullable=False, default=0)
    panel_type = Column(String(150), default="", index=True)
    required_qty = Column(Numeric(14, 3), nullable=False, default=0)
    shortage_qty = Column(Numeric(14, 3), nullable=False, default=0)
    import_id = Column(Integer, ForeignKey("material_imports.id", ondelete="SET NULL"), nullable=True, index=True)
    reservation_status = Column(String(30), nullable=False, default="RESERVED", index=True)  # RESERVED, PARTIAL, SHORTAGE, RELEASED
    status = Column(String(40), nullable=False, default="ALLOCATED", index=True)
    allocated_by = Column(String(200), default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class StockAlert(Base):
    __tablename__ = "stock_alerts"

    id = Column(Integer, primary_key=True, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="CASCADE"), nullable=False, index=True)
    current_stock = Column(Numeric(14, 3), nullable=False, default=0)
    minimum_stock = Column(Numeric(14, 3), nullable=False, default=0)
    severity = Column(String(30), nullable=False, default="LOW", index=True)  # LOW, CRITICAL, OUT_OF_STOCK
    status = Column(String(30), nullable=False, default="OPEN", index=True)  # OPEN, ACKNOWLEDGED, RESOLVED
    triggered_at = Column(DateTime(timezone=True), server_default=func.now())
    resolved_at = Column(DateTime(timezone=True), nullable=True)


class MaterialImport(Base):
    __tablename__ = "material_imports"

    id = Column(Integer, primary_key=True, index=True)
    file_name = Column(String(255), nullable=False)
    file_hash = Column(String(64), nullable=True, index=True)
    import_type = Column(String(30), nullable=False, default="BOM")  # MASTER, BOM
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), default="", index=True)
    panel_type = Column(String(150), default="")
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(30), nullable=False, default="PREVIEW", index=True)  # PREVIEW, APPROVED, REJECTED
    total_rows = Column(Integer, nullable=False, default=0)
    success_rows = Column(Integer, nullable=False, default=0)
    failed_rows = Column(Integer, nullable=False, default=0)
    preview_json = Column(JSONB, nullable=False, default=list)
    failed_rows_json = Column(JSONB, nullable=False, default=list)
    uploaded_by_user_id = Column(Integer, nullable=True)
    uploaded_by_name = Column(String(200), default="")
    approved_by_user_id = Column(Integer, nullable=True)
    approved_by_name = Column(String(200), default="")
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class JobBom(Base):
    __tablename__ = "job_boms"
    __table_args__ = (
        UniqueConstraint("job_id", "panel_type", "material_id", name="uq_job_bom_panel_material"),
    )

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    panel_type = Column(String(150), nullable=False, default="GENERAL", index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    required_qty = Column(Numeric(14, 2), nullable=False, default=0)
    source_file_name = Column(String(255), default="")
    uploaded_by = Column(String(200), default="")
    status = Column(String(30), nullable=False, default="DRAFT", index=True)  # DRAFT, APPROVED
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class WarehouseTransfer(Base):
    __tablename__ = "warehouse_transfers"

    id = Column(Integer, primary_key=True, index=True)
    transfer_ref = Column(String(80), unique=True, nullable=False, index=True)
    direction = Column(String(40), nullable=False, default="MAIN_TO_PROD", index=True)
    from_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False, index=True)
    to_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), default="", index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    requested_qty = Column(Numeric(14, 3), nullable=False, default=0)
    dispatched_qty = Column(Numeric(14, 3), nullable=False, default=0)
    received_qty = Column(Numeric(14, 3), nullable=False, default=0)
    status = Column(String(30), nullable=False, default="REQUESTED", index=True)
    requested_by = Column(String(200), default="")
    approved_by = Column(String(200), default="")
    dispatched_by = Column(String(200), default="")
    dispatched_at = Column(DateTime(timezone=True), nullable=True)
    received_by = Column(String(200), default="")
    received_by_user_id = Column(Integer, nullable=True)
    received_at = Column(DateTime(timezone=True), nullable=True)
    storage_location = Column(String(150), default="")
    notes = Column(Text, default="")
    receipt_history_json = Column(JSONB, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class ProductionConsumption(Base):
    __tablename__ = "production_consumptions"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False)
    issued_qty = Column(Numeric(14, 3), nullable=False, default=0)
    consumed_qty = Column(Numeric(14, 3), nullable=False, default=0)
    unused_qty = Column(Numeric(14, 3), nullable=False, default=0)
    scrap_qty = Column(Numeric(14, 3), nullable=False, default=0)
    additional_required_qty = Column(Numeric(14, 3), nullable=False, default=0)
    remarks = Column(Text, default="")
    document_url = Column(Text, default="")
    recorded_by = Column(String(200), default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class MaterialReturn(Base):
    __tablename__ = "material_returns"

    id = Column(Integer, primary_key=True, index=True)
    return_ref = Column(String(80), unique=True, nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    from_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False)
    to_warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False)
    return_qty = Column(Numeric(14, 3), nullable=False, default=0)
    accepted_reusable_qty = Column(Numeric(14, 3), nullable=False, default=0)
    blocked_inspection_qty = Column(Numeric(14, 3), nullable=False, default=0)
    scrap_rejected_qty = Column(Numeric(14, 3), nullable=False, default=0)
    return_reason = Column(Text, default="")
    status = Column(String(30), nullable=False, default="REQUESTED", index=True)
    requested_by = Column(String(200), default="")
    verified_by = Column(String(200), default="")
    verified_by_user_id = Column(Integer, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    verification_notes = Column(Text, default="")
    received_by = Column(String(200), default="")
    received_by_user_id = Column(Integer, nullable=True)
    received_at = Column(DateTime(timezone=True), nullable=True)
    qc_inspected_by = Column(String(200), default="")
    qc_notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class JobReconciliation(Base):
    __tablename__ = "job_reconciliations"
    __table_args__ = (
        UniqueConstraint("job_id", "material_id", name="uq_job_recon_material"),
    )

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    job_number = Column(String(100), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    bom_required_qty = Column(Numeric(14, 2), nullable=False, default=0)
    issued_qty = Column(Numeric(14, 2), nullable=False, default=0)
    consumed_qty = Column(Numeric(14, 2), nullable=False, default=0)
    returned_qty = Column(Numeric(14, 2), nullable=False, default=0)
    scrap_qty = Column(Numeric(14, 2), nullable=False, default=0)
    variance_qty = Column(Numeric(14, 2), nullable=False, default=0)
    status = Column(String(40), nullable=False, default="OPEN", index=True)
    approved_by = Column(String(200), default="")
    approval_notes = Column(Text, default="")
    closed_at = Column(DateTime(timezone=True), nullable=True)


class PurchaseRequirement(Base):
    __tablename__ = "purchase_requirements"

    id = Column(Integer, primary_key=True, index=True)
    req_ref = Column(String(80), unique=True, nullable=False, index=True)
    allocation_id = Column(Integer, ForeignKey("material_allocations.id", ondelete="SET NULL"), nullable=True, index=True)
    import_id = Column(Integer, ForeignKey("material_imports.id", ondelete="SET NULL"), nullable=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), default="", index=True)
    panel_type = Column(String(150), default="")
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    required_qty = Column(Numeric(14, 2), nullable=False, default=0)
    available_qty = Column(Numeric(14, 2), nullable=False, default=0)
    reserved_qty = Column(Numeric(14, 2), nullable=False, default=0)
    shortage_qty = Column(Numeric(14, 2), nullable=False, default=0)
    status = Column(String(30), nullable=False, default="PENDING", index=True)  # PENDING, ORDERED, FULFILLED, CANCELLED
    created_by = Column(String(200), default="")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MaterialActivityLog(Base):
    __tablename__ = "material_activity_logs"
    __table_args__ = (
        Index("ix_mat_act_created_desc", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    event_type = Column(String(50), nullable=False, index=True)  # EXCEL_UPLOADED, MATERIAL_CREATED, MATERIAL_RESERVED, RESERVATION_RELEASED, SHORTAGE_GENERATED, STOCK_TRANSFERRED
    entity_type = Column(String(50), default="")
    entity_id = Column(Integer, nullable=True)
    job_number = Column(String(100), default="", index=True)
    panel_type = Column(String(150), default="")
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="SET NULL"), nullable=True, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="SET NULL"), nullable=True, index=True)
    quantity = Column(Numeric(14, 2), nullable=True)
    description = Column(Text, default="")
    actor_user_id = Column(Integer, nullable=True)
    actor_name = Column(String(200), default="")
    metadata_json = Column(JSONB, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class WarehouseLocation(Base):
    __tablename__ = "warehouse_locations"

    id = Column(Integer, primary_key=True, index=True)
    warehouse_key = Column(String(10), unique=True, nullable=False, index=True)  # 'W1' | 'W2'
    label = Column(String(200), nullable=False, default="")
    address_note = Column(Text, default="")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    place_id = Column(String(255), nullable=True)
    updated_by = Column(String(200), default="")
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Warehouse1InternalLog(Base):
    __tablename__ = "warehouse1_internal_logs"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_w1_log_qty_positive"),
        Index("ix_w1_logs_created_desc", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    log_ref = Column(String(80), unique=True, nullable=False, index=True)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False, index=True)
    material_id = Column(Integer, ForeignKey("materials.id", ondelete="RESTRICT"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    job_number = Column(String(100), default="")
    panel_name = Column(String(255), default="")
    entry_type = Column(String(30), nullable=False, default="INTERNAL_USE", index=True)  # INTERNAL_USE, DISPATCH
    quantity = Column(Numeric(14, 3), nullable=False)
    site_recipient = Column(String(255), default="")
    invoice_ref_no = Column(String(120), default="")
    amount = Column(Numeric(14, 2), nullable=True)
    remarks = Column(Text, default="")
    status = Column(String(20), nullable=False, default="ACTIVE", index=True)  # ACTIVE, REVERSED
    recorded_by_user_id = Column(Integer, nullable=True)
    recorded_by_name = Column(String(200), default="")
    reversed_by_name = Column(String(200), default="")
    reversed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
