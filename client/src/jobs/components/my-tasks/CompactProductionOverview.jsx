import { useMemo } from 'react';

const STEPS = [
  { key: 'design', label: 'Design', deptKey: 'design' },
  { key: 'mechanical', label: 'Mechanical', deptKey: 'mechanical' },
  { key: 'production', label: 'Production', deptKey: 'production' },
  { key: 'testing', label: 'Testing', deptKey: 'qc' },
  { key: 'dispatch', label: 'Dispatch', deptKey: 'dispatch' },
];

export default function CompactProductionOverview({ jobs = [], onViewDetails }) {
  const stepStats = useMemo(() => {
    const seen = new Set();
    const unique = (Array.isArray(jobs) ? jobs : []).filter((j) => {
      const id = j?.id ?? j?._id;
      if (id === undefined || id === null) return false;
      const key = String(id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const totalJobs = unique.length;

    return STEPS.map((step) => {
      let completed = 0;
      let inProgress = 0;

      unique.forEach((j) => {
        const st = String(j?.departmentStatus?.[step.deptKey] || '').toLowerCase();
        if (st === 'completed' || st === 'done' || st === 'dispatched') completed += 1;
        else if (st === 'in_progress' || st === 'active') inProgress += 1;
      });

      let status = 'Pending';
      let dotCls = 'bg-slate-200 border-slate-300';
      let textCls = 'text-slate-500';
      let lineActive = false;

      if (totalJobs > 0 && completed === totalJobs) {
        status = 'Completed';
        dotCls = 'bg-emerald-500 border-emerald-500';
        textCls = 'text-emerald-700';
        lineActive = true;
      } else if (inProgress > 0 || completed > 0) {
        status = 'In Progress';
        dotCls = 'bg-blue-600 border-blue-600';
        textCls = 'text-blue-700';
        lineActive = true;
      }

      return {
        ...step,
        completed,
        inProgress,
        totalJobs,
        status,
        dotCls,
        textCls,
        lineActive,
      };
    });
  }, [jobs]);

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-white truncate">Production Progress</h2>
        {onViewDetails && (
          <button
            type="button"
            onClick={onViewDetails}
            className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer shrink-0"
          >
            View Details →
          </button>
        )}
      </div>

      {/* Simple Horizontal 5-Step Connected Line (Plain Dots, No Big Icons) */}
      <div className="px-4 sm:px-6 py-5 overflow-x-auto">
        <div className="flex items-start justify-between min-w-[480px]">
          {stepStats.map((step, idx) => (
            <div key={step.key} className="relative flex-1 flex flex-col items-center text-center">
              {/* Connector Line to Next Step */}
              {idx < stepStats.length - 1 && (
                <div
                  className={`absolute top-[9px] left-1/2 w-full h-[2px] ${
                    step.lineActive ? 'bg-[#C8102E]/60' : 'bg-slate-200'
                  }`}
                />
              )}

              {/* Plain Status Dot */}
              <div
                className={`relative z-10 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${
                  step.status === 'Completed'
                    ? 'border-emerald-500'
                    : step.status === 'In Progress'
                      ? 'border-blue-600'
                      : 'border-slate-300'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${step.dotCls}`} />
              </div>

              <span className="mt-2 text-xs font-bold text-slate-800 whitespace-nowrap">
                {step.label}
              </span>
              <span className={`text-[11px] font-semibold whitespace-nowrap ${step.textCls}`}>
                {step.status}
              </span>
              <span className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                {step.completed}/{step.totalJobs}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
