import { Warehouse as WarehouseIcon, ArrowRight } from 'lucide-react';

export default function WarehouseStockOverviewCard({ rows = [], onViewDetails }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <WarehouseIcon size={16} className="text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Warehouse Stock Overview</h3>
        </div>
        <button
          type="button"
          onClick={onViewDetails}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
        >
          View Details <ArrowRight size={12} />
        </button>
      </div>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 text-[10px] font-semibold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-2 px-3">Warehouse</th>
              <th className="py-2 px-2.5 text-right">Total Stock</th>
              <th className="py-2 px-2.5 text-right">Reserved</th>
              <th className="py-2 px-3 text-right">Available</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400">
                  No active warehouses found.
                </td>
              </tr>
            ) : (
              rows.map((w, idx) => (
                <tr
                  key={w.warehouseId}
                  className={idx === 0 ? 'bg-emerald-50/50 hover:bg-emerald-50' : 'hover:bg-slate-50'}
                >
                  <td className="py-2.5 px-3 font-semibold text-slate-900">{w.warehouseName}</td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums font-bold text-slate-900">
                    {w.totalStock.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-2.5 text-right tabular-nums font-semibold text-slate-700">
                    {w.reservedStock.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-700">
                    {w.availableStock.toLocaleString()}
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
