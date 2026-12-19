import { useState, useMemo, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  ChevronRight,
  Table as TableIcon,
  BarChart3,
  GanttChartSquare,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import api from '../../services/api';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { getJobStatusInfo, getJobProgressPct } from '../DepartmentDashboard';
import JobGanttTimeline from '../../components/timeline/JobGanttTimeline';

const FALLBACK_DEPARTMENTS = [
  { key: 'marketing', routeKey: 'marketing', label: 'Marketing' },
  { key: 'design', routeKey: 'design', label: 'Design – Electrical' },
  { key: 'mechanical', routeKey: 'mechanical', label: 'Design – Mechanical' },
  { key: 'purchase', routeKey: 'purchase', label: 'Purchase' },
  { key: 'production', routeKey: 'production', label: 'Production' },
  { key: 'qc', routeKey: 'production', label: 'Testing / QC' },
  { key: 'dispatch', routeKey: 'dispatch', label: 'Dispatch' },
];

const ROUTE_KEY_MAP = {
  marketing: 'marketing',
  design: 'design',
  electrical: 'design',
  mechanical: 'mechanical',
  purchase: 'purchase',
  procurement: 'purchase',
  production: 'production',
  qc: 'production',
  testing: 'production',
  dispatch: 'dispatch',
};

const PROJECT_DONUT_COLORS = [
  '#C8102E',
  '#2B7CD3',
  '#10B981',
  '#F59E0B',
  '#7C3AED',
  '#0EA5E9',
  '#EC4899',
  '#14B8A6',
  '#64748B',
];

const VIEW_MODES = [
  { key: 'table', label: 'Table', Icon: TableIcon },
  { key: 'chart', label: 'Chart', Icon: BarChart3 },
  { key: 'timeline', label: 'Timeline', Icon: GanttChartSquare },
];

function normalizeDeptKey(rawDept) {
  const s = String(rawDept || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s === 'design' || s.includes('elect')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s === 'qc' || s.includes('test')) return 'qc';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod')) return 'production';
  return s;
}

export default function AllDepartmentJobPlanningOverview({
  jobs = [],
  overdueItems = [],
  departments = [],
  onSelectDepartment,
  onViewModeChange,
}) {
  const [viewMode, setViewMode] = useState('table');

  // Inline Department-wise Gantt Timeline state
  const [selectedJobId, setSelectedJobId] = useState('');
  const [ganttSchedules, setGanttSchedules] = useState([]);
  const [handoverHistory, setHandoverHistory] = useState([]);
  const [jobTasks, setJobTasks] = useState([]);
  const [jobMeta, setJobMeta] = useState(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState('');

  const handleViewMode = (mode) => {
    setViewMode(mode);
    if (onViewModeChange) onViewModeChange(mode);
  };

  const uniqueJobs = useMemo(() => {
    const seen = new Set();
    return jobs.filter((j) => {
      const id = j?.id ?? j?._id;
      if (id === undefined || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [jobs]);

  // Auto-select first job when switching to Timeline or when list loads
  useEffect(() => {
    if (uniqueJobs.length === 0) {
      setSelectedJobId('');
      return;
    }
    const stillExists = uniqueJobs.some((j) => String(j.id ?? j._id) === String(selectedJobId));
    if (!stillExists) {
      setSelectedJobId(String(uniqueJobs[0].id ?? uniqueJobs[0]._id));
    }
  }, [uniqueJobs, selectedJobId]);

  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    return uniqueJobs.find((j) => String(j.id ?? j._id) === String(selectedJobId)) || null;
  }, [uniqueJobs, selectedJobId]);

  const fetchInlineGantt = useCallback(
    async (signal) => {
      if (!selectedJobId) {
        setGanttSchedules([]);
        return;
      }
      setTimelineLoading(true);
      setTimelineError('');
      try {
        const [tlRes, histRes, wfRes] = await Promise.allSettled([
          api.get(`/planning/jobs/${selectedJobId}/timeline`, { signal }),
          api.get(`/jobs/${selectedJobId}/handover/history`, { signal }),
          api.get(`/jobs/${selectedJobId}/workflow-state`, { signal }),
        ]);
        if (signal?.aborted) return;

        if (tlRes.status === 'fulfilled') {
          const data = tlRes.value.data;
          const list = Array.isArray(data?.schedules)
            ? data.schedules
            : Array.isArray(data?.timeline)
              ? data.timeline
              : [];
          setGanttSchedules(list);
        } else if (tlRes.reason?.code !== 'ERR_CANCELED') {
          setGanttSchedules([]);
          setTimelineError(
            tlRes.reason?.response?.data?.detail || 'Failed to load department-wise Gantt timeline.'
          );
        }

        if (histRes.status === 'fulfilled') {
          const h = histRes.value.data?.history || (Array.isArray(histRes.value.data) ? histRes.value.data : []);
          setHandoverHistory(h);
        } else {
          setHandoverHistory([]);
        }

        if (wfRes.status === 'fulfilled') {
          setJobTasks(Array.isArray(wfRes.value.data?.tasks) ? wfRes.value.data.tasks : []);
          setJobMeta(wfRes.value.data?.job || null);
        } else {
          setJobTasks([]);
          setJobMeta(null);
        }
      } finally {
        if (!signal?.aborted) {
          setTimelineLoading(false);
        }
      }
    },
    [selectedJobId]
  );

  useEffect(() => {
    if (viewMode !== 'timeline' || !selectedJobId) return;
    const controller = new AbortController();
    fetchInlineGantt(controller.signal);
    return () => controller.abort();
  }, [viewMode, selectedJobId, fetchInlineGantt]);

  const departmentList = useMemo(() => {
    if (!Array.isArray(departments) || departments.length === 0) {
      return FALLBACK_DEPARTMENTS;
    }

    const seen = new Set();
    const mapped = [];
    departments.forEach((d) => {
      const rawKey = typeof d === 'string' ? d : (d?.slug || d?.key || d?.code || d?.name || '');
      const key = normalizeDeptKey(rawKey);
      if (!key || key === 'planning' || seen.has(key)) return;
      seen.add(key);

      const fallback = FALLBACK_DEPARTMENTS.find((f) => f.key === key);
      const rawLabel = typeof d === 'string' ? '' : String(d?.label || d?.name || '').trim();
      mapped.push({
        key,
        routeKey: ROUTE_KEY_MAP[key] || key,
        label: rawLabel || fallback?.label || key.charAt(0).toUpperCase() + key.slice(1),
      });
    });

    // Ensure all operational stages appear if backend /departments omits any tracked stage
    FALLBACK_DEPARTMENTS.forEach((f) => {
      if (!seen.has(f.key)) {
        seen.add(f.key);
        mapped.push(f);
      }
    });

    return mapped;
  }, [departments]);

  const rows = useMemo(() => {
    const overdueByDept = new Map();
    overdueItems.forEach((item) => {
      const deptKey = normalizeDeptKey(item?.department);
      if (!deptKey) return;
      if (!overdueByDept.has(deptKey)) overdueByDept.set(deptKey, new Set());
      const jid = item?.jobId ?? item?.job_id ?? item?.jobNo;
      if (jid !== undefined && jid !== null) {
        overdueByDept.get(deptKey).add(String(jid));
      }
    });

    return departmentList.map((dept) => {
      let total = 0;
      let completed = 0;
      let inProgress = 0;
      let pending = 0;
      let progressSum = 0;
      const deptOverdueSet = new Set(overdueByDept.get(dept.key) || []);

      uniqueJobs.forEach((job) => {
        const ds = job?.departmentStatus || {};
        const curDept = normalizeDeptKey(job?.currentDepartment);
        const targetDept = normalizeDeptKey(job?.targetDepartment);
        const visible = Array.isArray(job?.visibleToDepartments)
          ? job.visibleToDepartments.map((d) => normalizeDeptKey(d)).filter(Boolean)
          : [];
        const lifecycle = String(job?.lifecycleStatus || '').trim().toLowerCase();
        const stageStatus = String(ds[dept.key] || '').trim().toLowerCase();

        const belongs =
          stageStatus === 'completed' ||
          stageStatus === 'in_progress' ||
          curDept === dept.key ||
          targetDept === dept.key ||
          visible.includes(dept.key) ||
          (dept.key === 'marketing' && stageStatus !== 'completed') ||
          (dept.key === 'dispatch' && lifecycle === 'completed');

        if (!belongs) return;

        total += 1;
        const statusInfo = getJobStatusInfo(job, dept.key);
        const pct = getJobProgressPct(job, dept.key);
        progressSum += pct;

        if (statusInfo.bucket === 'completed') {
          completed += 1;
        } else if (statusInfo.bucket === 'inProgress') {
          inProgress += 1;
          if (statusInfo.statusKey === 'overdue') {
            const jid = job?.id ?? job?._id ?? job?.jobNo;
            if (jid !== undefined && jid !== null) {
              deptOverdueSet.add(String(jid));
            }
          }
        } else {
          pending += 1;
        }
      });

      const overdue = deptOverdueSet.size;
      const progressPct = total > 0 ? Math.round(progressSum / total) : 0;

      return {
        ...dept,
        shortLabel: dept.label.replace('Design – ', 'Design '),
        total,
        completed,
        inProgress,
        pending,
        overdue,
        progressPct,
      };
    });
  }, [uniqueJobs, overdueItems, departmentList]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        total: acc.total + r.total,
        completed: acc.completed + r.completed,
        inProgress: acc.inProgress + r.inProgress,
        pending: acc.pending + r.pending,
        overdue: acc.overdue + r.overdue,
      }),
      { total: 0, completed: 0, inProgress: 0, pending: 0, overdue: 0 }
    );
  }, [rows]);

  const donutData = useMemo(() => {
    const counts = new Map();
    uniqueJobs.forEach((job) => {
      const rawName = String(job?.projectName || job?.project_name || '').trim();
      const label = rawName || 'Unnamed Project';
      counts.set(label, (counts.get(label) || 0) + 1);
    });

    const sorted = Array.from(counts.entries())
      .map(([label, value]) => ({ key: label, label, value }))
      .sort((a, b) => b.value - a.value);

    const maxSlices = 8;
    let items = sorted;
    if (sorted.length > maxSlices) {
      const head = sorted.slice(0, maxSlices);
      const othersCount = sorted.slice(maxSlices).reduce((sum, item) => sum + item.value, 0);
      items = [...head, { key: '__others__', label: 'Others', value: othersCount }];
    }

    const colored = items.map((item, idx) => ({
      ...item,
      color: item.key === '__others__'
        ? '#64748B'
        : PROJECT_DONUT_COLORS[idx % PROJECT_DONUT_COLORS.length],
    }));

    return {
      total: uniqueJobs.length,
      legend: colored,
      slices: colored.length > 0
        ? colored
        : [{ key: 'empty', label: 'No Projects', value: 1, color: '#E2E8F0' }],
    };
  }, [uniqueJobs]);

  const activeJobNo = cleanJobNo(selectedJob?.jobNo || jobMeta?.jobNo) || selectedJobId;
  const activeProjectName = jobMeta?.projectName || selectedJob?.projectName || '';
  const activeAssignedUser =
    jobMeta?.assignedUserName ||
    jobMeta?.planningOwnerName ||
    selectedJob?.responsibleEnggName ||
    '—';
  const activeGanttTitle = activeProjectName
    ? `#${activeJobNo} · ${activeProjectName}`
    : `#${activeJobNo}`;

  return (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col h-full min-w-0">
      {/* Solid #C8102E Header Bar with Table | Chart | Timeline Toggle */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            All Department Job Planning Overview
          </h3>
        </div>
        <div className="inline-flex items-center bg-white/15 rounded-lg p-0.5 shrink-0">
          {VIEW_MODES.map(({ key, label, Icon }) => {
            const isActive = viewMode === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleViewMode(key)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#C8102E] shadow-2xs'
                    : 'text-white/90 hover:text-white'
                }`}
              >
                <Icon size={12} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* BODY */}
      {viewMode === 'table' && (
        <div className="p-3 flex-1 overflow-x-auto">
          <table className="w-full min-w-[460px] table-fixed text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-normal text-[9.5px]">
                <th className="py-2 px-1.5 w-[25%] truncate">Department</th>
                <th className="py-2 px-1 text-center w-[9%]">Total</th>
                <th className="py-2 px-1 text-center w-[12%]">Done</th>
                <th className="py-2 px-1 text-center w-[12%]">In Prog.</th>
                <th className="py-2 px-1 text-center w-[10%]">Pending</th>
                <th className="py-2 px-1 text-center w-[10%]">Overdue</th>
                <th className="py-2 px-1.5 w-[22%]">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr
                  key={row.key}
                  onClick={() => onSelectDepartment && onSelectDepartment(row.routeKey)}
                  className="hover:bg-red-50/40 transition-colors cursor-pointer group"
                >
                  <td className="py-2 px-1.5 font-semibold text-slate-800 truncate" title={row.label}>
                    <span className="inline-flex items-center gap-0.5 max-w-full group-hover:text-[#C8102E] transition-colors">
                      <span className="truncate">{row.label}</span>
                      <ChevronRight size={12} className="text-slate-300 group-hover:text-[#C8102E] transition-colors shrink-0" />
                    </span>
                  </td>
                  <td className="py-2 px-1 text-center font-bold text-slate-900 tabular-nums">
                    {row.total}
                  </td>
                  <td className="py-2 px-1 text-center font-semibold text-emerald-700 tabular-nums">
                    {row.completed}
                  </td>
                  <td className="py-2 px-1 text-center font-semibold text-blue-700 tabular-nums">
                    {row.inProgress}
                  </td>
                  <td className="py-2 px-1 text-center font-semibold text-amber-700 tabular-nums">
                    {row.pending}
                  </td>
                  <td className="py-2 px-1 text-center font-bold tabular-nums">
                    <span className={row.overdue > 0 ? 'text-[#C8102E]' : 'text-slate-400'}>
                      {row.overdue}
                    </span>
                  </td>
                  <td className="py-2 px-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#C8102E] transition-all"
                          style={{ width: `${row.progressPct}%` }}
                        />
                      </div>
                      <span className="text-[10.5px] font-bold text-slate-700 tabular-nums w-7 text-right shrink-0">
                        {row.progressPct}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewMode === 'chart' && (
        <div className="p-4 flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 min-w-0">
          <div className="relative w-[164px] h-[164px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData.slices}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={74}
                  paddingAngle={donutData.slices.length > 1 ? 2 : 0}
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {donutData.slices.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                {donutData.total > 0 && (
                  <Tooltip
                    formatter={(val, name) => {
                      const pct = donutData.total > 0 ? Math.round((Number(val) / donutData.total) * 100) : 0;
                      return [`${val} job${Number(val) === 1 ? '' : 's'} (${pct}%)`, name];
                    }}
                    contentStyle={{
                      fontSize: '11px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                      padding: '6px 10px',
                    }}
                  />
                )}
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-slate-900 tabular-nums leading-none">
                {donutData.total}
              </span>
              <span className="text-[11px] font-medium text-slate-500 mt-1">
                Projects
              </span>
            </div>
          </div>

          <div className="w-full sm:w-auto flex-1 min-w-0 max-w-full sm:max-w-[260px] max-h-[190px] overflow-y-auto pr-1 space-y-2">
            {donutData.legend.length === 0 ? (
              <p className="text-xs text-slate-400 text-center sm:text-left">
                No project data available.
              </p>
            ) : (
              donutData.legend.map((item) => {
                const pct = donutData.total > 0 ? Math.round((item.value / donutData.total) * 100) : 0;
                return (
                  <div key={item.key} className="flex items-center justify-between gap-2.5 text-xs min-w-0">
                    <span className="flex items-center gap-2 text-slate-600 min-w-0" title={item.label}>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-1 tabular-nums shrink-0">
                      <span className="font-bold text-slate-800">{item.value}</span>
                      <span className="text-[10.5px] text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {viewMode === 'timeline' && (
        <div className="p-2.5 flex-1 flex flex-col gap-2 min-w-0 bg-[#F8FAFC]">
          {/* Compact Inline Job Selector Toolbar (No Popup Modal) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <label
                htmlFor="overview-gantt-job-select"
                className="text-[11px] font-bold text-slate-600 shrink-0"
              >
                Job:
              </label>
              <select
                id="overview-gantt-job-select"
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                disabled={uniqueJobs.length === 0}
                className="h-7 px-2 rounded-lg border border-slate-200 bg-white text-[11.5px] font-semibold text-slate-800 max-w-full sm:max-w-[360px] truncate focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] shadow-2xs"
              >
                {uniqueJobs.length === 0 ? (
                  <option value="">No jobs available</option>
                ) : (
                  uniqueJobs.map((j) => {
                    const id = String(j.id ?? j._id);
                    const jNo = cleanJobNo(j.jobNo) || id;
                    const proj = j.projectName ? ` · ${j.projectName}` : '';
                    const panel = j.panelName ? ` — ${j.panelName}` : '';
                    return (
                      <option key={id} value={id}>
                        #{jNo}{proj}{panel}
                      </option>
                    );
                  })
                )}
              </select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedJobId && (
                <Link
                  to={`/admin/jobs/${selectedJobId}`}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shadow-2xs"
                >
                  <span>Open Full Job</span>
                  <ExternalLink size={11} />
                </Link>
              )}
              <button
                type="button"
                onClick={() => fetchInlineGantt()}
                disabled={timelineLoading || !selectedJobId}
                title="Refresh timeline"
                aria-label="Refresh timeline"
                className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
              >
                <RefreshCw size={12} className={timelineLoading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Compact Scrollable Inline Department-wise Gantt Timeline */}
          {timelineLoading ? (
            <div className="py-10 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
              <RefreshCw size={18} className="animate-spin text-[#C8102E] mx-auto mb-1.5" />
              Loading department-wise Gantt timeline...
            </div>
          ) : timelineError ? (
            <div className="py-8 text-center text-xs text-rose-600 bg-white rounded-xl border border-rose-200 space-y-2">
              <p className="font-semibold">{timelineError}</p>
              <button
                type="button"
                onClick={() => fetchInlineGantt()}
                className="px-3 py-1 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : ganttSchedules.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
              No department timeline schedules found for this job.
            </div>
          ) : (
            <div className="max-h-[320px] overflow-auto rounded-xl border border-slate-200/80 bg-white">
              <JobGanttTimeline
                schedules={ganttSchedules}
                jobTitle={activeGanttTitle}
                jobNo={activeJobNo}
                assignedUser={activeAssignedUser}
                handoverHistory={handoverHistory}
                tasks={jobTasks}
                embedded={true}
                showSummary={false}
                onDelaySubmitted={() => fetchInlineGantt()}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
