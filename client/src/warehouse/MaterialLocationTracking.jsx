import { useState } from 'react';
import { Search, Plus, MapPin, Eye, CheckCircle2, AlertTriangle, XCircle, Trash2 } from 'lucide-react';

const STATUS_STYLE = {
  'In Stock': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Low Stock': 'bg-amber-50 text-amber-700 border-amber-200',
  'Out of Stock': 'bg-rose-50 text-[#C8102E] border-rose-200',
};

export default function MaterialLocationTracking({
  summary = { inStock: 0, lowStock: 0, outOfStock: 0 },
  rows = [],
  onSelectMaterial,
  onTrackOnMap,
  onAddMaterial,
  onDeleteMaterial,
  isAdmin = false,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filtered = rows.filter((r) => {
    if (statusFilter !== 'ALL' && r.stockStatus !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return `${r.sku} ${r.materialName} ${r.category} ${r.purchaseLocation} ${r.warehouseName} ${r.city}`
      .toLowerCase()
      .includes(q);
  });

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
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search material, code, purchase loc, warehouse..."
              className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-64 focus:outline-none focus:border-[#C8102E]"
            />
          </div>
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

      {/* 3 Compact Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'In Stock' ? 'ALL' : 'In Stock'))}
          className={`p-3 rounded-lg border text-left flex items-center justify-between cursor-pointer transition-colors ${
            statusFilter === 'In Stock' ? 'border-emerald-500 bg-emerald-50/70' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
          }`}
        >
          <div>
            <div className="text-[11px] font-semibold text-emerald-700 uppercase">In Stock</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">{summary.inStock}</div>
          </div>
          <CheckCircle2 size={20} className="text-emerald-600" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'Low Stock' ? 'ALL' : 'Low Stock'))}
          className={`p-3 rounded-lg border text-left flex items-center justify-between cursor-pointer transition-colors ${
            statusFilter === 'Low Stock' ? 'border-amber-500 bg-amber-50/70' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
          }`}
        >
          <div>
            <div className="text-[11px] font-semibold text-amber-700 uppercase">Low Stock</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">{summary.lowStock}</div>
          </div>
          <AlertTriangle size={20} className="text-amber-600" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((s) => (s === 'Out of Stock' ? 'ALL' : 'Out of Stock'))}
          className={`p-3 rounded-lg border text-left flex items-center justify-between cursor-pointer transition-colors ${
            statusFilter === 'Out of Stock' ? 'border-[#C8102E] bg-rose-50/70' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
          }`}
        >
          <div>
            <div className="text-[11px] font-semibold text-[#C8102E] uppercase">Out of Stock</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">{summary.outOfStock}</div>
          </div>
          <XCircle size={20} className="text-[#C8102E]" />
        </button>
      </div>

      {/* Material Location Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Code</th>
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
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-6 text-center text-slate-400">
                  No matching material locations found.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.inventoryId} className="hover:bg-slate-50">
                  <td className="py-2 pr-2 font-mono text-slate-600 whitespace-nowrap">{r.sku}</td>
                  <td className="py-2 px-2 font-semibold text-slate-900">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.category}</td>
                  <td className="py-2 px-2 text-slate-600 truncate max-w-[140px]">{r.purchaseLocation}</td>
                  <td className="py-2 px-2 font-medium text-slate-800 whitespace-nowrap">{r.warehouseName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.city}</td>
                  <td className="py-2 px-2 text-right font-semibold text-emerald-700 tabular-nums">{r.availableQty}</td>
                  <td className="py-2 px-2 text-right text-blue-700 tabular-nums">{r.reservedQty}</td>
                  <td className="py-2 px-2 text-right font-bold text-slate-900 tabular-nums">{r.totalQty}</td>
                  <td className="py-2 px-2 text-center">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_STYLE[r.stockStatus] || STATUS_STYLE['In Stock']}`}>
                      {r.stockStatus}
                    </span>
                  </td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => onTrackOnMap?.(r.materialId, r.warehouseId)}
                      title="Show on GPS Map"
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <MapPin size={10} className="text-[#C8102E]" /> GPS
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
    </div>
  );
}
