import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import {
  FileText,
  CalendarRange,
  PieChart as PieChartIcon,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { formatDateDMY } from '../../utils/dateFormat';

const TASK_CATEGORIES = [
  { key: 'planned', label: 'Planned', color: '#94A3B8' },
  { key: 'in_progress', label: 'In Progress', color: '#F97316' },
  { key: 'completed', label: 'Completed', color: '#3B82C4' },
  { key: 'on_hold', label: 'On Hold', color: '#7C3AED' },
  { key: 'overdue', label: 'Overdue', color: '#C8102E' },
];

const STATUS_BADGE = {
  planned: 'bg-slate-100 text-slate-700 border-slate-300',
  in_progress: 'bg-orange-50 text-orange-700 border-orange-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  on_hold: 'bg-purple-50 text-purple-700 border-purple-200',
  overdue: 'bg-red-50 text-[#C8102E] border-red-200',
};

function toMs(dStr) {
  if (!dStr) return null;
  const parsed = new Date(`${String(dStr).slice(0, 10)}T00:00:00Z`).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

function classifyTaskStatus(s) {
  const overdueStatus = String(s.overdue_status || s.overdueStatus || '').trim().toLowerCase();
  const rawStatus = String(s.status || '').trim().toLowerCase();
  const isCompleted =
    overdueStatus === 'completed' ||
    overdueStatus === 'completed late' ||
    rawStatus === 'completed' ||
    rawStatus === 'closed' ||
    rawStatus === 'dispatched' ||
    Boolean(s.actual_completion_date || s.actualCompletionDate);

  if (isCompleted) return 'completed';
  if (rawStatus.includes('hold') || rawStatus.includes('pause')) return 'on_hold';
  if (overdueStatus === 'overdue' || Number(s.overdue_days || s.overdueDays || 0) > 0) return 'overdue';
  if (overdueStatus === 'on time' || overdueStatus === 'due today' || rawStatus.includes('progress') || rawStatus.includes('active')) {
    return 'in_progress';
  }
  return 'planned';
}

export default function JobManagementCards({
  job,
  schedules = [],
  loading = false,
  onViewDetails,
  onViewTimeline,
  onViewAnalytics,
}) {
  // Derive real timeline summary strictly from this job's schedules
  const timeline = useMemo(() => {
    if (!schedules.length) {
      return {
        plannedStart: null,
        plannedEnd: job?.plannedEndDate || null,
        actualEnd: null,
        handoverDate: null,
        overdueDays: job?.overdueDays || 0,
        plannedPct: 0,
        overduePct: 0,
        hasRange: false,
      };
    }

    const startDates = schedules
      .map((s) => s.planned_start_date || s.plannedStartDate || s.actual_start_date || s.actualStartDate)
      .filter(Boolean)
      .sort();
    const endDates = schedules
      .map((s) => s.original_target_date || s.originalEndDate)
      .filter(Boolean)
      .sort();
    const completedDates = schedules
      .map((s) => s.actual_completion_date || s.actualCompletionDate)
      .filter(Boolean)
      .sort();
    const handoverDates = schedules
      .map((s) => s.handover_date || s.handoverDate)
      .filter(Boolean)
      .sort();

    const maxOverdue = schedules.reduce(
      (max, s) => Math.max(max, Number(s.overdue_days || s.overdueDays || 0)),
      0
    );

    const plannedStart = startDates[0] || null;
    const plannedEnd = endDates[endDates.length - 1] || job?.plannedEndDate || null;
    const allCompleted = schedules.every((s) => Boolean(s.actual_completion_date || s.actualCompletionDate));
    const actualEnd = allCompleted && completedDates.length ? completedDates[completedDates.length - 1] : null;
    const handoverDate = handoverDates.length ? handoverDates[handoverDates.length - 1] : null;

    // Build real mini Gantt bar proportions
    const startMs = toMs(plannedStart);
    const endMs = toMs(plannedEnd);
    const todayMs = toMs(new Date().toISOString().slice(0, 10));
    const hasRange = startMs !== null && endMs !== null && endMs >= startMs;
    let plannedPct = 0;
    let overduePct = 0;
    if (hasRange) {
      const totalEnd = maxOverdue > 0 && todayMs && todayMs > endMs ? todayMs : endMs;
      const span = Math.max(86400000, totalEnd - startMs);
      plannedPct = Math.max(15, Math.min(100, ((endMs - startMs) / span) * 100));
      overduePct = maxOverdue > 0 ? Math.max(0, 100 - plannedPct) : 0;
    }

    return {
      plannedStart,
      plannedEnd,
      actualEnd,
      handoverDate,
      overdueDays: maxOverdue,
      plannedPct,
      overduePct,
      hasRange,
    };
  }, [schedules, job]);

  // Task-level status counts strictly for tasks linked to this selected job
  const analytics = useMemo(() => {
    const counts = { planned: 0, in_progress: 0, completed: 0, on_hold: 0, overdue: 0 };
    schedules.forEach((s) => {
      const bucket = classifyTaskStatus(s);
      counts[bucket] += 1;
    });
    const total = schedules.length;
    const dist = TASK_CATEGORIES.map((c) => ({
      ...c,
      count: counts[c.key],
    }));
    const nonZero = dist.filter((d) => d.count > 0);
    return { counts, total, dist, nonZero };
  }, [schedules]);

  if (!job) return null;

  const badgeCls = STATUS_BADGE[job.dashboardCategory] || STATUS_BADGE.planned;
  const displayStatus = job.originalStatus || job.dashboardCategoryLabel || '—';
  const donutData = analytics.nonZero.length > 0
    ? analytics.nonZero
    : [{ key: 'empty', label: 'No Tasks', count: 1, color: '#E2E8F0' }];

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
      {/* Card 1: View Job Details */}
      <button
        type="button"
        onClick={onViewDetails}
        className="group text-left flex flex-col h-full bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 transition-all cursor-pointer"
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 group-hover:bg-slate-900 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
            <FileText size={17} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 leading-tight">View Job Details</h4>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Core job information, department assignment, and workflow status.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 space-y-2 text-xs flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Job Number</span>
            <span className="font-mono font-bold text-slate-900">#{job.jobNo}</span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-slate-500 shrink-0">Job Name</span>
            <span className="font-semibold text-slate-800 text-right truncate max-w-[170px]" title={job.jobName}>
              {job.jobName || '—'}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-slate-500 shrink-0">Project Name</span>
            <span className="font-semibold text-slate-800 text-right truncate max-w-[170px]" title={job.projectName}>
              {job.projectName || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Department</span>
            <span className="font-semibold text-slate-800">{job.departmentLabel || '—'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Engineer</span>
            <span className="text-slate-700 truncate max-w-[170px]" title={job.responsibleEngineer}>
              {job.responsibleEngineer || 'Unassigned'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 shrink-0">Current Status</span>
            <span className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-bold ${badgeCls}`}>
              {displayStatus}
            </span>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-slate-800 group-hover:text-[#C8102E]">
          <span>View Details</span>
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </div>
      </button>

      {/* Card 2: View Job Timeline */}
      <button
        type="button"
        onClick={onViewTimeline}
        className="group text-left flex flex-col h-full bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 transition-all cursor-pointer"
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#2B4FA8] group-hover:bg-[#2B4FA8] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
            <CalendarRange size={17} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 leading-tight">View Job Timeline</h4>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Planned schedule, actual completion, handover date, and Gantt preview.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 space-y-2 text-xs flex-1">
          {loading ? (
            <div className="py-6 text-center text-[11px] text-slate-400">Loading timeline...</div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Planned Start</span>
                <span className="font-mono text-[11px] font-semibold text-slate-800">
                  {formatDateDMY(timeline.plannedStart)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Planned End</span>
                <span className="font-mono text-[11px] font-semibold text-slate-800">
                  {formatDateDMY(timeline.plannedEnd)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Actual Completion</span>
                <span className="font-mono text-[11px] text-slate-700">
                  {timeline.actualEnd ? formatDateDMY(timeline.actualEnd) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Handover Date</span>
                <span className="font-mono text-[11px] text-slate-700">
                  {formatDateDMY(timeline.handoverDate)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Overdue Days</span>
                {timeline.overdueDays > 0 ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-red-50 border border-red-200 text-[#C8102E] text-[10px] font-bold">
                    <AlertTriangle size={10} />
                    {timeline.overdueDays}d overdue
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-700">On Time</span>
                )}
              </div>

              {/* Mini Gantt Preview */}
              <div className="pt-2">
                {timeline.hasRange ? (
                  <div className="space-y-1">
                    <div className="relative h-3.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <div
                        className="absolute top-0 bottom-0 left-0 bg-[#2B4FA8]"
                        style={{ width: `${timeline.plannedPct}%` }}
                      />
                      {timeline.overduePct > 0 && (
                        <div
                          className="absolute top-0 bottom-0 bg-[#C8102E]"
                          style={{ left: `${timeline.plannedPct}%`, width: `${timeline.overduePct}%` }}
                        />
                      )}
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>{formatDateDMY(timeline.plannedStart)}</span>
                      <span>{formatDateDMY(timeline.plannedEnd)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-2.5 py-2 text-center">
                    No schedule dates available
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#2B4FA8] group-hover:text-[#C8102E]">
          <span>View Timeline</span>
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </div>
      </button>

      {/* Card 3: View Job Analytics */}
      <button
        type="button"
        onClick={onViewAnalytics}
        className="group text-left flex flex-col h-full bg-white rounded-xl border border-slate-200 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 transition-all cursor-pointer"
      >
        <div className="flex items-start gap-3 mb-3">
          <div className="w-9 h-9 rounded-lg bg-[#C8102E]/10 text-[#C8102E] group-hover:bg-[#C8102E] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
            <PieChartIcon size={17} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 leading-tight">View Job Analytics</h4>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Task-level status breakdown linked strictly to Job #{job.jobNo}.
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-3 flex-1 flex flex-col justify-center">
          {loading ? (
            <div className="py-6 text-center text-[11px] text-slate-400">Loading task analytics...</div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="relative w-[108px] h-[108px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={30}
                      outerRadius={48}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      isAnimationActive={false}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    {analytics.nonZero.length > 0 && (
                      <Tooltip
                        formatter={(value, name) => [`${value} tasks`, name]}
                        contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #E2E8F0' }}
                      />
                    )}
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[8px] font-semibold uppercase text-slate-400">Tasks</span>
                  <span className="text-sm font-bold text-slate-900 leading-none tabular-nums">
                    {analytics.total}
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-1 text-[11px] min-w-0">
                {analytics.dist.map((cat) => (
                  <div key={cat.key} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-600 truncate">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                      {cat.label}
                    </span>
                    <span className="font-bold text-slate-900 tabular-nums">{cat.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!loading && analytics.total === 0 && (
            <p className="text-[10px] text-slate-400 text-center mt-2">
              No tasks linked to this job yet.
            </p>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-[#C8102E]">
          <span>View Analytics</span>
          <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </div>
      </button>
    </div>
  );
}
