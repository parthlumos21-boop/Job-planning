import { Box, Search, Send, Trash2 } from 'lucide-react';

export default function BulkTransferMaterialTable({
  rows = [],
  selectedIds = [],
  onToggleOne,
  onToggleAll,
  onQtyChange,
  filterMode = 'ALL',
  onFilterModeChange,
  search = '',
  onSearchChange,
  toWarehouseName = 'Warehouse 2',
  isAdmin = false,
  busy = false,
  canSend = false,
  onSendToWh2,
  onBulkDelete,
}) {
  const allCount = rows.length;
  const reservedCount = rows.filter((r) => Number(r.reservedQty) > 0).length;
  const availableCount = rows.filter((r) => Number(r.reservedQty) === 0 && Number(r.availableQty) > 0).length;
  const belowMinCount = rows.filter((r) => r.belowMinStock || (Number(r.minimumStock) > 0 && Number(r.totalStock) < Number(r.minimumStock))).length;

  const filtered = rows.filter((r) => {
    if (filterMode === 'RESERVED' && !(Number(r.reservedQty) > 0)) return false;
    if (filterMode === 'AVAILABLE' && !(Number(r.reservedQty) === 0 && Number(r.availableQty) > 0)) return false;
    if (filterMode === 'BELOW_MIN' && !(r.belowMinStock || (Number(r.minimumStock) > 0 && Number(r.totalStock) < Number(r.minimumStock)))) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${r.materialCode} ${r.materialName} ${r.specification} ${r.jobNumber} ${r.panelType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.rowKey));

  const statusPill = (r) => {
    if (r.isExcelNew) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold whitespace-nowrap">
          New (Excel)
        </span>
      );
    }
    const hasRes = Number(r.reservedQty) > 0;
    const hasAvail = Number(r.availableQty) > 0;
    if (hasRes && hasAvail) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold leading-tight text-center">
          Reserved + Available
        </span>
      );
    }
    if (hasRes) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
          Reserved
        </span>
      );
    }
    return (
      <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
        Available
      </span>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <Box size={17} className="text-blue-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 truncate">
            Material Selection — Include Reserved Materials
          </h3>
        </div>

        {isAdmin && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy || !canSend}
              onClick={onSendToWh2}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Send size={12} /> Handover to {toWarehouseName} ({selectedIds.length})
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onBulkDelete}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#C8102E] text-[11px] font-bold cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Trash2 size={12} /> Delete Selected ({selectedIds.length})
            </button>
          </div>
        )}
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-slate-50/70 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={(e) => onToggleAll?.(filtered.map((r) => r.rowKey), e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Select All
          </label>

          {[
            { key: 'ALL', label: `All (${allCount})` },
            { key: 'RESERVED', label: `Reserved (${reservedCount})` },
            { key: 'AVAILABLE', label: `Available (${availableCount})` },
            { key: 'BELOW_MIN', label: `Below Min Stock (${belowMinCount})` },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => onFilterModeChange?.(f.key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                filterMode === f.key
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:flex-none min-w-[180px]">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search Material..."
            className="w-full sm:w-56 pl-7 pr-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto max-h-80 overflow-y-auto flex-1">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 text-[10px] font-bold text-slate-600 border-b border-slate-200 sticky top-0 z-10">
            <tr>
              <th className="py-2 px-3 w-8" />
              <th className="py-2 px-2">Material Code</th>
              <th className="py-2 px-2">Material Name</th>
              <th className="py-2 px-2">Specification</th>
              <th className="py-2 px-2 text-right">Total Stock</th>
              <th className="py-2 px-2 text-right">Reserved Qty</th>
              <th className="py-2 px-2 text-right">Available Qty</th>
              <th className="py-2 px-2 text-right">Transfer Qty</th>
              <th className="py-2 px-2">Job Number / Panel</th>
              <th className="py-2 px-2.5 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-400">
                  No materials found in the selected source warehouse. Import Excel or pick another warehouse.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const checked = selectedIds.includes(r.rowKey);
                return (
                  <tr
                    key={r.rowKey}
                    className={checked ? 'bg-blue-50/30 hover:bg-blue-50/60' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onToggleOne?.(r.rowKey, e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px] font-semibold text-slate-800 whitespace-nowrap">
                      {r.materialCode}
                    </td>
                    <td className="py-2 px-2 font-semibold text-slate-900">{r.materialName}</td>
                    <td className="py-2 px-2 text-slate-500">{r.specification || '—'}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-slate-800">{r.totalStock}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-semibold text-blue-700">{r.reservedQty}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-semibold text-emerald-700">{r.availableQty}</td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min="0"
                        max={r.isExcelNew ? undefined : r.totalStock}
                        step="any"
                        value={r.transferQty}
                        onChange={(e) => onQtyChange?.(r.rowKey, e.target.value)}
                        className="w-16 px-1.5 py-0.5 text-right rounded border border-slate-300 bg-white font-bold tabular-nums focus:outline-none focus:border-blue-500"
                      />
                    </td>
                    <td className="py-2 px-2 leading-tight">
                      {r.jobNumber ? (
                        <>
                          <div className="font-semibold text-slate-800 text-[11px]">{r.jobNumber}</div>
                          <div className="text-[10px] text-slate-400">({r.panelType || 'GENERAL'})</div>
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-center">{statusPill(r)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
