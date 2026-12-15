import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, X } from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import api from '../../services/api';
import JobManagementCards from './JobManagementCards';
import JobGanttTimeline from '../timeline/JobGanttTimeline';
import { formatDateDMY } from '../../utils/dateFormat';

const TASK_CATEGORIES = [
  { key: 'planned', label: 'Planned Tasks', color: '#94A3B8' },
  { key: 'in_progress', label: 'In Progress Tasks', color: '#F97316' },
  { key: 'completed', label: 'Completed Tasks', color: '#3B82C4' },
  { key: 'on_hold', label: 'On Hold Tasks', color: '#7C3AED' },
  { key: 'overdue', label: 'Overdue Tasks', color: '#C8102E' },
];

const DEPT_LABELS = {
  marketing: 'Marketing',
  design: 'Electrical Design',
  mechanical: 'Mechanical Design',
  purchase: 'Procurement',
  production: 'Production',
  qc: 'QC',
  dispatch: 'Dispatch',
};

function classifyTask(s) {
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

export default function JobManagementModal({
  job,
  isAdmin = true,
  initialPanel = 'cards',
  initialSchedules = null,
  onClose,
}) {
  const navigate = useNavigate();
  const [activePanel, setActivePanel] = useState(initialPanel || 'cards'); // 'cards' | 'timeline' | 'analytics'
  const [schedules, setSchedules] = useState(() => (Array.isArray(initialSchedules) ? initialSchedules : []));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActivePanel(initialPanel || 'cards');
  }, [job?.jobId, job?.jobNo, initialPanel]);

  useEffect(() => {
    if (!job) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [job, onClose]);

  useEffect(() => {
    if (Array.isArray(initialSchedules)) {
      setSchedules(initialSchedules);
      setLoading(false);
      return;
    }
    if (!job?.jobNo) {
      setSchedules([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get('/analytics/overdue-summary', { params: { job: job.jobNo } })
      .then((res) => {
        if (cancelled) return;
        const ganttJobs = Array.isArray(res.data?.ganttJobs) ? res.data.ganttJobs : [];
        const matched = ganttJobs.find(
          (gj) => String(gj.jobNo || '').toLowerCase() === String(job.jobNo || '').toLowerCase() || gj.jobId === job.jobId
        );
        setSchedules(Array.isArray(matched?.schedules) ? matched.schedules : []);
      })
      .catch(() => {
        if (!cancelled) setSchedules([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [job?.jobId, job?.jobNo, initialSchedules]);

  const analytics = useMemo(() => {
    const counts = { planned: 0, in_progress: 0, completed: 0, on_hold: 0, overdue: 0 };
    schedules.forEach((s) => { counts[classifyTask(s)] += 1; });
    const total = schedules.length;
    const dist = TASK_CATEGORIES.map((c) => ({
      ...c,
      count: counts[c.key],
      pct: total > 0 ? Math.round((counts[c.key] / total) * 100) : 0,
    }));
    const nonZero = dist.filter((d) => d.count > 0);
    return { total, dist, nonZero };
  }, [schedules]);

  if (!job) return null;

  const detailPath = isAdmin ? `/admin/jobs/${job.jobId}` : `/jobs/${job.jobId}`;
  const donutData = analytics.nonZero.length > 0
    ? analytics.nonZero
    : [{ key: 'empty', label: 'No Tasks', count: 1, color: '#E2E8F0' }];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Job Management for Job #${job.jobNo}`}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-slate-50 rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            {activePanel !== 'cards' && (
              <button
                type="button"
                onClick={() => setActivePanel('cards')}
                className="h-[30px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft size={13} />
                <span>Cards</span>
              </button>
            )}
            <div className="min-w-0">
              <p className="text-sm text-slate-600 truncate">
                Project: <strong className="font-bold text-slate-900">{(job.projectName || '').trim() || '—'}</strong>
                {job.departmentLabel ? <span className="text-slate-500"> &middot; {job.departmentLabel}</span> : null}
              </p>
              <h3 className="text-xs text-slate-600 truncate mt-0.5">
                <strong className="font-bold text-slate-900">Job #{job.jobNo}</strong>
                <span> &mdash; {job.jobName || 'Unnamed Job'}</span>
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-[30px] w-[30px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto">
          {activePanel === 'cards' && (
            <JobManagementCards
              job={job}
              schedules={schedules}
              loading={loading}
              onViewDetails={() => navigate(detailPath)}
              onViewTimeline={() => setActivePanel('timeline')}
              onViewAnalytics={() => setActivePanel('analytics')}
            />
          )}

          {activePanel === 'timeline' && (
            <JobGanttTimeline
              schedules={schedules}
              jobTitle={`#${job.jobNo} · ${job.projectName || ''}`}
            />
          )}

          {activePanel === 'analytics' && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
              <div className="flex flex-col md:flex-row items-center justify-center gap-8">
                <div className="relative w-[200px] h-[200px] shrink-0">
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
                        innerRadius={52}
                        outerRadius={90}
                        stroke="#FFFFFF"
                        strokeWidth={2.5}
                        isAnimationActive={false}
                      >
                        {donutData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      {analytics.nonZero.length > 0 && (
                        <Tooltip formatter={(v, n) => [`${v} tasks`, n]} />
                      )}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-medium text-slate-500 uppercase">Total Tasks</span>
                    <span className="text-2xl font-bold text-slate-900 tabular-nums">{analytics.total}</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2 w-full max-w-[280px]">
                  {analytics.dist.map((cat) => (
                    <div key={cat.key} className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/50 text-xs">
                      <span className="w-6 h-4 rounded-[4px] shrink-0" style={{ backgroundColor: cat.color }} />
                      <span className="font-semibold text-slate-800 flex-1">{cat.label}</span>
                      <span className="font-bold text-slate-900 tabular-nums">{cat.count}</span>
                      <span className="text-[11px] text-slate-500 w-9 text-right tabular-nums">{cat.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {schedules.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                  No tasks linked to Job #{job.jobNo} yet.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
                      <tr>
                        <th className="py-2 px-3">Department / Task</th>
                        <th className="py-2 px-3">Planned Start</th>
                        <th className="py-2 px-3">Planned End</th>
                        <th className="py-2 px-3">Actual Completion</th>
                        <th className="py-2 px-3">Overdue</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {schedules.map((s) => {
                        const deptKey = String(s.department || '').toLowerCase();
                        return (
                          <tr key={s.id || deptKey}>
                            <td className="py-2 px-3 font-semibold text-slate-800">
                              {DEPT_LABELS[deptKey] || s.department}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px]">{formatDateDMY(s.planned_start_date)}</td>
                            <td className="py-2 px-3 font-mono text-[11px]">{formatDateDMY(s.original_target_date)}</td>
                            <td className="py-2 px-3 font-mono text-[11px]">{formatDateDMY(s.actual_completion_date)}</td>
                            <td className="py-2 px-3">
                              {Number(s.overdue_days || 0) > 0 ? (
                                <span className="text-[#C8102E] font-bold">{s.overdue_days}d</span>
                              ) : '—'}
                            </td>
                            <td className="py-2 px-3">{s.overdue_status || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
