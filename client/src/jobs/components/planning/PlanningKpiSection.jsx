import React from 'react';
import { STAGE_CONFIG, STAGES } from './planningConstants';

export default function PlanningKpiSection({
  totalJobs = 0,
  stageCounts = {},
  activeStageFilter = 'ALL',
  myActionFilter = null,
  onSelectFilter
}) {
  const isAllActive = activeStageFilter === 'ALL' && !myActionFilter;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
      {/* 1. All Jobs Card */}
      <button
        type="button"
        onClick={() => onSelectFilter('ALL')}
        className={`h-[70px] p-2.5 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
          isAllActive
            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
            : 'bg-white text-slate-700 border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/80 shadow-2xs'
        }`}
      >
        <div className={`text-[10px] font-bold uppercase tracking-wider truncate leading-tight ${
          isAllActive ? 'text-indigo-100' : 'text-slate-500'
        }`}>
          All Jobs
        </div>
        <div className="text-xl font-bold leading-none">
          {totalJobs}
        </div>
      </button>

      {/* 2 to 8. Stage Cards */}
      {STAGES.map((stageKey) => {
        const cfg = STAGE_CONFIG[stageKey];
        const count = stageCounts[stageKey] || 0;
        const isActive = activeStageFilter === stageKey && !myActionFilter;

        return (
          <button
            key={stageKey}
            type="button"
            onClick={() => onSelectFilter(stageKey)}
            className={`h-[70px] p-2.5 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
              isActive
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/80 shadow-2xs'
            }`}
          >
            <div
              className={`text-[10px] font-bold uppercase tracking-wider truncate leading-tight ${
                isActive ? 'text-indigo-100' : 'text-slate-500'
              }`}
              title={cfg.label}
            >
              {cfg.label}
            </div>
            <div className="text-xl font-bold leading-none">
              {count}
            </div>
          </button>
        );
      })}
    </div>
  );
}
