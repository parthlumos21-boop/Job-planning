import { useMemo, useState } from 'react';
import { Search, Plus, MapPin, Eye, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';

const STATUS_STYLE = {
  'In Stock': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Low Stock': 'bg-amber-50 text-amber-700 border-amber-200',
  'Out of Stock': 'bg-rose-50 text-[#C8102E] border-rose-200',
};

function computeStockStatus(totalQty, availableQty, minStock) {
  const total = Number(totalQty || 0);
  const avail = Number(availableQty || 0);
  const min = Number(minStock || 0);
  if (total <= 0) return 'Out of Stock';
  if (total < min || avail <= 0) return 'Low Stock';
  return 'In Stock';
}

export default function MaterialLocationTracking({
  rows = [],
  targetWarehouseId = null,
  onSelectMaterial,
  onTrackOnMap,
  onAddMaterial,
  onDeleteMaterial,
  onBulkDeleteMaterials,
  isAdmin = false,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // When targetWarehouseId (Warehouse 2) is passed, dynamically reflect live stock & status for Warehouse 2
  const normalizedRows = useMemo(() => {
    if (!targetWarehouseId) {
      return rows.map((r) => ({
        ...r,
        stockStatus: computeStockStatus(r.totalQty, r.availableQty, r.minimumStock),
      }));
    }

    const wh2ByMat = new Map();
    const fallbackWh2Meta = rows.find((r) => String(r.warehouseId) === String(targetWarehouseId));
    rows.forEach((r) => {
      if (String(r.warehouseId) === String(targetWarehouseId)) {
        wh2ByMat.set(r.materialId, r);
      }
    });

    const seenMaterials = new Set();
    const merged = [];
    rows.forEach((r) => {
      if (seenMaterials.has(r.materialId)) return;
      seenMaterials.add(r.materialId);
      const wh2Row = wh2ByMat.get(r.materialId);
      const totalQty = wh2Row ? Number(wh2Row.totalQty || 0) : 0;
      const reservedQty = wh2Row ? Number(wh2Row.reservedQty || 0) : 0;
      const availableQty = wh2Row ? Number(wh2Row.availableQty ?? Math.max(0, totalQty - reservedQty)) : 0;
      const minStock = Number(wh2Row?.minimumStock ?? r.minimumStock ?? 0);

      merged.push({
        ...r,
        inventoryId: wh2Row ? wh2Row.inventoryId : `wh2-${r.materialId}`,
        warehouseId: wh2Row ? wh2Row.warehouseId : fallbackWh2Meta?.warehouseId ?? r.warehouseId,
        warehouseName: wh2Row ? wh2Row.warehouseName : fallbackWh2Meta?.warehouseName ?? r.warehouseName,
        city: wh2Row ? wh2Row.city : fallbackWh2Meta?.city ?? r.city,
        availableQty,
        reservedQty,
        totalQty,
        minimumStock: minStock,
        stockStatus: computeStockStatus(totalQty, availableQty, minStock),
      });
    });

    return merged;
  }, [rows, targetWarehouseId]);

  const filtered = useMemo(() => {
    return normalizedRows.filter((r) => {
      if (statusFilter !== 'ALL' && r.stockStatus !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return `${r.jobNumber || ''} ${r.sku} ${r.materialName} ${r.category} ${r.purchaseLocation} ${r.warehouseName} ${r.city}`
        .toLowerCase()
        .includes(q);
    });
  }, [normalizedRows, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(startIdx, startIdx + pageSize);
  const showStart = filtered.length === 0 ? 0 : startIdx + 1;
  const showEnd = Math.min(filtered.length, startIdx + pageSize);

  const pageMatIds = pageRows.map((r) => r.materialId);
  const allPageSelected = pageMatIds.length > 0 && pageMatIds.every((id) => selectedIds.has(id));
  const somePageSelected = pageMatIds.some((id) => selectedIds.has(id));
  const allFilteredIds = Array.from(new Set(filtered.map((r) => r.materialId)));

  const toggleRow = (materialId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(materialId)) next.delete(materialId);
      else next.add(materialId);
      return next;
    });
  };

  const togglePageAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageMatIds.forEach((id) => next.delete(id));
      } else {
        pageMatIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(`Delete ${ids.length} selected material(s) and their stock history?`)) return;
    setBulkDeleting(true);
    try {
      await onBulkDeleteMaterials?.(ids);
      setSelectedIds(new Set());
    } finally {
      setBulkDeleting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Material Location &amp; Purchase Tracking</h2>
          <p className="text-[11px] text-slate-500">
            Track exact warehouse storage, purchase origin &amp; live stock status per material
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search job no, material, purchase loc, warehouse..."
              className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-64 focus:outline-none focus:border-[#C8102E]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by stock status"
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#C8102E]"
          >
            <option value="ALL">All Status</option>
            <option value="In Stock">In Stock</option>
            <option value="Low Stock">Low Stock</option>
            <option value="Out of Stock">Out of Stock</option>
          </select>
          {isAdmin && selectedIds.size > 0 && (
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
            >
              <Trash2 size={12} /> {bulkDeleting ? 'Deleting...' : `Delete Selected (${selectedIds.size})`}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={onAddMaterial}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus size={12} /> Add Material
            </button>
          )}
        </div>
      </div>

      {/* Select-all across all pages banner */}
      {isAdmin && allPageSelected && allFilteredIds.length > pageMatIds.length && selectedIds.size < allFilteredIds.length && (
        <div className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>All {pageMatIds.length} items on this page are selected.</span>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set(allFilteredIds))}
            className="font-bold text-[#C8102E] hover:underline cursor-pointer"
          >
            Select all {allFilteredIds.length} filtered
          </button>
        </div>
      )}

      {/* Material Location Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              {isAdmin && (
                <th className="py-2 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !allPageSelected && somePageSelected;
                    }}
                    onChange={togglePageAll}
                    aria-label="Select all materials on page"
                    className="rounded border-slate-300 cursor-pointer accent-[#C8102E]"
                  />
                </th>
              )}
              <th className="py-2 pr-2">Job No</th>
              <th className="py-2 px-2">Material Name</th>
              <th className="py-2 px-2">Category</th>
              <th className="py-2 px-2">Purchase Location</th>
              <th className="py-2 px-2">Warehouse</th>
              <th className="py-2 px-2">City</th>
              <th className="py-2 px-2 text-right">Available</th>
              <th className="py-2 px-2 text-right">Reserved</th>
              <th className="py-2 px-2 text-right">Total</th>
              <th className="py-2 px-2 text-center">Status</th>
              <th className="py-2 pl-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 12 : 11} className="py-6 text-center text-slate-400">
                  No matching material locations found.
                </td>
              </tr>
            ) : (
              pageRows.map((r) => (
                <tr key={r.inventoryId} className={`hover:bg-slate-50 ${selectedIds.has(r.materialId) ? 'bg-rose-50/40' : ''}`}>
                  {isAdmin && (
                    <td className="py-2 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.materialId)}
                        onChange={() => toggleRow(r.materialId)}
                        aria-label={`Select ${r.materialName}`}
                        className="rounded border-slate-300 cursor-pointer accent-[#C8102E]"
                      />
                    </td>
                  )}
                  <td className="py-2 pr-2 font-mono text-slate-700 whitespace-nowrap">{r.jobNumber || '—'}</td>
                  <td className="py-2 px-2 font-semibold text-slate-900">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.category}</td>
                  <td className="py-2 px-2 text-slate-600 truncate max-w-[140px]">{r.purchaseLocation}</td>
                  <td className="py-2 px-2 font-medium text-slate-800 whitespace-nowrap">{r.warehouseName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.city}</td>
                  <td className="py-2 px-2 text-right font-semibold text-emerald-700 tabular-nums">{r.availableQty}</td>
                  <td className="py-2 px-2 text-right text-blue-700 tabular-nums">{r.reservedQty}</td>
                  <td className="py-2 px-2 text-right font-bold text-slate-900 tabular-nums">{r.totalQty}</td>
                  <td className="py-2 px-2 text-center">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${STATUS_STYLE[r.stockStatus] || STATUS_STYLE['In Stock']}`}>
                      {r.stockStatus}
                    </span>
                  </td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      disabled={!r.warehouseId}
                      onClick={() => r.warehouseId && onTrackOnMap?.(r.materialId, r.warehouseId)}
                      title={r.warehouseId ? 'Show on GPS Map' : 'No warehouse assigned'}
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                        r.warehouseId
                          ? 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer'
                          : 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
                      }`}
                    >
                      <MapPin size={10} className={r.warehouseId ? 'text-[#C8102E]' : 'text-slate-300'} /> GPS
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectMaterial?.(r.materialId)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <Eye size={10} /> Details
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onDeleteMaterial?.(r)}
                        title="Delete Material"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[10px] font-semibold text-[#C8102E] cursor-pointer"
                      >
                        <Trash2 size={10} /> Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500">
        <span>
          Showing <strong className="text-slate-700">{showStart}–{showEnd}</strong> of{' '}
          <strong className="text-slate-700">{filtered.length}</strong>
        </span>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-700 font-semibold"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={12} /> Prev
            </button>
            <span className="px-2 font-semibold text-slate-700 tabular-nums">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next <ChevronRight size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
