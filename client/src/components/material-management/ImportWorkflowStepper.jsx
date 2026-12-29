import { useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  Search,
  Database,
  Lock,
  CheckCircle2,
  ArrowRight,
  Zap,
} from 'lucide-react';

const STEPS = [
  {
    num: 1,
    title: 'Import Excel',
    sub: 'Upload Panel BOM',
    icon: FileSpreadsheet,
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    num: 2,
    title: 'Auto Read',
    sub: 'Identify Materials',
    icon: Search,
    iconBg: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    num: 3,
    title: 'Auto Add Material',
    sub: 'Update Master',
    icon: Database,
    iconBg: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    num: 4,
    title: 'Reserve Stock',
    sub: 'For Selected Job',
    icon: Lock,
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    num: 5,
    title: 'Plan Ready',
    sub: 'View Summary',
    icon: CheckCircle2,
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
];

export default function ImportWorkflowStepper({ activeStep = 1 }) {
  const navigate = useNavigate();

  const handleStepClick = (num) => {
    if (num === 1) {
      document.getElementById('bom-import-section')?.scrollIntoView({ behavior: 'smooth' });
    } else if (num === 2 || num === 3) {
      navigate('/admin/warehouse?tab=main');
    } else if (num === 4) {
      navigate('/admin/warehouse?tab=overview');
    } else if (num === 5) {
      navigate('/admin/warehouse?tab=production');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-blue-50 to-indigo-50/40 border-b border-slate-200">
        <Zap size={16} className="text-blue-600 fill-blue-600" />
        <h2 className="text-sm font-bold text-slate-900">Excel Import &amp; Reservation Workflow</h2>
      </div>

      <div className="px-4 py-3.5 overflow-x-auto">
        <div className="flex items-center justify-between gap-2 min-w-[680px]">
          {STEPS.map((step, idx) => {
            const Icon = step.icon;
            const isCompleted = step.num < activeStep;
            const isCurrent = step.num === activeStep;
            return (
              <div key={step.num} className="flex items-center gap-2 flex-1">
                <button
                  type="button"
                  onClick={() => handleStepClick(step.num)}
                  className={`flex flex-col items-center text-center flex-1 px-2 py-1.5 rounded-lg transition-colors cursor-pointer hover:bg-blue-50/70 ${
                    isCurrent
                      ? 'bg-blue-50/60 ring-1 ring-blue-200'
                      : isCompleted
                        ? 'opacity-100'
                        : 'opacity-85'
                  }`}
                >
                  <div className="relative mb-1.5">
                    <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs z-10">
                      {step.num}
                    </span>
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center mt-1 ${step.iconBg}`}
                    >
                      <Icon size={20} strokeWidth={2} />
                    </div>
                  </div>
                  <div className="text-xs font-bold text-slate-900 leading-tight">{step.title}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">{step.sub}</div>
                </button>

                {idx < STEPS.length - 1 && (
                  <ArrowRight size={16} className="text-blue-500 shrink-0" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
