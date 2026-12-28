import { Factory } from 'lucide-react';

export default function RecentProductionMaterialsTable({ rows = [] }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Factory size={15} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Recent Production Details</h2>
            <p className="text-[11px] text-slate-500">Job-wise material issued from warehouses</p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Job No</th>
              <th className="py-2 px-2">Panel Name</th>
              <th className="py-2 px-2">Material</th>
              <th className="py-2 px-2">Warehouse</th>
              <th className="py-2 px-2 text-right">Issued</th>
              <th className="py-2 px-2 text-center">Status</th>
              <th className="py-2 pl-2 text-right">Progress</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  No production material issues recorded yet.
                </td>
              </tr>
            ) : (
              rows.slice(0, 8).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 pr-2 font-bold text-[#C8102E] whitespace-nowrap">{r.jobNumber}</td>
                  <td className="py-2 px-2 font-medium text-slate-800 truncate max-w-[140px]">{r.panelName}</td>
                  <td className="py-2 px-2 text-slate-700 truncate max-w-[150px]">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{r.warehouseName}</td>
                  <td className="py-2 px-2 text-right font-semibold text-slate-900 tabular-nums">
                    {r.issuedQty} {r.unit}
                  </td>
                  <td className="py-2 px-2 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2 pl-2 text-right w-24">
                    <div className="flex items-center justify-end gap-1.5">
                      <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#C8102E] rounded-full" style={{ width: `${r.progress}%` }} />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600 tabular-nums">{r.progress}%</span>
                    </div>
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
