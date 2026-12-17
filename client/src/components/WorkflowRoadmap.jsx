import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Zap,
  Settings,
  ShoppingCart,
  PackageCheck,
  Check,
  Mail,
  Calendar,
  Pencil,
  Factory,
  CheckCircle2,
  Truck,
  ArrowRight,
  BarChart3
} from 'lucide-react';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';

const UNIFIED_STAGE_DEFS = [
  { key: 'incoming', label: 'Incoming', Icon: Mail },
  { key: 'planning', label: 'Planning', Icon: Calendar },
  { key: 'design', label: 'Design', Icon: Pencil },
  { key: 'production', label: 'Production', Icon: Factory },
  { key: 'testing', label: 'Testing', Icon: CheckCircle2 },
  { key: 'dispatch', label: 'Dispatch', Icon: Truck },
];

function isJobDelayedByDate(job, deptKey) {
  const endRaw = job?.schedulesByDept?.[deptKey]?.approved_target_date
    || job?.schedulesByDept?.[deptKey]?.original_target_date
    || job?.plannedEndAt
    || job?.deliveryDate;
  if (!endRaw) return false;
  const s = String(endRaw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const targetMs = iso
    ? Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    : new Date(s).getTime();
  if (Number.isNaN(targetMs)) return false;
  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return todayMs > targetMs;
}

function deriveUnifiedStages(jobs = []) {
  const nowSeen = new Set();
  const uniqueJobs = jobs.filter((j) => {
    const id = j?.id ?? j?._id;
    if (id === undefined || nowSeen.has(id)) return false;
    nowSeen.add(id);
    return true;
  });

  const buckets = {
    incoming: { total: 0, completed: 0, pending: 0, delayed: 0 },
    planning: { total: 0, completed: 0, pending: 0, delayed: 0 },
    design: { total: 0, completed: 0, pending: 0, delayed: 0 },
    production: { total: 0, completed: 0, pending: 0, delayed: 0 },
    testing: { total: 0, completed: 0, pending: 0, delayed: 0 },
    dispatch: { total: 0, completed: 0, pending: 0, delayed: 0 },
  };

  uniqueJobs.forEach((job) => {
    const ds = job?.departmentStatus || {};
    const stage = String(job?.currentStage || '').toUpperCase();
    const hStatus = String(job?.handoverStatus || '').toLowerCase();
    const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();
    const isAllDone = lifecycle === 'completed' || ds.dispatch === 'completed';

    const countStage = (key, completed, delayedFlag) => {
      buckets[key].total += 1;
      if (completed) buckets[key].completed += 1;
      else {
        buckets[key].pending += 1;
        if (delayedFlag) buckets[key].delayed += 1;
      }
    };

    // 1. Incoming (Marketing handover)
    const incomingDone = ds.marketing === 'completed' || hStatus === 'accepted' || hStatus === 'completed';
    countStage('incoming', incomingDone, !incomingDone && isJobDelayedByDate(job, 'marketing'));

    // 2. Planning
    const planningDone = Boolean(job?.responsibleEnggName) || stage.includes('RELEASED') || ds.design === 'in_progress' || ds.design === 'completed' || ds.mechanical === 'completed';
    if (incomingDone || stage.includes('PLANNING')) {
      countStage('planning', planningDone, !planningDone && isJobDelayedByDate(job, 'marketing'));
    }

    // 3. Design (Electrical + Mechanical)
    const designDone = ds.design === 'completed' && ds.mechanical === 'completed';
    const designActive = ds.design === 'in_progress' || ds.mechanical === 'in_progress' || ds.design === 'completed' || ds.mechanical === 'completed' || planningDone;
    if (designActive) {
      countStage('design', designDone, !designDone && (isJobDelayedByDate(job, 'design') || isJobDelayedByDate(job, 'mechanical')));
    }

    // 4. Production
    const prodDone = ds.production === 'completed' || isAllDone;
    const prodActive = (ds.production && ds.production !== 'not_started') || designDone || stage.includes('PROD');
    if (prodActive) {
      countStage('production', prodDone, !prodDone && isJobDelayedByDate(job, 'production'));
    }

    // 5. Testing (QC)
    const qcDone = ds.qc === 'completed' || isAllDone;
    const qcActive = (ds.qc && ds.qc !== 'not_started') || ds.production === 'completed' || stage.includes('QC');
    if (qcActive) {
      countStage('testing', qcDone, !qcDone && isJobDelayedByDate(job, 'qc'));
    }

    // 6. Dispatch
    const dispDone = ds.dispatch === 'completed' || isAllDone;
    const dispActive = (ds.dispatch && ds.dispatch !== 'not_started') || ds.qc === 'completed' || stage.includes('DISPATCH');
    if (dispActive) {
      countStage('dispatch', dispDone, !dispDone && isJobDelayedByDate(job, 'dispatch'));
    }
  });

  // Determine the single most prominent active stage (first stage with pending work)
  const firstPendingIdx = UNIFIED_STAGE_DEFS.findIndex((s) => buckets[s.key].pending > 0);

  return UNIFIED_STAGE_DEFS.map((def, idx) => {
    const b = buckets[def.key];
    return {
      ...def,
      ...b,
      isActive: idx === firstPendingIdx,
      isCompleted: b.total > 0 && b.pending === 0,
    };
  });
}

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
    circleCls: 'bg-[#C8102E] border-2 border-[#C8102E] text-white shadow-xs',
    labelCls: 'text-slate-900 font-semibold'
  },
  current: {
    label: 'Current',
    circleCls: 'bg-white border-2 border-[#C8102E] text-[#C8102E] shadow-xs',
    labelCls: 'text-[#C8102E] font-bold'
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

export default function WorkflowRoadmap({
  jobs = [],
  stats = null,
  mode = 'default',
  activeStage = null,
  onStageClick,
}) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [openTooltipKey, setOpenTooltipKey] = useState(null);

  const unifiedStages = useMemo(
    () => (mode === 'unified' ? deriveUnifiedStages(jobs) : []),
    [mode, jobs]
  );

  const stages = useMemo(() => deriveStages(stats), [stats]);

  const filteredStages = useMemo(() => {
    if (activeFilter === 'all') return stages;
    return stages.filter((s) => s.statusKey === activeFilter);
  }, [stages, activeFilter]);

  if (mode === 'unified') {
    const isClickable = typeof onStageClick === 'function';
    return (
      <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs px-3 py-1.5">
        {/* Clean Top Row: Title Only (Legend Removed) */}
        <div className="flex items-center gap-1.5 min-w-0 mb-1">
          <BarChart3 size={13} className="text-[#C8102E] shrink-0" />
          <h3 className="text-[11.5px] font-bold text-slate-900 truncate">
            Complete Job Workflow
          </h3>
        </div>

        {/* Compact Icon + Count + Stage Label (NO bordered cards) */}
        <div className="overflow-x-auto pb-0.5">
          <div className="flex items-center justify-between gap-1.5 min-w-[500px] px-2 sm:px-3">
            {unifiedStages.map((st, idx) => {
              const Icon = st.Icon;
              const isSelected = activeStage === st.key;
              const iconColor = st.total === 0
                ? 'text-slate-400'
                : st.isCompleted
                  ? 'text-emerald-600'
                  : st.delayed > 0
                    ? 'text-[#C8102E]'
                    : isSelected || st.isActive
                      ? 'text-[#C8102E]'
                      : 'text-[#C8102E]';

              const StageTag = isClickable ? 'button' : 'div';
              const stageProps = isClickable
                ? { type: 'button', onClick: () => onStageClick(st.key) }
                : {};

              return (
                <React.Fragment key={st.key}>
                  <StageTag
                    {...stageProps}
                    title={`${st.label}: ${st.completed} Completed, ${st.pending} Pending, ${st.delayed} Delayed`}
                    className={`flex flex-col items-center justify-center gap-0.5 min-w-[52px] py-0 rounded-lg ${
                      isClickable
                        ? 'hover:bg-slate-50 transition-colors cursor-pointer focus:outline-none'
                        : 'select-none'
                    }`}
                  >
                    <Icon size={16} strokeWidth={1.85} className={iconColor} />
                    <span className="text-sm font-bold text-slate-900 tabular-nums leading-none mt-0.5">
                      {st.total}
                    </span>
                    <span className={`text-[10px] font-semibold leading-tight ${isSelected ? 'text-[#C8102E]' : 'text-slate-600'}`}>
                      {st.label}
                    </span>
                  </StageTag>

                  {idx < unifiedStages.length - 1 && (
                    <ArrowRight size={12} strokeWidth={1.5} className="text-slate-300 shrink-0 -mt-3" />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  const activeFilterLabel =
    FILTER_OPTIONS.find((f) => f.key === activeFilter)?.label.toLowerCase() || activeFilter;

  return (
    <section className="bg-white rounded-xl border border-[#E5E7EB] shadow-2xs p-3 sm:p-3.5 space-y-2.5 h-full flex flex-col justify-between">
      {/* Header & Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <h3 className="text-xs font-bold text-slate-900 truncate">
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
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#C8102E] text-white border-[#C8102E]'
                    : 'bg-[#F9FAFB] text-slate-600 border-[#E5E7EB] hover:border-[#C8102E]/40 hover:text-[#C8102E]'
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
        <div className="pb-0.5">
          <div className="flex flex-wrap sm:flex-nowrap items-start justify-center sm:justify-between gap-x-2 gap-y-3 px-1 pt-5 pb-1">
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
                  <div className="relative group flex flex-col items-center flex-1 min-w-[76px] max-w-[100px]">
                    {/* Dark Tooltip on Hover / Tap */}
                    <div
                      role="tooltip"
                      className={`pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-md bg-slate-900 px-2 py-0.5 text-[10.5px] font-medium text-white shadow-md transition-opacity duration-150 ${
                        isTooltipOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {tooltipText}
                    </div>

                    {/* 36px Circular Stage Icon */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenTooltipKey((prev) => (prev === stage.key ? null : stage.key))
                        }
                        onBlur={() => setOpenTooltipKey(null)}
                        aria-label={`${stage.label}: ${tooltipText}`}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform duration-150 hover:scale-105 cursor-pointer ${style.circleCls}`}
                      >
                        <Icon size={16} strokeWidth={2} />
                      </button>
                      {stage.statusKey === 'completed' && (
                        <span
                          className="pointer-events-none absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-white border border-[#C8102E] text-[#C8102E] flex items-center justify-center shadow-2xs"
                          aria-hidden="true"
                        >
                          <Check size={8} strokeWidth={3} />
                        </span>
                      )}
                    </div>

                    {/* Stage Name */}
                    <span
                      className={`mt-1.5 text-center text-[11px] font-semibold leading-tight max-w-[96px] line-clamp-2 ${
                        stage.statusKey === 'upcoming'
                          ? 'text-slate-500'
                          : stage.statusKey === 'current'
                          ? 'text-[#C8102E]'
                          : 'text-slate-900'
                      }`}
                    >
                      {stage.label}
                    </span>

                    {/* Count Line */}
                    <p className="mt-0.5 text-[10px] text-gray-500 text-center">
                      {stage.done} / {stage.total} jobs
                    </p>
                  </div>

                  {/* Connector Line */}
                  {nextStage && (
                    <div className="hidden sm:flex flex-1 items-center mt-[18px] px-0.5 min-w-[8px]">
                      {isSolidConnector ? (
                        <div className="w-full h-0.5 bg-[#C8102E] rounded-full" />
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
