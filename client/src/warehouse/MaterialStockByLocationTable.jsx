import { useState } from 'react';
import { Search, Plus } from 'lucide-react';

export default function MaterialStockByLocationTable({
  data,
  onSelectMaterial,
  onAddMaterial,
  isAdmin = false,
}) {
  const [search, setSearch] = useState('');
  const warehouses = data?.warehouses || [];
  const rows = (data?.rows || []).filter((r) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return r.materialName.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q);
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Material Stock by Location</h2>
          <p className="text-[11px] text-slate-500">Click any material to inspect stock &amp; history</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter material..."
              className="pl-7 pr-2.5 py-1 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C8102E]"
            />
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={onAddMaterial}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus size={12} /> Material
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-3">Material Name</th>
              {warehouses.map((w) => (
                <th key={w.id} className="py-2 px-2 text-right whitespace-nowrap">
                  {w.name}
                </th>
              ))}
              <th className="py-2 pl-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={warehouses.length + 2} className="py-6 text-center text-slate-400">
                  No materials found.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.materialId}
                  onClick={() => onSelectMaterial?.(row.materialId)}
                  className="hover:bg-slate-50 cursor-pointer transition-colors"
                >
                  <td className="py-2 pr-3">
                    <div className="font-semibold text-slate-900 hover:text-[#C8102E]">
                      {row.materialName}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {row.sku} • {row.category}
                    </div>
                  </td>
                  {warehouses.map((w) => {
                    const cell = row.byWarehouse?.[String(w.id)] || { available: 0, quantity: 0 };
                    const isLow = cell.quantity < row.minimumStock;
                    return (
                      <td
                        key={w.id}
                        className={`py-2 px-2 text-right tabular-nums font-medium ${
                          isLow ? 'text-[#C8102E] font-semibold' : 'text-slate-700'
                        }`}
                      >
                        {Number(cell.available).toLocaleString()}
                      </td>
                    );
                  })}
                  <td className="py-2 pl-2 text-right font-bold text-slate-900 tabular-nums">
                    {Number(row.totalQuantity).toLocaleString()}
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
