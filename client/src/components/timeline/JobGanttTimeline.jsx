import React, { useMemo } from 'react';
import { Calendar, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { formatDateDMY } from '../../utils/dateFormat';

const DEPT_LABELS = {
  marketing: 'Marketing',
  design: 'Electrical Design',
  mechanical: 'Mechanical Design',
  purchase: 'Procurement',
  production: 'Production',
  qc: 'QC',
  dispatch: 'Dispatch',
};

const DEPT_ORDER = ['marketing', 'design', 'mechanical', 'purchase', 'production', 'qc', 'dispatch'];

function toMs(dStr) {
  if (!dStr) return null;
  const parsed = new Date(`${String(dStr).slice(0, 10)}T00:00:00Z`).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

const STATUS_STYLE = {
  Completed: { bar: 'bg-[#18A058]', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-[#18A058]' },
  'Completed Late': { bar: 'bg-[#C8102E]', badge: 'bg-red-50 text-[#C8102E] border-red-200', dot: 'bg-[#C8102E]' },
  'On Time': { bar: 'bg-[#2B4FA8]', badge: 'bg-blue-50 text-[#2B4FA8] border-blue-200', dot: 'bg-[#2B4FA8]' },
  'Due Today': { bar: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
  Overdue: { bar: 'bg-[#C8102E]', badge: 'bg-red-50 text-[#C8102E] border-red-200', dot: 'bg-[#C8102E]' },
  'Pending Deadline': { bar: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
};

export default function JobGanttTimeline({
  schedules = [],
  jobTitle = '',
  handoverHistory = [],
  onSelectSchedule,
}) {
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const orderedRows = useMemo(() => {
    const list = [...schedules];
    list.sort((a, b) => {
      const ia = DEPT_ORDER.indexOf((a.department || '').toLowerCase());
      const ib = DEPT_ORDER.indexOf((b.department || '').toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return list;
  }, [schedules]);

  const handoverByDept = useMemo(() => {
    const map = {};
    (handoverHistory || []).forEach((h) => {
      const fromD = (h.fromDepartment || h.from_department || '').toLowerCase();
      if (fromD && !map[fromD]) {
        map[fromD] = (h.handoverDate || h.handover_at || '').slice(0, 10);
      }
    });
    return map;
  }, [handoverHistory]);

  const range = useMemo(() => {
    const points = [];
    orderedRows.forEach((s) => {
      [
        s.planned_start_date,
        s.actual_start_date,
        s.original_target_date,
        s.revised_end_date,
        s.actual_completion_date,
      ].forEach((d) => {
        const ms = toMs(d);
        if (ms !== null) points.push(ms);
      });
      if (s.overdue_status === 'Overdue') {
        points.push(toMs(todayStr));
      }
    });
    if (!points.length) {
      const nowMs = toMs(todayStr);
      return { minMs: nowMs, maxMs: nowMs + 7 * 86400000, spanMs: 7 * 86400000 };
    }
    const minMs = Math.min(...points);
    const maxMs = Math.max(...points, minMs + 86400000);
    return { minMs, maxMs, spanMs: Math.max(86400000, maxMs - minMs) };
  }, [orderedRows, todayStr]);

  const pct = (ms) => {
    if (ms === null) return 0;
    return Math.max(0, Math.min(100, ((ms - range.minMs) / range.spanMs) * 100));
  };

  if (!orderedRows.length) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
        No department timeline milestones available yet.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="flex items-center gap-2">
          <Calendar size={15} className="text-[#C8102E]" />
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Department-Wise Gantt Timeline {jobTitle ? `— ${jobTitle}` : ''}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#18A058]" />Completed On Time</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#2B4FA8]" />In Progress</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Due Today</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#C8102E]" />Overdue / Late</span>
          <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" />Pending</span>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {orderedRows.map((s) => {
          const deptKey = (s.department || '').toLowerCase();
          const deptLabel = DEPT_LABELS[deptKey] || s.department;
          const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
          const style = STATUS_STYLE[status] || STATUS_STYLE['Pending Deadline'];

          const pStartMs = toMs(s.planned_start_date || s.actual_start_date);
          const origEndMs = toMs(s.original_target_date);
          const actualEndMs = toMs(s.actual_completion_date) || (status === 'Overdue' ? toMs(todayStr) : origEndMs);

          const plannedLeft = pct(pStartMs);
          const plannedRight = origEndMs ? pct(origEndMs) : Math.min(100, plannedLeft + 8);
          const plannedWidth = Math.max(4, plannedRight - plannedLeft);

          const overdueStart = origEndMs ? pct(origEndMs) : plannedRight;
          const overdueEnd = actualEndMs && origEndMs && actualEndMs > origEndMs ? pct(actualEndMs) : overdueStart;
          const overdueWidth = overdueEnd > overdueStart ? Math.max(3, overdueEnd - overdueStart) : 0;

          const handoverDate = handoverByDept[deptKey];

          return (
            <div
              key={s.id || deptKey}
              onClick={() => onSelectSchedule && onSelectSchedule(s)}
              className={`px-4 py-3 hover:bg-slate-50/70 transition-colors ${onSelectSchedule ? 'cursor-pointer' : ''}`}
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                {/* Department & Status */}
                <div className="lg:col-span-3 flex items-center justify-between lg:block">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${style.dot}`} />
                    <span className="text-xs font-bold text-slate-900">{deptLabel}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-[3px] border text-[10px] font-bold ${style.badge}`}>
                      {status}{s.overdue_days > 0 ? ` (${s.overdue_days}d)` : ''}
                    </span>
                    {s.pending_reason && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                        Pending Reason
                      </span>
                    )}
                  </div>
                </div>

                {/* Gantt Track */}
                <div className="lg:col-span-6">
                  <div className="relative h-6 bg-slate-100 rounded-md overflow-hidden border border-slate-200">
                    {/* Planned window bar */}
                    <div
                      className={`absolute top-1 h-4 rounded-sm opacity-90 ${status === 'Overdue' || status === 'Completed Late' ? 'bg-[#2B4FA8]' : style.bar}`}
                      style={{ left: `${plannedLeft}%`, width: `${plannedWidth}%` }}
                      title={`Planned: ${formatDateDMY(s.planned_start_date)} → ${formatDateDMY(s.original_target_date)}`}
                    />
                    {/* Overdue extension bar beyond original End Date */}
                    {overdueWidth > 0 && (
                      <div
                        className="absolute top-1 h-4 rounded-r-sm bg-[#C8102E]"
                        style={{ left: `${overdueStart}%`, width: `${overdueWidth}%` }}
                        title={`Overdue extension: +${s.overdue_days || 0} day(s)`}
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                    <span>Start: <strong className="text-slate-700">{formatDateDMY(s.actual_start_date || s.planned_start_date)}</strong></span>
                    <span>Orig End: <strong className="text-slate-700">{formatDateDMY(s.original_target_date)}</strong></span>
                    {s.revised_end_date && (
                      <span>Rev: <strong className="text-[#9E0B22]">{formatDateDMY(s.revised_end_date)}</strong></span>
                    )}
                  </div>
                </div>

                {/* Actual / Handover */}
                <div className="lg:col-span-3 flex flex-wrap lg:flex-col lg:items-end justify-between gap-1 text-[11px] text-slate-600">
                  <div className="inline-flex items-center gap-1">
                    {s.actual_completion_date ? (
                      <CheckCircle2 size={12} className="text-[#18A058]" />
                    ) : s.overdue_days > 0 ? (
                      <AlertTriangle size={12} className="text-[#C8102E]" />
                    ) : (
                      <Clock size={12} className="text-slate-400" />
                    )}
                    <span>
                      Actual:{' '}
                      <strong className="text-slate-900">
                        {s.actual_completion_date ? formatDateDMY(s.actual_completion_date) : 'In Progress'}
                      </strong>
                    </span>
                  </div>
                  {handoverDate && (
                    <span className="text-[10px] text-slate-500">
                      Handover: <strong className="text-slate-700">{formatDateDMY(handoverDate)}</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
