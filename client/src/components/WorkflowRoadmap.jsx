import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Zap,
  Settings,
  ShoppingCart,
  PackageCheck,
  Check
} from 'lucide-react';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';

const DEPT_ICONS = {
  marketing: Megaphone,
  design: Zap,
  mechanical: Settings,
  purchase: ShoppingCart,
  production: PackageCheck
};

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'current', label: 'Current' },
  { key: 'completed', label: 'Completed' }
];

const STATUS_STYLES = {
  completed: {
    label: 'Completed',
    circleCls: 'bg-[#0000AA] border-2 border-[#0000AA] text-white shadow-xs',
    labelCls: 'text-slate-900 font-semibold'
  },
  current: {
    label: 'Current',
    circleCls: 'bg-[#EEF4FF] border-2 border-[#0000AA] text-[#0000AA] shadow-xs',
    labelCls: 'text-[#0000AA] font-bold'
  },
  upcoming: {
    label: 'Upcoming',
    circleCls: 'bg-white border-2 border-dashed border-slate-300 text-slate-400',
    labelCls: 'text-slate-500 font-medium'
  }
};

function deriveStages(stats) {
  const base = TRACKED_DEPARTMENTS.map((dept) => {
    const deptStats = stats?.[dept.key];
    const total = Number(deptStats?.total || 0);
    const done = Number(deptStats?.completed || 0);
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const isCompleted = total > 0 && done === total;
    return {
      ...dept,
      total,
      done,
      pct,
      isCompleted
    };
  });

  const firstIncompleteIdx = base.findIndex((s) => !s.isCompleted);

  return base.map((stage, idx) => {
    let statusKey = 'upcoming';
    if (stage.isCompleted) {
      statusKey = 'completed';
    } else if (idx === firstIncompleteIdx || stage.done > 0) {
      statusKey = 'current';
    }
    return {
      ...stage,
      statusKey
    };
  });
}

export default function WorkflowRoadmap({ jobs: _jobs = [], stats = null }) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [openTooltipKey, setOpenTooltipKey] = useState(null);

  const stages = useMemo(() => deriveStages(stats), [stats]);

  const filteredStages = useMemo(() => {
    if (activeFilter === 'all') return stages;
    return stages.filter((s) => s.statusKey === activeFilter);
  }, [stages, activeFilter]);

  const activeFilterLabel =
    FILTER_OPTIONS.find((f) => f.key === activeFilter)?.label.toLowerCase() || activeFilter;

  return (
    <section className="bg-white rounded-xl border border-[#DCE4F2] shadow-2xs p-3.5 sm:p-4 space-y-3.5">
      {/* Header & Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
        <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
          Job Workflow Roadmap
        </h3>

        <div className="flex items-center gap-1 flex-wrap shrink-0" role="group" aria-label="Roadmap stage filter">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setActiveFilter(opt.key)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0000AA] text-white border-[#0000AA]'
                    : 'bg-[#F4F7FC] text-slate-600 border-[#DCE4F2] hover:border-[#0000AA]/40 hover:text-[#0000AA]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty Filter State */}
      {filteredStages.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          No {activeFilterLabel} stages.
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          <div className="flex items-start justify-between min-w-[520px] px-2 pt-8 pb-2">
            {filteredStages.map((stage, idx) => {
              const Icon = DEPT_ICONS[stage.key] || Settings;
              const style = STATUS_STYLES[stage.statusKey] || STATUS_STYLES.upcoming;
              const nextStage = filteredStages[idx + 1];
              const isSolidConnector =
                nextStage &&
                stage.statusKey !== 'upcoming' &&
                nextStage.statusKey !== 'upcoming';
              const isTooltipOpen = openTooltipKey === stage.key;
              const tooltipText = `${style.label} · ${stage.done}/${stage.total} jobs · ${stage.pct}%`;

              return (
                <React.Fragment key={stage.key}>
                  <div className="relative group flex flex-col items-center shrink-0 w-[112px]">
                    {/* Dark Tooltip on Hover / Tap */}
                    <div
                      role="tooltip"
                      className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md transition-opacity duration-150 ${
                        isTooltipOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {tooltipText}
                    </div>

                    {/* 48px Circular Stage Icon */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenTooltipKey((prev) => (prev === stage.key ? null : stage.key))
                        }
                        onBlur={() => setOpenTooltipKey(null)}
                        aria-label={`${stage.label}: ${tooltipText}`}
                        className={`w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 hover:scale-105 cursor-pointer ${style.circleCls}`}
                      >
                        <Icon size={20} strokeWidth={2} />
                      </button>
                      {stage.statusKey === 'completed' && (
                        <span
                          className="pointer-events-none absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white border border-[#0000AA] text-[#0000AA] flex items-center justify-center shadow-2xs"
                          aria-hidden="true"
                        >
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                    </div>

                    {/* Stage Name (max 112px, wrap up to 2 lines) */}
                    <span
                      className={`mt-2 text-center text-xs font-semibold leading-tight max-w-[112px] line-clamp-2 ${
                        stage.statusKey === 'upcoming'
                          ? 'text-slate-500'
                          : stage.statusKey === 'current'
                          ? 'text-[#0000AA]'
                          : 'text-slate-900'
                      }`}
                    >
                      {stage.label}
                    </span>

                    {/* Count Line */}
                    <p className="mt-0.5 text-[11px] text-gray-500 text-center">
                      {stage.done} / {stage.total} jobs
                    </p>
                  </div>

                  {/* Connector Line */}
                  {nextStage && (
                    <div className="flex-1 flex items-center mt-6 px-1 min-w-[20px]">
                      {isSolidConnector ? (
                        <div className="w-full h-0.5 bg-[#0000AA] rounded-full" />
                      ) : (
                        <div className="w-full border-t-2 border-dotted border-slate-300" />
                      )}
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
