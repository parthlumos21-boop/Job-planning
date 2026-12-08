import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Zap,
  Cog,
  ShoppingCart,
  Factory,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Circle
} from 'lucide-react';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';

const DEPT_ICONS = {
  marketing: Megaphone,
  design: Zap,
  mechanical: Cog,
  purchase: ShoppingCart,
  production: Factory
};

const FILTER_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'current', label: 'Current' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'completed', label: 'Completed' }
];

function deriveStageData(dept, jobs, deptStats) {
  const deptKey = dept.key;
  const total = deptStats?.total || 0;
  const completed = deptStats?.completed || 0;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  let hasReturned = false;
  let hasActive = false;
  let confirmedCompletedCount = 0;
  let relevantJobsCount = 0;

  (jobs || []).forEach((job) => {
    const ds = job.departmentStatus || {};
    const deptState = String(ds[deptKey] || '').toLowerCase();
    const dispatchState = String(ds.dispatch || '').toLowerCase();
    const curDept = String(job.currentDepartment || '').toLowerCase();
    const visDepts = (job.visibleToDepartments || []).map((d) => String(d).toLowerCase());
    const hStatus = String(job.handoverStatus || '').toLowerCase();

    const isRelevant =
      Boolean(deptState) ||
      curDept === deptKey ||
      visDepts.includes(deptKey) ||
      (deptKey === 'production' && (curDept === 'qc' || curDept === 'dispatch' || Boolean(dispatchState)));

    if (!isRelevant) return;

    relevantJobsCount += 1;

    const isReturned =
      deptState === 'returned' ||
      deptState === 'blocked' ||
      ((curDept === deptKey || deptKey === 'marketing') &&
        (hStatus.includes('returned') || Boolean(job.handoverReturnReason)));

    const isDone =
      deptKey === 'production'
        ? deptState === 'completed' || dispatchState === 'completed'
        : deptState === 'completed';

    const isActive =
      !isDone &&
      (deptState === 'in_progress' ||
        curDept === deptKey ||
        (deptKey === 'production' && (curDept === 'qc' || curDept === 'dispatch')) ||
        (visDepts.includes(deptKey) && hStatus !== 'draft'));

    if (isReturned) hasReturned = true;
    if (isDone) confirmedCompletedCount += 1;
    if (isActive) hasActive = true;
  });

  // Never mark completed purely from percent === 100 unless workflow data confirms completion
  const workflowConfirmsCompleted =
    total > 0 &&
    completed >= total &&
    !hasReturned &&
    !hasActive &&
    (relevantJobsCount === 0 || confirmedCompletedCount === relevantJobsCount);

  let statusKey = 'upcoming';
  if (hasReturned) {
    statusKey = 'returned';
  } else if (workflowConfirmsCompleted) {
    statusKey = 'completed';
  } else if (hasActive || (total > 0 && completed < total)) {
    statusKey = 'current';
  }

  return {
    ...dept,
    total,
    completed,
    percent,
    statusKey
  };
}

const STATUS_META = {
  completed: {
    label: 'Completed',
    badgeCls: 'bg-[#EEF4FF] text-[#0000AA] border-[#0000AA]/20',
    iconBoxCls: 'text-[#0000AA]',
    cardCls: 'bg-white border-[#DCE4F2]',
    lineCls: 'bg-[#0000AA]',
    StatusIcon: CheckCircle2
  },
  current: {
    label: 'Current',
    badgeCls: 'bg-blue-50 text-[#0000AA] border-[#0000AA]/30',
    iconBoxCls: 'text-[#0000AA]',
    cardCls: 'bg-[#F4F7FC] border-[#0000AA]',
    lineCls: 'bg-slate-200',
    StatusIcon: Clock
  },
  returned: {
    label: 'Returned',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    iconBoxCls: 'text-rose-600',
    cardCls: 'bg-rose-50/40 border-rose-300',
    lineCls: 'bg-slate-200',
    StatusIcon: AlertTriangle
  },
  upcoming: {
    label: 'Upcoming',
    badgeCls: 'bg-slate-100 text-slate-500 border-slate-200',
    iconBoxCls: 'text-slate-400',
    cardCls: 'bg-white border-slate-200',
    lineCls: 'bg-slate-200',
    StatusIcon: Circle
  }
};

export default function WorkflowRoadmap({ jobs = [], stats = null }) {
  const [activeFilter, setActiveFilter] = useState('all');

  const stages = useMemo(
    () => TRACKED_DEPARTMENTS.map((dept) => deriveStageData(dept, jobs, stats?.[dept.key])),
    [jobs, stats]
  );

  const filteredStages = useMemo(() => {
    if (activeFilter === 'all') return stages;
    if (activeFilter === 'current') {
      return stages.filter((s) => s.statusKey === 'current' || s.statusKey === 'returned');
    }
    return stages.filter((s) => s.statusKey === activeFilter);
  }, [stages, activeFilter]);

  return (
    <section className="bg-white rounded-xl border border-[#DCE4F2] shadow-2xs p-3.5 sm:p-4 space-y-3.5">
      {/* Header & Compact Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100">
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
            Job Workflow Roadmap
          </h3>
        </div>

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
          No workflow stages currently match the &ldquo;{FILTER_OPTIONS.find((f) => f.key === activeFilter)?.label}&rdquo; filter.
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Horizontal Connected Roadmap (md+) */}
          <div className="hidden md:block overflow-x-auto pb-1">
            <div className="min-w-[760px] lg:min-w-0 w-full flex items-stretch">
              {filteredStages.map((stage, idx) => {
                const Icon = DEPT_ICONS[stage.key] || Megaphone;
                const meta = STATUS_META[stage.statusKey] || STATUS_META.upcoming;
                const StatusIcon = meta.StatusIcon;
                const isLast = idx === filteredStages.length - 1;

                return (
                  <React.Fragment key={stage.key}>
                    <div
                      className={`flex-1 min-w-0 text-left rounded-lg border p-2.5 flex flex-col justify-between gap-2 ${meta.cardCls}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`flex items-center justify-center shrink-0 ${meta.iconBoxCls}`}
                        >
                          <Icon size={16} strokeWidth={2} />
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${meta.badgeCls}`}
                        >
                          <StatusIcon size={10} />
                          <span>{meta.label}</span>
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate" title={stage.label}>
                          {stage.label}
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-600">
                          <span className="truncate">
                            <strong className="text-slate-900">{stage.completed}</strong> / {stage.total} jobs
                          </span>
                          <span className="font-bold text-[#0000AA] shrink-0">{stage.percent}%</span>
                        </div>
                      </div>
                    </div>

                    {!isLast && (
                      <div className="flex items-center px-1 shrink-0" aria-hidden="true">
                        <div className={`w-4 lg:w-6 h-[2px] rounded-full ${meta.lineCls}`} />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Mobile Vertical Connected Timeline (<md) */}
          <div className="md:hidden space-y-0">
            {filteredStages.map((stage, idx) => {
              const Icon = DEPT_ICONS[stage.key] || Megaphone;
              const meta = STATUS_META[stage.statusKey] || STATUS_META.upcoming;
              const StatusIcon = meta.StatusIcon;
              const isLast = idx === filteredStages.length - 1;

              return (
                <div key={stage.key} className="flex items-stretch gap-3">
                  {/* Left Timeline Rail */}
                  <div className="flex flex-col items-center shrink-0">
                    <span
                      className={`flex items-center justify-center shrink-0 ${meta.iconBoxCls}`}
                    >
                      <Icon size={16} strokeWidth={2} />
                    </span>
                    {!isLast && <div className={`w-[2px] flex-1 min-h-[16px] ${meta.lineCls}`} />}
                  </div>

                  {/* Right Stage Card */}
                  <div className={`flex-1 min-w-0 ${isLast ? '' : 'pb-2.5'}`}>
                    <div className={`w-full text-left rounded-lg border p-2.5 ${meta.cardCls}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 truncate">{stage.label}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${meta.badgeCls}`}
                        >
                          <StatusIcon size={10} />
                          <span>{meta.label}</span>
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                        <span>
                          <strong className="text-slate-900">{stage.completed}</strong> / {stage.total} jobs
                        </span>
                        <span className="font-bold text-[#0000AA]">{stage.percent}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
