import {
  Warehouse,
  FileSpreadsheet,
  ListChecks,
  FileText,
  Truck,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';

export default function BulkTransferStepper({ activeStep = 3, toWarehouseLabel = 'WH-02' }) {
  const steps = [
    { num: 1, title: 'Select Warehouses', icon: Warehouse, color: 'text-blue-700' },
    { num: 2, title: 'Import Excel', icon: FileSpreadsheet, color: 'text-emerald-700' },
    { num: 3, title: 'Select Materials', icon: ListChecks, color: 'text-blue-700' },
    { num: 4, title: 'Review Transfer', icon: FileText, color: 'text-blue-700' },
    { num: 5, title: 'Dispatch', icon: Truck, color: 'text-blue-700' },
    { num: 6, title: `Receive at ${toWarehouseLabel}`, icon: CheckCircle2, color: 'text-emerald-600' },
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-3 overflow-x-auto">
      <div className="flex items-center justify-between gap-2 min-w-[740px]">
        {steps.map((s, idx) => {
          const Icon = s.icon;
          const isActive = s.num === activeStep;
          return (
            <div key={s.num} className="flex items-center gap-2 flex-1">
              <div
                className={`flex-1 flex flex-col items-center justify-center text-center px-2.5 py-2 rounded-xl transition-colors ${
                  isActive
                    ? 'bg-blue-50/90 border border-blue-200 shadow-2xs'
                    : 'border border-transparent'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {s.num}
                  </span>
                  <Icon size={18} className={s.color} strokeWidth={2} />
                </div>
                <span className={`text-[11px] leading-tight ${isActive ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>
                  {s.title}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <ArrowRight size={15} className="text-blue-400 shrink-0" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
