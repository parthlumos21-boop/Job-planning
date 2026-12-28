import { AlertTriangle } from 'lucide-react';

export default function LowStockAlertsTable({ alerts = [], onSelectMaterial, onViewAll }) {
  const visible = alerts.slice(0, 6);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <AlertTriangle size={16} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Low Stock Alerts</h2>
            <p className="text-[11px] text-slate-500">Materials below configured minimum level</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="text-[11px] font-semibold text-[#C8102E] hover:underline cursor-pointer"
        >
          View All ({alerts.length})
        </button>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Material</th>
              <th className="py-2 px-2 text-right">Current</th>
              <th className="py-2 px-2 text-right">Minimum</th>
              <th className="py-2 pl-2">Warehouse</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-emerald-600 font-medium">
                  All materials are above minimum stock levels.
                </td>
              </tr>
            ) : (
              visible.map((a) => (
                <tr
                  key={a.id}
                  onClick={() => onSelectMaterial?.(a.materialId)}
                  className="hover:bg-rose-50/40 cursor-pointer transition-colors"
                >
                  <td className="py-2 pr-2">
                    <div className="font-semibold text-slate-900 truncate max-w-[160px]">
                      {a.materialName}
                    </div>
                    <div className="text-[10px] text-slate-400">{a.sku}</div>
                  </td>
                  <td className="py-2 px-2 text-right font-bold text-[#C8102E] tabular-nums">
                    {Number(a.currentStock).toLocaleString()}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-600 tabular-nums">
                    {Number(a.minimumStock).toLocaleString()}
                  </td>
                  <td className="py-2 pl-2 text-slate-700 truncate max-w-[120px]">
                    {a.warehouseName}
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
