import { Warehouse as WarehouseIcon } from 'lucide-react';

export default function WarehouseSummaryTable({ warehouses = [], selectedId, onSelect }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Warehouse Summary</h2>
          <p className="text-[11px] text-slate-500">Configured storage hubs &amp; stock status</p>
        </div>
        <span className="text-[11px] font-semibold text-slate-500">{warehouses.length} Locations</span>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-3">Warehouse</th>
              <th className="py-2 px-2">City / Location</th>
              <th className="py-2 px-2 text-right">Total Stock</th>
              <th className="py-2 pl-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {warehouses.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400">
                  No warehouses configured yet.
                </td>
              </tr>
            ) : (
              warehouses.map((w) => {
                const isSelected = w.id === selectedId;
                const badgeCls =
                  w.status === 'Inactive'
                    ? 'bg-slate-100 text-slate-600'
                    : w.status === 'Low'
                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200';
                return (
                  <tr
                    key={w.id}
                    onClick={() => onSelect?.(w.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#C8102E]/5' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        {w.imageUrl ? (
                          <img
                            src={w.imageUrl}
                            alt={w.name}
                            className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
                            style={{ backgroundColor: w.markerColor || '#C8102E' }}
                          >
                            <WarehouseIcon size={15} />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{w.name}</div>
                          <div className="text-[10px] text-slate-400">{w.code}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-600">{w.city || '—'}</td>
                    <td className="py-2.5 px-2 text-right font-bold text-slate-900 tabular-nums">
                      {Number(w.totalStockQty || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${badgeCls}`}>
                        {w.status}
                      </span>
                    </td>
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
