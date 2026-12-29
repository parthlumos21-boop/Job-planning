import {
  Zap,
  FileSpreadsheet,
  Boxes,
  Warehouse,
  CalendarCheck,
  MapPin,
  BarChart3,
} from 'lucide-react';

export default function QuickActionsCard({
  onImportExcel,
  onManageMaterials,
  onCheckStock,
  onPlanForJob,
  onTrackMaterials,
  onViewReports,
}) {
  const tiles = [
    {
      label: 'Import Excel',
      icon: FileSpreadsheet,
      onClick: onImportExcel,
      cls: 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200 text-emerald-700',
    },
    {
      label: 'Manage Materials',
      icon: Boxes,
      onClick: onManageMaterials,
      cls: 'bg-blue-50 hover:bg-blue-100/80 border-blue-200 text-blue-700',
    },
    {
      label: 'Check Stock',
      icon: Warehouse,
      onClick: onCheckStock,
      cls: 'bg-violet-50 hover:bg-violet-100/80 border-violet-200 text-violet-700',
    },
    {
      label: 'Plan for Job',
      icon: CalendarCheck,
      onClick: onPlanForJob,
      cls: 'bg-amber-50 hover:bg-amber-100/80 border-amber-200 text-amber-700',
    },
    {
      label: 'Track Materials',
      icon: MapPin,
      onClick: onTrackMaterials,
      cls: 'bg-cyan-50 hover:bg-cyan-100/80 border-cyan-200 text-cyan-700',
    },
    {
      label: 'View Reports',
      icon: BarChart3,
      onClick: onViewReports,
      cls: 'bg-indigo-50 hover:bg-indigo-100/80 border-indigo-200 text-indigo-700',
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden h-full flex flex-col">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200">
        <Zap size={16} className="text-blue-600 fill-blue-600" />
        <h3 className="text-sm font-bold text-slate-900">Quick Actions</h3>
      </div>

      <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 flex-1">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.label}
              type="button"
              onClick={t.onClick}
              className={`rounded-lg border px-2 py-3 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer transition-colors ${t.cls}`}
            >
              <Icon size={20} strokeWidth={2} />
              <span className="text-[11px] font-bold text-slate-800 leading-tight">{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
