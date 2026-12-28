# Warehouse & Materials Management — Complete Upgrade Implementation Plan

> **Status:** Planning Only — Do not modify source code or database records until approved.  
> **Target Route:** `/admin/warehouse` (`http://localhost:5174/admin/warehouse`)  
> **Reference Design:** Industrial dashboard matching [ProductionOverviewPanel.jsx](file:///d:/Job-planning/client/src/dashboard/components/ProductionOverviewPanel.jsx) + Reference Images 1 & 2 (Add New Warehouse modal & Warehouse & Materials dashboard).

---

## 1. Existing Project Analysis
- **Frontend (`client/`):** React 19 + Vite + Tailwind CSS v4 + Recharts + Lucide + Leaflet (`leaflet` installed in `client/package.json`).
  - [App.jsx](file:///d:/Job-planning/client/src/App.jsx) routes `/admin/warehouse` under `AdminOnlyRoute` → [WarehousePage.jsx](file:///d:/Job-planning/client/src/pages/WarehousePage.jsx).
  - [Layout.jsx](file:///d:/Job-planning/client/src/layouts/Layout.jsx) exposes `Warehouse` in the sidebar for `isAdmin` users; [TopHeader.jsx](file:///d:/Job-planning/client/src/components/TopHeader.jsx) displays `Warehouse Dashboard` + `Home → Warehouse` breadcrumb, user profile, search, and notification bell.
- **Backend (`server-py/`):** Python FastAPI + **PostgreSQL** (`job_planning_db`, SQLAlchemy async + `asyncpg`), proxied on `/api` via [vite.config.js](file:///d:/Job-planning/client/vite.config.js) (`http://127.0.0.1:8000`).
  - Existing warehouse tables in [warehouse.py](file:///d:/Job-planning/server-py/app/models/warehouse.py): `warehouses`, `materials`, `warehouse_inventory`, `material_transactions`, `material_requests`, `material_allocations`, `stock_alerts`.
  - Existing router in [warehouse.py](file:///d:/Job-planning/server-py/app/api/v1/warehouse.py) mounted in [main.py](file:///d:/Job-planning/server-py/app/main.py).
  - *(Note: `server/` is a legacy Express/Mongoose service on port `3005`; the active application runs on `server-py` + PostgreSQL. If MongoDB is ever adopted later, GeoJSON `Point` + `2dsphere` index should be used; in PostgreSQL we store `latitude`/`longitude` double precision with btree/spatial indexing.)*

## 2. Existing Warehouse Dashboard Analysis
- Currently [WarehousePage.jsx](file:///d:/Job-planning/client/src/pages/WarehousePage.jsx) renders:
  - 4 KPI cards (`Total Stock Items`, `Material Inward`, `Material Outward`, `Low Stock Items`) instead of the requested **5 KPI cards** (`Total Warehouses`, `Total Material Items`, `Available Stock`, `Reserved Stock`, `Low Stock Items`), and if the API call fails or is loading, KPIs must still remain visibly rendered at the top of the page.
  - `WarehouseSummaryTable` instead of **4 configurable Warehouse Cards** showing capacity, utilization %, manager, GPS coordinates, and Edit / View Details / Directions buttons.
  - Missing **Material Stock Summary** (`In Stock`, `Low Stock`, `Out of Stock` status cards) and **Material Location Table** with direct material search and **Purchase Location** tracking.
  - Missing **Warehouse-wise Material Details** modal/drawer when clicking a warehouse card or map marker.
  - Missing **Recent Production Details** table integration showing Job Number, Panel Name, Material, Warehouse Location, Issued Quantity, Status, and Progress.

## 3. Existing Add Warehouse Modal Analysis
- [WarehouseLocationModal.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseLocationModal.jsx) currently has:
  - Row 1: `Warehouse Code *`, `Warehouse Name *`
  - Row 2: `City *`, `Warehouse Manager`
  - Row 3: `Address`
  - Row 4: `Latitude`, `Longitude`
  - Interactive Leaflet mini-map (click-to-pick) + Marker Color + `Active Location` checkbox + `Cancel` / `Save Warehouse`.
- **Gaps to fix:**
  - Missing **Direct Location Search Bar** above/inside the map picker (`"Search warehouse, address, area, city or PIN code..."`) with autocomplete suggestions, browser GPS ("Use My Location") button, zoom controls, and reverse geocoding to auto-fill `Address` and `City` when a point is clicked on the map.

## 4. GPS Map Replacement & Upgrade Plan (`WarehouseGpsMap.jsx`)
- **Map Header:** Title **"Gujarat Warehouse Locations"**, badge showing total registered locations, `+ Add Warehouse` button, Zoom In (`+`), Zoom Out (`-`), and Full Screen toggle.
- **Map Engine:** Leaflet + OpenStreetMap tiles (no static SVG outline).
- **Markers & Material-Location Tracking on GPS:**
  - Color-coded markers per warehouse; clicking a marker highlights it and opens a **Warehouse-wise Material Details** trigger + Directions action.
  - **Track Material on GPS:** Add a quick **"Track Material / Product on Map"** selector/filter above or alongside the map so selecting any material immediately highlights on the GPS map **which warehouse(s) currently hold that material**, its available/reserved qty at each pin, and its **Purchase Location / Vendor Origin**.

## 5. Direct Address Search Plan
- Add a visible search bar immediately below the map header (and inside `WarehouseLocationModal.jsx`) with placeholder:
  `"Search warehouse, address, area, city or PIN code..."`
- **Behavior:**
  1. Searches registered warehouses locally AND queries backend geocoding proxy (`/api/warehouse/geocode/search?q=...` → OpenStreetMap Nominatim restricted/biased to India/Gujarat).
  2. Displays debounced (350ms) autocomplete dropdown suggestions.
  3. Selecting an address pans/zooms the map to `(lat, lng)`, places a highlight marker, and populates `latitude`, `longitude`, `address`, and `city` in the form (without auto-creating a warehouse).
  4. Supports **Click on map** + **Reverse Geocoding** (`/api/warehouse/geocode/reverse?lat=...&lon=...`) and **Use Current GPS Location** (`navigator.geolocation.getCurrentPosition`).

## 6. Four Warehouse CRUD Plan
- Seeded initial 4 configurable records (`Warehouse 1..4` / `Ahmedabad Main Warehouse`, `Vadodara Plant Store`, `Surat Dispatch Hub`, `Rajkot Regional Depot`) stored in `warehouses` table.
- **Warehouse Cards Grid (4 cards):** Each card displays:
  - Warehouse name, City & State, Stock quantity / Max capacity, Utilization `%` progress bar, Manager, Contact, GPS coordinates, and 3 working buttons: **Edit**, **View Details**, **Directions**.
- **Name Editing Safety:** Updating a warehouse's name updates only `warehouses.name` while preserving `warehouses.id` and `warehouses.code`, so all `warehouse_inventory`, `material_transactions`, `material_requests`, and `material_allocations` remain intact.

## 7. Directions Functionality & Root Cause Analysis
- **Root Cause of Current Issue:** [WarehouseGpsMap.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseGpsMap.jsx) only renders a static `<a href="https://www.google.com/maps/dir/?api=1&destination=...">` link without capturing the user's origin, without showing in-app route/distance, and without a fallback when browser GPS permission is denied or unavailable.
- **Fix Plan:**
  - Create a dedicated **`WarehouseDirectionsModal.jsx`** opened by any `Directions` button:
    1. Attempts `navigator.geolocation.getCurrentPosition()` for user's current origin.
    2. If GPS is denied/unavailable, provides a **manual origin input** (with address autocomplete via `/api/warehouse/geocode/search`).
    3. Fetches driving route polyline, distance (km), and ETA (min) via `/api/warehouse/directions/route` (proxying OSRM `router.project-osrm.org`) and renders the route on an embedded Leaflet map.
    4. Provides an **"Open in Google Maps"** external button with both `origin` and `destination` lat/lng parameters for mobile/desktop turn-by-turn navigation.

## 8. Material Location & Purchase Source Tracking Plan
- **Material Stock Summary (3 compact status cards):** `In Stock`, `Low Stock`, `Out of Stock` counts calculated from `warehouse_inventory` + `materials.minimum_stock`.
- **Direct Material Search:** Single search input filtering by `Material Name`, `Material Code (SKU)`, `Category`, `Purchase Location / Vendor`, `Warehouse Name`, or `City`.
- **Material Location Table Columns:** `Material Code`, `Material Name`, `Category`, `Purchase Location`, `Warehouse Name`, `City`, `Available Quantity`, `Reserved Quantity`, `Total Quantity`, `Stock Status`, `View Details` + **"Show on GPS"** quick pin action.
  - Materials stored in multiple warehouses appear as separate rows (one per warehouse).
- **Material Detail Drawer:** Shows all warehouses storing the material, its purchase location/vendor, available/reserved/total qty, **Last Inward** (with vendor/purchase location), **Last Outward**, and **Last Transfer Location**.

## 9. Stock Transfer Workflow
- Modal/form with Source Warehouse, Destination Warehouse, Material, Quantity, Reference No, and Notes.
- Backend `POST /api/warehouse/transactions/transfer` uses PostgreSQL row-level locking (`SELECT ... FOR UPDATE` in deterministic `warehouse_id` order) to:
  1. Reject negative stock (`available < qty` → `400`).
  2. Reject duplicate `X-Idempotency-Key` submissions.
  3. Deduct from source, add to destination, record `TRANSFER` transaction with `performed_by_name` and timestamp, and refresh `stock_alerts`.

## 10. Job Planning & Recent Production Integration
- **Job Material Requests & Issues:** Supports `Job Number`, `Panel Name`, `Customer`, `Department`, `Material`, `Required Qty`, `Available Qty`, `Issued Qty`, `Remaining Qty`, `Warehouse Location`, `Requested By`, `Approved By`.
- **Recent Production Details Table:** Keep the existing [ProductionOverviewPanel.jsx](file:///d:/Job-planning/client/src/dashboard/components/ProductionOverviewPanel.jsx) compact table design inside Warehouse Dashboard, displaying `Job Number`, `Panel Name`, `Material`, `Warehouse Location`, `Issued Quantity`, `Status`, and `Progress` (joined from `jobs` + `material_allocations` / `material_transactions`), alongside a separate Warehouse Activity History tab/panel.

## 11. Database Changes (`server-py/app/models/warehouse.py`)
- Add `contact_phone` (`String(50)`) to `Warehouse`.
- Add `purchase_location` (`String(255)`) and `vendor_name` (`String(255)`) to `MaterialTransaction` (on `INWARD`) and `default_purchase_location` (`String(255)`) to `Material` so every product tracks both where it was purchased from and which warehouse currently holds it.
- Create `migrate_warehouse.py` (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`) for safe non-destructive schema updates.
- Ensure `warehouses`, `materials`, `warehouse_inventory`, `material_transactions`, `material_requests`, `material_allocations`, and `stock_alerts` have proper indexes and `CHECK` constraints (`quantity >= 0`, `reserved_quantity >= 0`).

## 12. Backend APIs (`server-py/app/api/v1/warehouse.py`)
Add/update endpoints:
- `GET /api/warehouse/dashboard/kpis` → Returns 5 KPIs: `totalWarehouses`, `totalMaterialItems`, `availableStock`, `reservedStock`, `lowStockItems` + summary counts (`inStock`, `lowStock`, `outOfStock`).
- `GET /api/warehouse/locations/{wh_id}/details` → Returns warehouse info, inventory summary (`totalMaterialTypes`, `availableStock`, `reservedStock`, `lowStockMaterials`), material table, and recent transactions.
- `GET /api/warehouse/inventory/locations` → Flat location-wise material rows (`Material Code`, `Material Name`, `Category`, `Warehouse Name`, `City`, `Available`, `Reserved`, `Total`, `Stock Status`) with search filter.
- `GET /api/warehouse/inventory/materials/{material_id}` → Includes `lastInward`, `lastOutward`, `lastTransfer` per material.
- `GET /api/warehouse/production-materials` → Joins `jobs` + `material_allocations` / `material_requests` for the Recent Production Details table.
- `GET /api/warehouse/geocode/search?q=...` → Server-side proxy to OpenStreetMap Nominatim (avoids browser CORS/User-Agent issues).
- `GET /api/warehouse/geocode/reverse?lat=...&lon=...` → Reverse geocoding proxy to Nominatim.
- `GET /api/warehouse/directions/route?originLat=...&originLng=...&destLat=...&destLng=...` → Proxy to OSRM driving route API returning distance, duration, and GeoJSON geometry.

## 13. Frontend Components (Exact File Paths)
- **Modify:**
  - [client/src/pages/WarehousePage.jsx](file:///d:/Job-planning/client/src/pages/WarehousePage.jsx)
  - [client/src/services/warehouseApi.js](file:///d:/Job-planning/client/src/services/warehouseApi.js)
  - [client/src/warehouse/WarehouseKpiRow.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseKpiRow.jsx) (5 KPI cards)
  - [client/src/warehouse/WarehouseGpsMap.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseGpsMap.jsx) (Gujarat header, direct search bar, GPS)
  - [client/src/warehouse/WarehouseLocationModal.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseLocationModal.jsx) (direct search, reverse geocode, zoom, contact field)
  - [client/src/warehouse/WarehouseModals.jsx](file:///d:/Job-planning/client/src/warehouse/WarehouseModals.jsx) (Last Inward/Outward/Transfer in Material Detail Drawer)
  - [client/src/components/TopHeader.jsx](file:///d:/Job-planning/client/src/components/TopHeader.jsx) (header title `Warehouse & Materials`)
- **Create:**
  - `client/src/warehouse/WarehouseCardsGrid.jsx` (4 configurable warehouse cards with capacity & utilization %)
  - `client/src/warehouse/WarehouseDetailModal.jsx` (Warehouse-wise material details & recent transactions)
  - `client/src/warehouse/WarehouseDirectionsModal.jsx` (GPS/manual origin + OSRM route + Google Maps link)
  - `client/src/warehouse/MaterialLocationTracking.jsx` (3 status cards + Material Search + Material Location Table)
  - `client/src/warehouse/RecentProductionMaterialsTable.jsx` (Recent Production Details integration)

## 14. Permissions & Login-Wise Tracking
- **Login-Wise Route & Sidebar Visibility:**
  - In [App.jsx](file:///d:/Job-planning/client/src/App.jsx) and [Layout.jsx](file:///d:/Job-planning/client/src/layouts/Layout.jsx), allow `/warehouse` (and `/admin/warehouse` for admins) for authorized logged-in department users (Admin, Keval, Kalpesh, Purchase/Procurement, Production, Design, Store) instead of blocking non-admin logins.
  - **Role-Based Actions:**
    - `require_admin` protects Warehouse Location Create/Edit/Activate, Material Master Create, Stock Adjustments, and Material Request Approvals.
    - Purchase / Procurement logins can record `Material Inward` (with Purchase Location / Vendor) and track material locations across warehouses.
    - Production / Design / QC / Dispatch logins can view warehouse stock/GPS locations, lookup jobs, and submit/track Material Requests.
  - **Per-User Audit Trail:** Every inward, outward, transfer, and request records `performed_by_user_id` and `performed_by_name` from the logged-in JWT user.

## 15. Testing & Validation
- Verify `migrate_warehouse.py` and `seed_warehouse.py` against PostgreSQL without altering existing Job Register or Production tables.
- Test negative-stock rejection, duplicate `X-Idempotency-Key` prevention, warehouse rename propagation, address search + reverse geocoding, OSRM directions + manual origin fallback, and `npm run build` + `npm run lint` in `client/`.

## 16. Deployment & External API Requirements
- **OpenStreetMap Tiles & Nominatim Geocoding:** Free, no API key required. Nominatim requires a valid `User-Agent` header (handled by `server-py` proxy) and enforces max **1 request/second** (mitigated via 350ms frontend debounce + optional in-memory TTL cache).
- **OSRM Public Routing (`router.project-osrm.org`):** Free, no API key required; suitable for moderate internal traffic (rate-limited for heavy bulk usage; can be swapped for a self-hosted OSRM or Google Directions API key if needed).
- **Google Maps (Optional):** External deep-link `https://www.google.com/maps/dir/?api=1&origin=...&destination=...` requires **no API key** and has zero cost.
