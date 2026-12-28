# Two-Warehouse Material Management System — Implementation Plan

> **Status:** Planning Only — Do not modify source code or database records until approved.  
> **Scope:** Upgrade the existing Warehouse module inside the Job Planning Management System into a connected two-stage workflow (**Warehouse 1 – Main Warehouse** ↔ **Warehouse 2 – Production Warehouse**).

---

## 0. Architecture & Stack Alignment (Important Confirmation)
- **Active Runtime Stack in Workspace:**
  - **Frontend (`client/`):** React 19 + Vite + Tailwind CSS v4 + Recharts + Leaflet + `xlsx` (already installed in [client/package.json](file:///d:/Job-planning/client/package.json)).
  - **Active Backend (`server-py/`):** [vite.config.js](file:///d:/Job-planning/client/vite.config.js) proxies `/api/*` to `http://127.0.0.1:8000` (**FastAPI + PostgreSQL** `job_planning_db`), where `jobs`, `users`, `departments`, and the Phase-1 warehouse tables already live.
  - **Legacy Node Backend (`server/`):** Express + Mongoose (MongoDB `swati_switchgears_db` on port `3005`).
- **Recommended Path:** Implement the Two-Warehouse workflow in the active **`server-py` (FastAPI + PostgreSQL)** backend so it shares the same database, JWT auth, and `jobs` / `users` tables without breaking existing Job Register, Production, or Dispatch workflows. *(If you specifically want to switch the entire app back to `server/` Express + MongoDB, let me know before implementation; all schemas/endpoints below map 1:1 to either.)*

---

## 1. Two-Warehouse Structure & Storage Granularity
Seed/configure two primary warehouses (configurable by Admin, with ability to add more later):
1. **Warehouse 1 – Main Warehouse (`WH-MAIN`, `warehouse_role='MAIN'`):**
   - Central storage for purchased/incoming raw materials, Excel opening-stock imports, stock corrections, transfers to Warehouse 2, and receipt/inspection of unused returns.
   - Tracks: `total`, `available`, `reserved`, `blocked` (pending QC), and `returned` stock.
2. **Warehouse 2 – Production Warehouse (`WH-PROD`, `warehouse_role='PRODUCTION'`):**
   - Receives in-transit transfers from Main Warehouse 1, stores job-wise production material, tracks production issues, consumption, unused quantities, scrap, and sends unused material back to Main Warehouse 1.
3. **Internal Storage Locations (Separate from GPS):**
   - Every `warehouse_inventory` record tracks `rack`, `shelf`, `bin`, and `barcode` (QR/barcode code) independently of the warehouse's geographical `latitude`/`longitude`.

---

## 2. Database Schema Changes (`server-py/app/models/warehouse.py`)

Extend existing warehouse tables and add workflow-specific tables (all with PostgreSQL ACID transactions & `SELECT ... FOR UPDATE` row locks):

1. **`warehouses` (Extend):**
   - Add `warehouse_role` (`MAIN` | `PRODUCTION` | `AUXILIARY`), `is_default_main` (bool), `is_default_production` (bool).
2. **`materials` (Extend):**
   - Add `barcode` (unique nullable, indexed), `is_raw_material` (bool, separate from finished goods).
3. **`warehouse_inventory` (Extend):**
   - Add `blocked_quantity` (`>= 0`, uninspected/QC-hold stock), `in_transit_quantity` (`>= 0`), `returned_quantity` (`>= 0`), `shelf` (`String(50)`), `bin` (`String(50)`). *(Existing `rack_location` acts as `rack`.)*
   - Keep `CHECK (quantity >= 0)`, `CHECK (reserved_quantity >= 0)`, `CHECK (blocked_quantity >= 0)`, `CHECK (in_transit_quantity >= 0)`.
4. **`material_imports` (New — Excel/CSV Import Audit):**
   - `id`, `file_name`, `status` (`PREVIEW` | `APPROVED` | `REJECTED`), `total_rows`, `success_rows`, `failed_rows`, `preview_json` (parsed rows + validation errors), `failed_rows_json`, `uploaded_by_user_id`, `uploaded_by_name`, `approved_by_user_id`, `approved_by_name`, `approved_at`, `created_at`.
5. **`job_boms` (New — Step 2 Job BOM & Requirement):**
   - `id`, `job_id` (FK → `jobs.id`), `job_number`, `material_id` (FK → `materials.id`), `required_qty`, `source_file_name`, `uploaded_by`, `status` (`DRAFT` | `APPROVED`), `created_at`, `updated_at`.
6. **`warehouse_transfers` (New — Step 3 In-Transit WH1 ↔ WH2 Transfers):**
   - `id`, `transfer_ref` (unique, e.g. `TR-2612-001`), `direction` (`MAIN_TO_PROD` | `PROD_TO_MAIN_RETURN`), `from_warehouse_id`, `to_warehouse_id`, `job_id` (nullable), `job_number`, `material_id`, `requested_qty`, `dispatched_qty`, `received_qty`, `status` (`REQUESTED` | `APPROVED` | `IN_TRANSIT` | `RECEIVED` | `PARTIAL` | `CANCELLED`), `requested_by`, `approved_by`, `dispatched_by`, `dispatched_at`, `received_by`, `received_at`, `storage_location` (`rack/shelf/bin`), `notes`, `created_at`.
7. **`production_consumptions` (New — Step 5 Consumption & Scrap):**
   - `id`, `job_id`, `job_number`, `material_id`, `warehouse_id` (WH2), `issued_qty`, `consumed_qty`, `unused_qty`, `scrap_qty`, `additional_required_qty`, `remarks`, `document_url`, `recorded_by`, `created_at`.
8. **`material_returns` (New — Step 6 Unused Return & QC Inspection):**
   - `id`, `return_ref` (unique, e.g. `RET-2612-001`), `job_id`, `job_number`, `material_id`, `from_warehouse_id` (auto-default WH2), `to_warehouse_id` (auto-default WH1), `return_qty`, `accepted_reusable_qty`, `blocked_inspection_qty`, `scrap_rejected_qty`, `return_reason`, `status` (`REQUESTED` | `VERIFIED_WH2` | `IN_TRANSIT` | `RECEIVED_WH1` | `QC_PENDING` | `QC_COMPLETED`), `requested_by`, `verified_by`, `received_by`, `qc_inspected_by`, `qc_notes`, `created_at`, `updated_at`.
9. **`job_reconciliations` (New — Step 7 & Section 9):**
   - `id`, `job_id`, `job_number`, `material_id`, `bom_required_qty`, `issued_qty`, `consumed_qty`, `returned_qty`, `scrap_qty`, `variance_qty` (`issued - (consumed + returned + scrap)`), `status` (`OPEN` | `BALANCED` | `APPROVED_WITH_VARIANCE`), `approved_by`, `approval_notes`, `closed_at`.

---

## 3. Complete 7-Step Backend API Plan (`server-py/app/api/v1/warehouse.py` + `warehouse_workflow.py`)

Create a dedicated router `server-py/app/api/v1/warehouse_workflow.py` (mounted at `/api/warehouse`) alongside existing `warehouse.py`:

### Step 1 — Direct Material Excel/CSV Import
- `GET /api/warehouse/imports/template` — Generates downloadable `.xlsx` template (`Material Code`, `Material Name`, `Category`, `Unit`, `Warehouse`, `Rack`, `Shelf`, `Bin`, `Opening Qty`).
- `POST /api/warehouse/imports/preview` — Accepts `.xlsx`/`.csv` (or parsed JSON rows), validates codes, units, quantities, checks duplicates and existing Material Master matches, saves `PREVIEW` batch in `material_imports`, returns valid + invalid rows.
- `POST /api/warehouse/imports/{import_id}/approve` — Admin approves import: updates/creates `materials` (only missing ones if allowed) and adds opening balances into Main Warehouse 1 with `OPENING_IMPORT` records in `material_transactions` (never silently overwriting existing stock).
- `GET /api/warehouse/imports/history` & `GET /api/warehouse/imports/{import_id}/failed-csv`.

### Step 2 — Job BOM Upload & Requirement
- `POST /api/warehouse/jobs/{job_id}/bom/upload` — Design uploads BOM Excel; auto-links `job_number`, `client_name`, `project_name`, `panel_name`, `qty`, `responsible_engg_name`; matches Material Master codes; returns required qty vs Main Warehouse 1 `available_quantity`.
- `POST /api/warehouse/jobs/{job_id}/bom/approve` — Approves BOM and reserves stock if configured.

### Step 3 — Two-Stage Transfer (WH1 → WH2 with In-Transit)
- `POST /api/warehouse/transfers/request` — Creates transfer request (`REQUESTED`).
- `POST /api/warehouse/transfers/{id}/approve-dispatch` — WH1/Admin approves & dispatches: decrements WH1 `available` (`quantity`), increments WH2 `in_transit_quantity`, generates `transfer_ref`, sets `IN_TRANSIT`.
- `POST /api/warehouse/transfers/{id}/receive` — WH2 employee confirms received qty + `rack/shelf/bin`: decrements `in_transit_quantity`, increments WH2 `quantity`, logs `TRANSFER_RECEIPT` transaction.

### Step 4 & 5 — Production Issue & Consumption
- `GET /api/warehouse/production/eligible?jobId=...` — Lists WH2 available & BOM-approved materials for a job.
- `POST /api/warehouse/production/issue` — Supports partial issues; blocks issuing beyond eligible WH2 stock unless Admin override; logs `PRODUCTION_ISSUE`.
- `POST /api/warehouse/production/consumption` — Records `consumed_qty`, `unused_qty`, `scrap_qty`, `additional_required_qty`, remarks, and optional document.

### Step 6 — Unused Material Return (Auto WH2 → WH1 + QC)
- `POST /api/warehouse/returns/request` — Auto-defaults `from_warehouse_id` = WH2 (`PRODUCTION`) and `to_warehouse_id` = WH1 (`MAIN`).
- `POST /api/warehouse/returns/{id}/verify-wh2` — WH2 verifies & dispatches return (`IN_TRANSIT`).
- `POST /api/warehouse/returns/{id}/receive-wh1` — WH1 receives returned material into `blocked_quantity` (`QC_PENDING`).
- `POST /api/warehouse/returns/{id}/qc-inspect` — QC classifies qty into `accepted_reusable_qty` (moves to WH1 `available`), `blocked_inspection_qty`, and `scrap_rejected_qty`, preserving `job_number` and `return_ref`.

### Step 7 & Section 9 — Reconciliation & Global Search
- `GET /api/warehouse/jobs/{job_id}/material-summary` — Full job-level matrix (BOM Required, WH1 Avail, WH2 Avail, Transferred, Issued, Consumed, Unused, Returned, Scrap, Variance) + timeline.
- `POST /api/warehouse/jobs/{job_id}/reconcile` — Enforces `Issued = Consumed + Returned + Scrap + Variance`; blocks closing if `variance != 0` without Admin/Management approval; releases remaining reservations.
- `GET /api/warehouse/search?q=...` — Global search across material name, code, category, job number, warehouse, rack, shelf, bin, and QR/barcode.
- `GET /api/warehouse/dashboard/alerts` — Returns all 6 alert groups: low stock, material shortage, pending transfer approval, awaiting WH2 receipt (`IN_TRANSIT`), uninspected returns (`QC_PENDING`), and scrap approval pending.

---

## 4. Frontend Implementation Plan (`client/src/`)

Preserve existing white/light ERP theme, `#C8102E` red accent, compact tables, and existing modules:

1. **Isolated `WAREHOUSE` Sidebar Section & Warehouse Tools ([Layout.jsx](file:///d:/Job-planning/client/src/layouts/Layout.jsx)):**
   - Remove any `!isKeval` restriction so **Keval V Shah** (Superadmin) and all authorized Admin / Department users see the dedicated **`WAREHOUSE TOOLS`** sidebar section (separate from `DEPARTMENTS` and `MANAGEMENT & AUDIT`):
     - `Warehouse Dashboard & GPS` (`/admin/warehouse` or `/warehouse`)
     - `Warehouse 1` (dynamically displays the Admin-configured name for `MAIN` warehouse, e.g. `Main Warehouse 1` — Import, Stock, Dispatch to WH2, Return Receipts)
     - `Warehouse 2` (dynamically displays the Admin-configured name for `PRODUCTION` warehouse, e.g. `Production Warehouse 2` — Receive from WH1, Job Issue, Consumption, Return to WH1)
     - `Material Search & Import` (Global Rack/Shelf/Bin search + Direct Excel/CSV Import)
     - `Warehouse Settings` (Admin configuration for Warehouse names, addresses, GPS coordinates, managers, and capacity)

   - **Editable Warehouse Names & Dynamic Propagation:**
     - Inside **Warehouse Settings** (`WarehouseSettingsPanel.jsx`), Admin can edit the **Warehouse Name** (e.g., renaming Warehouse 1 or Warehouse 2), address, GPS coordinates, manager, contact, and active status, or add additional warehouses.
     - Editing a warehouse name preserves its `id` and `code`, and automatically updates its display name across the **Sidebar**, Dashboard cards, GPS map markers, Transfers, Returns, Job Detail, and Reports.

2. **Main Warehouse 1 — Two Clear Working Processes (`MainWarehousePanel.jsx`):**
   - **Process 1 (Inbound — Direct Material Excel Import & Return Receipt):**
     - Dedicated **Import Material** button (`MaterialImportModal.jsx`) supporting `.xlsx` / `.csv` upload, downloadable template, column mapping, validation, duplicate check, preview, Admin approval, import history, and failed-row CSV download.
     - Receives unused material returned from Production Warehouse 2 and routes it through QC Inspection (`Reusable` → Available, `Hold` → Blocked, `Damaged` → Scrap).
   - **Process 2 (Outbound — Send to Production Warehouse 2):**
     - Approves Job BOM transfer requests and dispatches material to **Warehouse 2** (`In-Transit` until Warehouse 2 confirms receipt).

3. **Production Warehouse 2 — Issue, Consumption & Default Return to Main Warehouse 1 (`ProductionWarehousePanel.jsx`):**
   - Displays materials received from Main Warehouse 1 by Job Number.
   - Records **Production Issue** (partial or full), **Consumption** (`Consumed`, `Unused`, `Scrap`, `Additional Required`), and links cleanly with existing **Finished Product Dispatch**.
   - **Default Return to Main Warehouse 1 (`ReturnQcPanel.jsx`):** Any unused material in Warehouse 2 defaults automatically to `Source: Warehouse 2 – Production Warehouse` → `Destination: Warehouse 1 – Main Warehouse` (no manual warehouse selection needed) → WH2 Verification → Return Transfer → WH1 Receipt → QC Inspection.

4. **Admin Original GPS Location Tracking & Global Material Search:**
   - **GPS Warehouse Map ([WarehouseGpsMap.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseGpsMap.jsx)):** Displays **actual Admin-saved GPS coordinates** (`latitude`, `longitude`, address, manager) for Main Warehouse 1 and Production Warehouse 2 on Leaflet + OpenStreetMap, showing stock summary, pending inward/outward/returns, clickable markers, and route/directions between the two warehouses (no simulated/fake GPS).
   - **Global Material Search (`GlobalMaterialSearch.jsx`):** Search across Material Name, Code, Category, Job Number, Warehouse, Rack, Shelf, Bin, and QR/Barcode; clicking any material shows stock across both warehouses, reserved/available/issued/in-transit quantities, exact storage location, and movement history.

2. **Job Detail Integration ([JobDetail.jsx](file:///d:/Job-planning/client/src/jobs/JobDetail.jsx) & [UserJobDetail.jsx](file:///d:/Job-planning/client/src/jobs/UserJobDetail.jsx)):**
   - Add a **`Material Management`** tab (`client/src/jobs/components/job-detail/JobMaterialManagementTab.jsx`):
     - Design BOM Excel upload + matching preview.
     - Job-wise table: BOM Required, WH1 Avail, WH2 Avail, Transferred, Issued, Consumed, Unused, Returned, Scrap, Variance.
     - Reconciliation status & Admin variance approval + Job Material Timeline.

3. **Role-Based Permissions ([App.jsx](file:///d:/Job-planning/client/src/App.jsx), [Layout.jsx](file:///d:/Job-planning/client/src/layouts/Layout.jsx), and backend deps):**
   - Enforce permissions cleanly per role: `Admin`, `Warehouse 1`, `Warehouse 2`, `Design` (BOM upload), `Procurement` (shortages), `Production` (issue/consumption/return request), `QC` (return inspection), `Management` (approvals/reports).

---

## 5. Exact Files to Create / Modify (Upon Approval)
- **Backend (`server-py/`):**
  - Modify: `app/models/warehouse.py`, `app/models/__init__.py`, `app/main.py`, `app/api/v1/warehouse.py`
  - Create: `app/api/v1/warehouse_workflow.py`, `scripts/migrate_two_warehouse.py`, `scripts/seed_two_warehouse.py`
- **Frontend (`client/src/`):**
  - Modify: `pages/WarehousePage.jsx`, `services/warehouseApi.js`, `jobs/JobDetail.jsx`, `jobs/UserJobDetail.jsx`, `layouts/Layout.jsx`
  - Create: `warehouse/GlobalMaterialSearch.jsx`, `warehouse/MaterialImportModal.jsx`, `warehouse/WarehouseWorkflowTabs.jsx`, `warehouse/TransferWorkflowPanel.jsx`, `warehouse/ProductionIssueConsumptionPanel.jsx`, `warehouse/ReturnQcPanel.jsx`, `jobs/components/job-detail/JobMaterialManagementTab.jsx`

---

## 6. Verification Plan (After Approval)
1. Run `migrate_two_warehouse.py` and `seed_two_warehouse.py` (2 configurable warehouses: Main Warehouse 1 & Production Warehouse 2, zero dummy stock).
2. Test end-to-end 7-step flow: Excel Import → BOM Upload → WH1→WH2 Transfer (in-transit → receipt) → Production Issue → Consumption → Unused Return (WH2→WH1) → QC Inspection → Reconciliation.
3. Verify negative-stock prevention, duplicate-reference prevention, and zero impact on existing Job Register, Production Dashboard, and Dispatch workflows.
4. Run `npm run build` and `npm run lint` in `client/`.
