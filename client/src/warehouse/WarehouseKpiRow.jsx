import { Warehouse, Boxes, PackageCheck, Lock, AlertTriangle } from 'lucide-react';

export default function WarehouseKpiRow({ kpis, loading }) {
  const cards = [
    {
      key: 'totalWarehouses',
      label: 'Total Warehouses',
      data: kpis?.totalWarehouses,
      Icon: Warehouse,
      accent: 'text-[#C8102E] bg-[#C8102E]/10',
      barColor: 'bg-[#C8102E]',
      sub: 'Active registered hubs',
    },
    {
      key: 'totalMaterialItems',
      label: 'Total Material Items',
      data: kpis?.totalMaterialItems,
      Icon: Boxes,
      accent: 'text-slate-700 bg-slate-100',
      barColor: 'bg-slate-700',
      sub: 'Active catalog SKUs',
    },
    {
      key: 'availableStock',
      label: 'Available Stock',
      data: kpis?.availableStock,
      Icon: PackageCheck,
      accent: 'text-emerald-700 bg-emerald-50',
      barColor: 'bg-emerald-600',
      sub: 'Ready for issue',
    },
    {
      key: 'reservedStock',
      label: 'Reserved Stock',
      data: kpis?.reservedStock,
      Icon: Lock,
      accent: 'text-blue-700 bg-blue-50',
      barColor: 'bg-blue-600',
      sub: 'Allocated to jobs',
    },
    {
      key: 'lowStockItems',
      label: 'Low Stock Items',
      data: kpis?.lowStockItems,
      Icon: AlertTriangle,
      accent: 'text-amber-700 bg-amber-50',
      barColor: 'bg-amber-500',
      sub: 'Below minimum level',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {cards.map(({ key, label, data, Icon, accent, barColor, sub }) => {
        const val = Number(data?.value ?? 0);
        const progress = Math.max(4, Math.min(100, Number(data?.progress ?? 0)));

        return (
          <div
            key={key}
            className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                  {label}
                </p>
                <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                  {loading && !data ? '0' : val.toLocaleString()}
                </div>
              </div>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${accent}`}>
                <Icon size={16} strokeWidth={2} />
              </div>
            </div>

            <div className="space-y-1">
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${barColor}`} style={{ width: `${progress}%` }} />
              </div>
              <p className="text-[10px] text-slate-400 truncate">{sub}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
