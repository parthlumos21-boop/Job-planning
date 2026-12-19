import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Hourglass,
  Search,
  X,
  User,
} from 'lucide-react';
import api from '../../services/api';
import { formatDateDMY } from '../../utils/dateFormat';
import TimelineDepartmentDetailPanel from './TimelineDepartmentDetailPanel';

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

function fmtShortDayMonth(ms) {
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const STATUS_STYLE = {
  Completed: {
    bucket: 'on_time',
    bar: 'bg-[#18A058]',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-[#18A058]',
    pillLabel: 'On Time',
  },
  'Completed Late': {
    bucket: 'overdue',
    bar: 'bg-[#C8102E]',
    badge: 'bg-red-50 text-[#C8102E] border-red-200',
    dot: 'bg-[#C8102E]',
    pillLabel: 'Overdue',
  },
  'On Time': {
    bucket: 'in_progress',
    bar: 'bg-[#2B6CB0]',
    badge: 'bg-blue-50 text-[#2B4FA8] border-blue-200',
    dot: 'bg-[#2B6CB0]',
    pillLabel: 'In Progress',
  },
  'Due Today': {
    bucket: 'in_progress',
    bar: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    dot: 'bg-amber-500',
    pillLabel: 'Due Today',
  },
  Overdue: {
    bucket: 'overdue',
    bar: 'bg-[#C8102E]',
    badge: 'bg-red-50 text-[#C8102E] border-red-200',
    dot: 'bg-[#C8102E]',
    pillLabel: 'Overdue',
  },
  'Pending Deadline': {
    bucket: 'pending',
    bar: 'bg-slate-300',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
    pillLabel: 'Pending',
  },
};

const DAY_MS = 86400000;
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getIsoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / DAY_MS) + 1) / 7);
}

function buildTimeAxis(minMs, maxMs, scale, todayMs) {
  const safeMin = minMs ?? Date.now();
  const safeMax = Math.max(maxMs ?? safeMin + DAY_MS, safeMin + DAY_MS);

  if (scale === 'daily') {
    const startMs = safeMin - DAY_MS;
    const endMs = Math.max(safeMax + DAY_MS, startMs + 7 * DAY_MS);
    const totalDays = Math.max(1, Math.ceil((endMs - startMs) / DAY_MS));
    const stepDays = Math.max(1, Math.ceil(totalDays / 7));
    const ticks = [];
    for (let t = startMs; t < endMs; t += stepDays * DAY_MS) {
      const nextT = Math.min(endMs, t + stepDays * DAY_MS);
      const isToday = todayMs !== null && todayMs >= t && todayMs < nextT;
      ticks.push({
        ms: t,
        endMs: nextT,
        label: fmtShortDayMonth(t),
        isToday,
      });
    }
    const headerMonth = `${SHORT_MONTHS[new Date(startMs).getUTCMonth()]} ${new Date(startMs).getUTCFullYear()}`;
    return {
      startMs,
      endMs,
      spanMs: Math.max(DAY_MS, endMs - startMs),
      ticks,
      headerLabel: headerMonth,
      minWidthPx: Math.max(580, ticks.length * 56),
    };
  }

  if (scale === 'monthly') {
    const sDate = new Date(safeMin);
    const startMs = Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth(), 1);
    const eDate = new Date(safeMax);
    let endMs = Date.UTC(eDate.getUTCFullYear(), eDate.getUTCMonth() + 1, 1);
    const minEnd = Date.UTC(sDate.getUTCFullYear(), sDate.getUTCMonth() + 2, 1);
    if (endMs < minEnd) endMs = minEnd;

    const ticks = [];
    let cur = new Date(startMs);
    while (cur.getTime() < endMs && ticks.length < 36) {
      const next = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
      const nextMs = next.getTime();
      const isToday = todayMs !== null && todayMs >= cur.getTime() && todayMs < nextMs;
      ticks.push({
        ms: cur.getTime(),
        endMs: nextMs,
        label: `${SHORT_MONTHS[cur.getUTCMonth()]} ${String(cur.getUTCFullYear()).slice(-2)}`,
        isToday,
      });
      cur = next;
    }
    return {
      startMs,
      endMs,
      spanMs: Math.max(DAY_MS, endMs - startMs),
      ticks,
      headerLabel: 'Monthly',
      minWidthPx: Math.max(520, ticks.length * 130),
    };
  }

  // Default: weekly
  const sDate = new Date(safeMin);
  const dow = (sDate.getUTCDay() + 6) % 7;
  const startMs = safeMin - dow * DAY_MS;
  const endMs = Math.max(safeMax + 2 * DAY_MS, startMs + 28 * DAY_MS);
  const ticks = [];
  for (let t = startMs; t < endMs; t += 7 * DAY_MS) {
    const nextT = Math.min(endMs, t + 7 * DAY_MS);
    const d = new Date(t);
    const isToday = todayMs !== null && todayMs >= t && todayMs < nextT;
    ticks.push({
      ms: t,
      endMs: nextT,
      label: `W${getIsoWeek(d)} · ${fmtShortDayMonth(t)}`,
      isToday,
    });
  }
  const headerMonth = `${SHORT_MONTHS[new Date(startMs).getUTCMonth()]} ${new Date(startMs).getUTCFullYear()}`;
  return {
    startMs,
    endMs,
    spanMs: Math.max(DAY_MS, endMs - startMs),
    ticks,
    headerLabel: headerMonth,
    minWidthPx: Math.max(560, ticks.length * 135),
  };
}

export default function JobGanttTimeline({
  schedules = [],
  jobId = null,
  jobTitle = '',
  jobNo = '',
  assignedUser = '',
  responsibleEnggName = '',
  departmentEngineers = null,
  handoverHistory = [],
  tasks = [],
  showProjectFilter = false,
  initialProjectFilter = '',
  pageSize = 5,
  showPagination = false,
  showSummary = false,
  embedded = false,
  onSelectSchedule,
  onDelaySubmitted,
}) {
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const todayMs = useMemo(() => toMs(todayStr), [todayStr]);

  const [projectFilter, setProjectFilter] = useState(initialProjectFilter || '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('');
  const [respEngFilter, setRespEngFilter] = useState('');
  const [engSearch, setEngSearch] = useState('');
  const [scale, setScale] = useState('daily'); // default daily to match reference ticks cleanly
  const [currentPage, setCurrentPage] = useState(1);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [detailSchedule, setDetailSchedule] = useState(null);
  const [fetchedTasks, setFetchedTasks] = useState([]);
  const [fetchedHandovers, setFetchedHandovers] = useState([]);
  const [fetchedJobMeta, setFetchedJobMeta] = useState(null);

  useEffect(() => {
    setProjectFilter(initialProjectFilter || '');
  }, [initialProjectFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [projectFilter, statusFilter, deptFilter, respEngFilter, engSearch, schedules.length]);

  const detailJobId = detailSchedule?.job_id || detailSchedule?.jobId || jobId;
  const detailDeptKey = String(detailSchedule?.department || '').toLowerCase();
  const detailSchedKey = detailSchedule?.id || detailSchedule?.scheduleId || `${detailJobId || 'j'}-${detailDeptKey}`;
  const hasTasksProp = Array.isArray(tasks) && tasks.length > 0;
  const hasHandoversProp = Array.isArray(handoverHistory) && handoverHistory.length > 0;

  useEffect(() => {
    if (!detailSchedule || !detailJobId) return;
    let cancelled = false;
    setFetchedTasks([]);
    setFetchedHandovers([]);
    setFetchedJobMeta(null);

    const rowHasPreloaded = Boolean(jobId && (detailSchedule.job_id || detailSchedule.jobId) === jobId);
    const needsTasks = !rowHasPreloaded || !hasTasksProp;
    const needsHandovers = !rowHasPreloaded || !hasHandoversProp;
    const needsJobMeta = !detailSchedule?.job_no && !detailSchedule?.jobNo && (!jobNo || !assignedUser);

    Promise.allSettled([
      needsTasks ? api.get(`/jobs/${detailJobId}/workflow-state`) : Promise.resolve(null),
      needsHandovers ? api.get(`/jobs/${detailJobId}/handover/history`) : Promise.resolve(null),
      needsJobMeta ? api.get(`/jobs/${detailJobId}`) : Promise.resolve(null),
    ]).then(([wfRes, hoRes, jobRes]) => {
      if (cancelled) return;
      if (wfRes.status === 'fulfilled' && wfRes.value?.data && Array.isArray(wfRes.value.data.tasks)) {
        setFetchedTasks(wfRes.value.data.tasks);
      }
      if (hoRes.status === 'fulfilled' && hoRes.value?.data) {
        const list = Array.isArray(hoRes.value.data?.history)
          ? hoRes.value.data.history
          : Array.isArray(hoRes.value.data)
            ? hoRes.value.data
            : [];
        setFetchedHandovers(list);
      }
      if (jobRes.status === 'fulfilled' && jobRes.value?.data) {
        setFetchedJobMeta(jobRes.value.data);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailSchedKey, detailJobId, jobNo, assignedUser, hasTasksProp, hasHandoversProp]);

  const effectiveTasks = (Array.isArray(tasks) && tasks.length > 0) ? tasks : fetchedTasks;
  const effectiveHandovers = (Array.isArray(handoverHistory) && handoverHistory.length > 0) ? handoverHistory : fetchedHandovers;
  const effectiveJobNo = detailSchedule?.job_no || detailSchedule?.jobNo || jobNo || fetchedJobMeta?.jobNo || '';
  const effectiveAssignedUser = detailSchedule?.assigned_user || detailSchedule?.assignedUser || assignedUser || fetchedJobMeta?.assignedToName || fetchedJobMeta?.responsibleEnggName || '';

  const orderedRows = useMemo(() => {
    const list = [...schedules];
    list.sort((a, b) => {
      const pa = String(a.project_name || a.projectName || '').localeCompare(String(b.project_name || b.projectName || ''));
      if (pa !== 0) return pa;
      const ja = String(a.job_no || a.jobNo || '').localeCompare(String(b.job_no || b.jobNo || ''));
      if (ja !== 0) return ja;
      const ia = DEPT_ORDER.indexOf((a.department || '').toLowerCase());
      const ib = DEPT_ORDER.indexOf((b.department || '').toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return list;
  }, [schedules]);

  const resolveEngineers = (s) => {
    const deptKey = (s.department || '').toLowerCase();
    const mapEng = s.departmentEngineers?.[deptKey] || departmentEngineers?.[deptKey];
    const resp = String(
      s.responsible_engineer || s.responsibleEngineer || mapEng || s.jobResponsibleEngg || responsibleEnggName || fetchedJobMeta?.responsibleEnggName || ''
    ).trim();
    const working = String(
      s.current_working_engineer || s.currentWorkingEngineer || s.assigned_user || s.assignedUser || resp
    ).trim();
    return {
      respEngg: resp || 'Unassigned',
      workingEngg: working || resp || 'Unassigned',
    };
  };

  const projectOptions = useMemo(() => {
    const set = new Set();
    orderedRows.forEach((s) => {
      const p = String(s.project_name || s.projectName || '').trim();
      if (p) set.add(p);
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [orderedRows]);

  const hasMultipleProjects = embedded || showProjectFilter || projectOptions.length > 1;

  const projectScopedRows = useMemo(() => {
    if (!projectFilter) return orderedRows;
    return orderedRows.filter((s) => String(s.project_name || s.projectName || '').trim() === projectFilter);
  }, [orderedRows, projectFilter]);

  const filterOptions = useMemo(() => {
    const resp = new Set();
    const counts = { all: projectScopedRows.length, in_progress: 0, on_time: 0, overdue: 0, pending: 0 };
    projectScopedRows.forEach((s) => {
      const deptKey = (s.department || '').toLowerCase();
      const mapEng = s.departmentEngineers?.[deptKey] || departmentEngineers?.[deptKey];
      const r = String(s.responsible_engineer || s.responsibleEngineer || mapEng || s.jobResponsibleEngg || responsibleEnggName || '').trim();
      if (r) resp.add(r);
      const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
      const bucket = STATUS_STYLE[status]?.bucket || 'pending';
      if (counts[bucket] !== undefined) counts[bucket] += 1;
    });
    return {
      resp: [...resp].sort((a, b) => a.localeCompare(b)),
      counts,
    };
  }, [projectScopedRows, departmentEngineers, responsibleEnggName]);

  const filteredRows = useMemo(() => {
    const q = engSearch.trim().toLowerCase();
    return projectScopedRows.filter((s) => {
      const deptKey = (s.department || '').toLowerCase();
      if (deptFilter && deptKey !== deptFilter) return false;
      const mapEng = s.departmentEngineers?.[deptKey] || departmentEngineers?.[deptKey];
      const rEng = String(s.responsible_engineer || s.responsibleEngineer || mapEng || s.jobResponsibleEngg || responsibleEnggName || '').trim();
      const wEng = String(s.current_working_engineer || s.currentWorkingEngineer || s.assigned_user || rEng).trim();
      if (respEngFilter && rEng !== respEngFilter) return false;
      if (q && !rEng.toLowerCase().includes(q) && !wEng.toLowerCase().includes(q)) return false;

      const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
      const bucket = STATUS_STYLE[status]?.bucket || 'pending';
      if (statusFilter !== 'all' && bucket !== statusFilter) return false;
      return true;
    });
  }, [projectScopedRows, deptFilter, respEngFilter, engSearch, statusFilter, departmentEngineers, responsibleEnggName]);

  const range = useMemo(() => {
    const points = [todayMs];
    const sourceRows = filteredRows.length > 0 ? filteredRows : orderedRows;
    sourceRows.forEach((s) => {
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
    });
    const minMs = Math.min(...points);
    const maxMs = Math.max(...points, minMs + DAY_MS);
    return buildTimeAxis(minMs, maxMs, scale, todayMs);
  }, [filteredRows, orderedRows, todayMs, scale]);

  const pct = (ms) => {
    if (ms === null) return 0;
    return Math.max(0, Math.min(100, ((ms - range.startMs) / range.spanMs) * 100));
  };

  const todayLeftPct = pct(todayMs);

  const summaryStats = useMemo(() => {
    const base = filteredRows;
    const total = base.length;
    const counts = { in_progress: 0, on_time: 0, overdue: 0, pending: 0 };
    let topOverdue = null;

    base.forEach((s) => {
      const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
      const bucket = STATUS_STYLE[status]?.bucket || 'pending';
      if (counts[bucket] !== undefined) counts[bucket] += 1;
      const dDays = Number(s.overdue_days || 0);
      if (bucket === 'overdue' && (!topOverdue || dDays > Number(topOverdue.overdue_days || 0))) {
        topOverdue = s;
      }
    });
    return { total, counts, topOverdue };
  }, [filteredRows]);

  const resolvedDetailSchedule = useMemo(() => {
    if (!detailSchedule) return null;
    const { respEngg, workingEngg } = resolveEngineers(detailSchedule);
    return {
      ...detailSchedule,
      responsible_engineer: respEngg,
      current_working_engineer: workingEngg,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailSchedule, departmentEngineers, responsibleEnggName, fetchedJobMeta]);

  if (!orderedRows.length) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-400">
        No department timeline milestones available yet.
      </div>
    );
  }

  const PAGE_SIZE = Math.max(1, Number(pageSize) || 5);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const displayRows = showPagination
    ? filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : filteredRows;

  const handleRowClick = (s) => {
    setDetailSchedule(s);
    onSelectSchedule?.(s);
  };

  const topOverdueDept = summaryStats.topOverdue
    ? (DEPT_LABELS[(summaryStats.topOverdue.department || '').toLowerCase()] || summaryStats.topOverdue.department)
    : '';
  const topOverdueDays = Number(summaryStats.topOverdue?.overdue_days || 0);
  const topOverdueReason = [
    summaryStats.topOverdue?.latest_delay_reason || summaryStats.topOverdue?.latestDelayReason,
    summaryStats.topOverdue?.remarks || summaryStats.topOverdue?.latest_delay_remarks,
  ].map((v) => String(v || '').trim()).filter(Boolean).join(' — ');

  return (
    <div className="space-y-3">
      <div className={embedded ? 'bg-white' : 'bg-white rounded-xl border border-slate-200 shadow-2xs'}>
        {/* Header + 5-Dot Legend + Scale Switcher */}
        {embedded ? (
          <div className="px-3 py-1.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">
              Showing {displayRows.length} timeline {displayRows.length === 1 ? 'record' : 'records'} · Click any row to update delay reason
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px] font-semibold">
                {['daily', 'weekly', 'monthly'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setScale(m)}
                    className={`px-2 py-0.5 rounded-md capitalize cursor-pointer transition-colors ${
                      scale === m ? 'bg-[#C8102E] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setScale('daily')}
                title="Focus Today's Daily View"
                className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                  scale === 'daily'
                    ? 'border-[#C8102E] bg-red-50 text-[#C8102E]'
                    : 'border-slate-200 bg-white text-[#C8102E] hover:bg-red-50'
                }`}
              >
                Today
              </button>
            </div>
          </div>
        ) : (
        <div className="px-4 py-3 border-b border-slate-200 border-l-4 border-l-[#C8102E] flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar size={16} className="text-[#C8102E] shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              Department-wise Gantt Timeline {jobTitle ? `— ${jobTitle}` : ''}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* 5-Dot Legend */}
            <div className="hidden xl:flex items-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#18A058]" />Completed On Time</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#2B6CB0]" />In Progress</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" />Due Today</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#C8102E]" />Overdue / Late</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" />Pending</span>
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px] font-semibold">
              {['daily', 'weekly', 'monthly'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setScale(m)}
                  className={`px-2 py-0.5 rounded-md capitalize cursor-pointer transition-colors ${
                    scale === m ? 'bg-[#C8102E] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setScale('daily')}
              title="Focus Today's Daily View"
              className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
                scale === 'daily'
                  ? 'border-[#C8102E] bg-red-50 text-[#C8102E]'
                  : 'border-slate-200 bg-white text-[#C8102E] hover:bg-red-50'
              }`}
            >
              Today
            </button>
          </div>
        </div>
        )}

        {/* Optional Filter Bar (shown in All-Projects Monitoring view) */}
        {showProjectFilter && (
          <div className="px-4 py-2 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[140px]">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={engSearch}
                onChange={(e) => setEngSearch(e.target.value)}
                placeholder="Search engineer..."
                className="w-full h-7.5 pl-7 pr-6 rounded-md border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#C8102E]"
              />
              {engSearch && (
                <button
                  type="button"
                  onClick={() => setEngSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="h-7.5 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700 max-w-[165px]"
            >
              <option value="">All Projects</option>
              {projectOptions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="h-7.5 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="">All Departments</option>
              {DEPT_ORDER.map((k) => <option key={k} value={k}>{DEPT_LABELS[k]}</option>)}
            </select>

            <select
              value={respEngFilter}
              onChange={(e) => setRespEngFilter(e.target.value)}
              className="h-7.5 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700 max-w-[155px]"
            >
              <option value="">Responsible Engg</option>
              {filterOptions.resp.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-7.5 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
            >
              <option value="all">All Status ({filterOptions.counts.all})</option>
              <option value="in_progress">In Progress ({filterOptions.counts.in_progress})</option>
              <option value="on_time">On Time ({filterOptions.counts.on_time})</option>
              <option value="overdue">Overdue ({filterOptions.counts.overdue})</option>
              <option value="pending">Pending ({filterOptions.counts.pending})</option>
            </select>

            {(projectFilter || deptFilter || respEngFilter || engSearch || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setProjectFilter('');
                  setDeptFilter('');
                  setRespEngFilter('');
                  setEngSearch('');
                  setStatusFilter('all');
                }}
                className="h-7.5 px-2 rounded-md border border-slate-200 text-slate-500 hover:text-[#C8102E] text-[11px] font-semibold cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        )}

        {/* Full-Width Responsive 4-Column Timeline (No Horizontal Scroll) */}
        <div className={embedded ? 'w-full max-h-[380px] overflow-y-auto' : 'w-full'}>
          {displayRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No departments match the active filters.
            </div>
          ) : (
            <>
              {/* Phone Timeline Card View (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {displayRows.map((s) => {
                  const deptKey = (s.department || '').toLowerCase();
                  const rowKey = String(s.id || `${s.job_id || s.jobId || 'j'}-${deptKey}`);
                  const deptLabel = DEPT_LABELS[deptKey] || s.department;
                  const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
                  const style = STATUS_STYLE[status] || STATUS_STYLE['Pending Deadline'];
                  const delayDays = Number(s.overdue_days || 0);
                  const isRowOverdue = style.bucket === 'overdue' || delayDays > 0;
                  const reasonLabel = String(s.latest_delay_reason || s.latestDelayReason || '').trim();
                  const explanationText = String(s.remarks || s.latest_delay_remarks || '').trim();
                  const reasonText = [reasonLabel, explanationText].filter(Boolean).join(' — ');

                  return (
                    <div
                      key={`mob-${rowKey}`}
                      onClick={() => handleRowClick(s)}
                      className="p-3 space-y-2 hover:bg-slate-50/70 active:bg-slate-100/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {(s.job_no || s.jobNo || s.project_name || s.projectName) && (
                            <div className="text-[10.5px] font-semibold text-slate-500 truncate">
                              <span className="font-mono font-bold text-[#C8102E]">#{s.job_no || s.jobNo || '—'}</span>
                              {(s.project_name || s.projectName) ? ` · ${s.project_name || s.projectName}` : ''}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${isRowOverdue ? 'bg-[#C8102E]' : style.dot}`} />
                            <span className="text-xs font-bold text-slate-900 truncate">{deptLabel}</span>
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${style.badge}`}>
                          {isRowOverdue ? <AlertTriangle size={10} /> : style.bucket === 'on_time' ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                          <span>{isRowOverdue ? `Overdue${delayDays > 0 ? ` (${delayDays}d)` : ''}` : style.pillLabel}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10.5px] text-slate-600 tabular-nums">
                        <span>Start: <strong className="text-slate-800">{formatDateDMY(s.actual_start_date || s.planned_start_date, '—')}</strong></span>
                        <span>End: <strong className="text-slate-800">{formatDateDMY(s.original_target_date, '—')}</strong></span>
                      </div>

                      {/* Mobile Timeline Bar (Red when Overdue) */}
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isRowOverdue ? 'bg-[#C8102E]' : style.bar}`}
                          style={{ width: isRowOverdue ? '100%' : style.bucket === 'on_time' ? '100%' : '60%' }}
                        />
                      </div>

                      {(reasonText || isRowOverdue) && (
                        <div className={`rounded-lg px-2.5 py-1.5 text-[10.5px] border ${
                          isRowOverdue ? 'bg-red-50/70 border-red-200 text-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}>
                          {reasonText ? (
                            <>
                              <span className="font-bold text-[#C8102E]">Reason: </span>
                              <span className="break-words">{reasonText}</span>
                            </>
                          ) : (
                            <span className="font-semibold text-[#C8102E]">Tap to view / add delay reason</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop 4-Column Timeline (md+) */}
              <div className="hidden md:block w-full">
              {/* Clean 4-Column Header */}
              <div className="flex items-stretch border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold text-slate-700">
                <div className="w-[228px] shrink-0 border-r border-slate-200 px-3 py-2.5 flex items-center">
                  Department / Activity
                </div>

                {/* Date Ticks Axis */}
                <div className="flex-1 min-w-0 relative px-3 py-1.5">
                  <div className="relative h-4 mb-0.5 text-[10px] font-bold text-slate-700">
                    <span className="absolute left-0 top-0">{range.headerLabel}</span>
                    {todayLeftPct >= 0 && todayLeftPct <= 100 && (
                      <span
                        className="absolute top-0 -translate-x-1/2 text-[#C8102E] whitespace-nowrap"
                        style={{ left: `${todayLeftPct}%` }}
                      >
                        Today
                      </span>
                    )}
                  </div>
                  <div className="relative h-4 mx-2">
                    {range.ticks.map((t, idx) => (
                      <span
                        key={`${t.ms}-${idx}`}
                        className={`absolute top-0 -translate-x-1/2 whitespace-nowrap text-[9.5px] font-medium ${
                          t.isToday ? 'text-[#C8102E] font-bold' : 'text-slate-500'
                        }`}
                        style={{ left: `${pct(t.ms)}%` }}
                      >
                        {t.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="w-[114px] shrink-0 border-l border-slate-200 px-2 py-2.5 flex items-center justify-center whitespace-nowrap">
                  Status
                </div>
                <div className="w-[155px] shrink-0 border-l border-slate-200 px-2.5 py-2.5 flex items-center">
                  Reason / Details
                </div>
              </div>

              {/* Clean 4-Column Rows */}
              <div className="divide-y divide-slate-100">
                {displayRows.map((s, rowIdx) => {
                  const deptKey = (s.department || '').toLowerCase();
                  const rowKey = String(s.id || `${s.job_id || s.jobId || 'j'}-${deptKey}`);
                  const deptLabel = DEPT_LABELS[deptKey] || s.department;
                  const status = s.overdue_status || (s.actual_completion_date ? 'Completed' : 'Pending Deadline');
                  const style = STATUS_STYLE[status] || STATUS_STYLE['Pending Deadline'];

                  const pStartMs = toMs(s.planned_start_date || s.actual_start_date);
                  const origEndMs = toMs(s.original_target_date);
                  const actualEndMs = toMs(s.actual_completion_date) || (status === 'Overdue' ? todayMs : origEndMs);

                  const plannedLeft = pct(pStartMs);
                  const plannedRight = origEndMs ? pct(origEndMs) : Math.min(100, plannedLeft + 8);
                  const plannedWidth = Math.max(4, plannedRight - plannedLeft);

                  const overdueStart = origEndMs ? pct(origEndMs) : plannedRight;
                  const overdueEnd = actualEndMs && origEndMs && actualEndMs > origEndMs ? pct(actualEndMs) : overdueStart;
                  const overdueWidth = overdueEnd > overdueStart ? Math.max(3, overdueEnd - overdueStart) : 0;

                  const { workingEngg } = resolveEngineers(s);
                  const delayDays = Number(s.overdue_days || 0);
                  const isRowOverdue = style.bucket === 'overdue' || delayDays > 0;
                  const reasonLabel = String(s.latest_delay_reason || s.latestDelayReason || '').trim();
                  const explanationText = String(s.remarks || s.latest_delay_remarks || '').trim();
                  const reasonText = [reasonLabel, explanationText].filter(Boolean).join(' — ');
                  const isHovered = hoveredKey === rowKey;

                  return (
                    <div
                      key={rowKey}
                      onClick={() => handleRowClick(s)}
                      onMouseEnter={() => setHoveredKey(rowKey)}
                      onMouseLeave={() => setHoveredKey(null)}
                      className="flex items-stretch hover:bg-slate-50/70 transition-colors cursor-pointer group relative"
                    >
                      {/* Col 1: Department / Activity */}
                      <div className={`w-[228px] shrink-0 border-r border-slate-200 px-3 flex flex-col justify-center min-w-0 ${embedded ? 'py-1.5' : 'py-2.5'}`}>
                        {hasMultipleProjects && (s.project_name || s.projectName || s.job_no || s.jobNo) && (
                          <div className="text-[10px] font-semibold text-slate-500 truncate mb-0.5">
                            <span className="font-mono font-bold text-[#C8102E]">#{s.job_no || s.jobNo || '—'}</span>
                            {(s.project_name || s.projectName) ? ` · ${s.project_name || s.projectName}` : ''}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                          <span className="text-xs font-bold text-slate-900 truncate">{deptLabel}</span>
                        </div>

                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          {isRowOverdue ? (
                            <>
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[9.5px] font-bold text-[#C8102E]">
                                Overdue ({delayDays}d)
                              </span>
                              {!reasonText && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[9.5px] font-semibold text-amber-700">
                                  Pending Reason
                                </span>
                              )}
                            </>
                          ) : (
                            <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold ${style.badge}`}>
                              {style.pillLabel}
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] text-slate-500 mt-1 whitespace-nowrap tabular-nums">
                          {s.planned_start_date || s.actual_start_date
                            ? `Start: ${formatDateDMY(s.actual_start_date || s.planned_start_date)} `
                            : ''}
                          {s.original_target_date ? `End: ${formatDateDMY(s.original_target_date)}` : ''}
                        </div>
                      </div>

                      {/* Col 2: Date Grid & Clean Rounded Pill Bars + Hover Card */}
                      <div className={`flex-1 min-w-0 relative flex items-center px-3 ${embedded ? 'py-1.5' : 'py-2.5'}`}>
                        {/* Vertical Date Gridlines */}
                        {range.ticks.map((t, idx) => (
                          <div
                            key={`${t.ms}-line-${idx}`}
                            className="absolute top-0 bottom-0 w-px bg-slate-100 pointer-events-none"
                            style={{ left: `${pct(t.ms)}%` }}
                          />
                        ))}
                        {/* Vertical Red Dashed Today Line */}
                        <div
                          className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#C8102E] z-10 pointer-events-none"
                          style={{ left: `${todayLeftPct}%` }}
                        />

                        {/* Planned / Main Pill Bar */}
                        <div
                          className={`relative h-3.5 rounded-full transition-opacity ${
                            isRowOverdue ? 'bg-[#C8102E]' : style.bar
                          }`}
                          style={{ left: `${plannedLeft}%`, width: `${plannedWidth}%` }}
                        />

                        {/* Overdue Red Extension Cap */}
                        {overdueWidth > 0 && (
                          <div
                            className="absolute h-3.5 rounded-r-full bg-[#9E0B22]"
                            style={{ left: `${overdueStart}%`, width: `${overdueWidth}%` }}
                          />
                        )}

                        {/* Hover Card Popover (flips above on bottom rows to avoid clipping) */}
                        {isHovered && (
                          <div
                            className={`absolute z-30 w-72 rounded-xl border border-slate-200 bg-white shadow-lg p-3 text-[11px] pointer-events-none ${
                              rowIdx >= Math.max(1, displayRows.length - 2) ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                            }`}
                            style={{ left: `${Math.min(54, Math.max(2, plannedLeft))}%` }}
                          >
                            <div className="flex items-center gap-1.5 font-bold text-slate-900 mb-1.5">
                              <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                              <span>{deptLabel}</span>
                            </div>
                            <div className="space-y-1 text-slate-600">
                              <div className="flex items-center gap-1.5">
                                <Clock size={11} className="text-slate-400 shrink-0" />
                                <span className="w-[92px] shrink-0 whitespace-nowrap text-slate-500">Start Date</span>
                                <span className="font-semibold text-slate-900 whitespace-nowrap">: {formatDateDMY(s.actual_start_date || s.planned_start_date, '—')}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Clock size={11} className="text-slate-400 shrink-0" />
                                <span className="w-[92px] shrink-0 whitespace-nowrap text-slate-500">End Date</span>
                                <span className="font-semibold text-slate-900 whitespace-nowrap">: {formatDateDMY(s.original_target_date, '—')}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <User size={11} className="text-slate-400 shrink-0" />
                                <span className="w-[92px] shrink-0 whitespace-nowrap text-slate-500">Current Owner</span>
                                <span className="font-bold text-slate-900 truncate">: {workingEngg}</span>
                              </div>
                              {(reasonLabel || explanationText) && (
                                <>
                                  {reasonLabel && (
                                    <div className="flex items-start gap-1.5">
                                      <AlertTriangle size={11} className="text-[#C8102E] mt-0.5 shrink-0" />
                                      <span className="w-[92px] shrink-0 whitespace-nowrap text-slate-500">Reason</span>
                                      <span className="font-semibold text-slate-800">: {reasonLabel}</span>
                                    </div>
                                  )}
                                  {explanationText && (
                                    <div className="flex items-start gap-1.5">
                                      <span className="w-[11px] shrink-0" />
                                      <span className="w-[92px] shrink-0 whitespace-nowrap text-slate-500">Explanation</span>
                                      <span className="text-slate-700 break-words">: {explanationText}</span>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Col 3: Status Pill */}
                      <div className={`w-[114px] shrink-0 border-l border-slate-200 px-2 flex items-center justify-center ${embedded ? 'py-1.5' : 'py-2.5'}`}>
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap shrink-0 ${style.badge}`}>
                          {style.bucket === 'overdue' ? (
                            <AlertTriangle size={10} className="shrink-0" />
                          ) : style.bucket === 'on_time' ? (
                            <CheckCircle2 size={10} className="shrink-0" />
                          ) : (
                            <Clock size={10} className="shrink-0" />
                          )}
                          <span>{style.pillLabel}</span>
                        </span>
                      </div>

                      {/* Col 4: Reason / Details */}
                      <div
                        className="w-[155px] shrink-0 border-l border-slate-200 px-2.5 py-2 flex flex-col justify-center text-[10.5px] text-slate-600 min-w-0"
                        title={reasonText}
                      >
                        {reasonLabel || explanationText ? (
                          <div className="space-y-0.5 min-w-0">
                            {reasonLabel && (
                              <div className="font-bold text-slate-800 text-[10px] leading-tight truncate">
                                {reasonLabel}
                              </div>
                            )}
                            {explanationText && (
                              <div className="text-[10px] text-slate-600 leading-snug break-words line-clamp-3">
                                {explanationText}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span>
                            {style.bucket === 'on_time' ? 'Completed on time' : style.bucket === 'in_progress' ? 'In progress' : '—'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            </>
          )}
        </div>

        {/* Pagination Footer (only when showPagination is enabled) */}
        {showPagination && filteredRows.length > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">
              Showing <strong className="text-slate-800">{(safePage - 1) * PAGE_SIZE + 1}</strong>–
              <strong className="text-slate-800">{Math.min(safePage * PAGE_SIZE, filteredRows.length)}</strong> of{' '}
              <strong className="text-slate-800">{filteredRows.length}</strong>{' '}
              <span className="text-[11px] text-slate-400">({PAGE_SIZE} / page)</span>
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded-md border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                .map((p, idx, arr) => (
                  <React.Fragment key={p}>
                    {idx > 0 && arr[idx - 1] !== p - 1 && <span className="px-1 text-slate-400">…</span>}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(p)}
                      className={`h-7 min-w-[28px] px-2 rounded-md border text-xs font-bold cursor-pointer ${
                        p === safePage
                          ? 'bg-[#C8102E] text-white border-[#C8102E]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p}
                    </button>
                  </React.Fragment>
                ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2.5 rounded-md border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Summary Strip (only when showSummary is enabled) */}
      {showSummary && (
      <div className="grid grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 px-3.5 py-3 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-blue-50 text-[#2B6CB0] flex items-center justify-center shrink-0">
            <Clock size={17} />
          </span>
          <div>
            <div className="text-base font-bold text-slate-900 tabular-nums">{summaryStats.counts.in_progress} / {summaryStats.total}</div>
            <div className="text-[11px] font-medium text-slate-500">In Progress</div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 px-3.5 py-3 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-emerald-50 text-[#18A058] flex items-center justify-center shrink-0">
            <CheckCircle2 size={17} />
          </span>
          <div>
            <div className="text-base font-bold text-slate-900 tabular-nums">{summaryStats.counts.on_time} / {summaryStats.total}</div>
            <div className="text-[11px] font-medium text-slate-500">On Time</div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 px-3.5 py-3 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-red-50 text-[#C8102E] flex items-center justify-center shrink-0">
            <AlertTriangle size={17} />
          </span>
          <div>
            <div className="text-base font-bold text-slate-900 tabular-nums">{summaryStats.counts.overdue} / {summaryStats.total}</div>
            <div className="text-[11px] font-medium text-slate-500">Overdue</div>
          </div>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 px-3.5 py-3 flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
            <Hourglass size={17} />
          </span>
          <div>
            <div className="text-base font-bold text-slate-900 tabular-nums">{summaryStats.counts.pending} / {summaryStats.total}</div>
            <div className="text-[11px] font-medium text-slate-500">Pending</div>
          </div>
        </div>

        <div className={`col-span-2 lg:col-span-4 rounded-xl border px-4 py-3 flex items-start gap-3 ${
          summaryStats.topOverdue ? 'bg-red-50/70 border-red-200' : 'bg-emerald-50/60 border-emerald-200'
        }`}>
          <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
            summaryStats.topOverdue ? 'bg-[#C8102E] text-white' : 'bg-[#18A058] text-white'
          }`}>
            {summaryStats.topOverdue ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
          </span>
          <div className="min-w-0">
            <div className={`text-xs font-bold ${summaryStats.topOverdue ? 'text-[#C8102E]' : 'text-emerald-800'}`}>
              {summaryStats.topOverdue ? 'Overdue Details' : 'On Schedule'}
            </div>
            <p className="text-[11px] text-slate-700 mt-0.5 leading-snug">
              {summaryStats.topOverdue
                ? `${topOverdueDept} is overdue by ${topOverdueDays} day${topOverdueDays === 1 ? '' : 's'}${topOverdueReason ? ` due to ${topOverdueReason}.` : '. Click row to add delay reason.'}`
                : 'All departments are currently on track with zero overdue milestones.'}
            </p>
          </div>
        </div>
      </div>
      )}

      {/* Department Details Slide-Over Panel */}
      {resolvedDetailSchedule && (
        <TimelineDepartmentDetailPanel
          schedule={resolvedDetailSchedule}
          deptLabel={DEPT_LABELS[(resolvedDetailSchedule.department || '').toLowerCase()] || resolvedDetailSchedule.department}
          jobNo={effectiveJobNo}
          assignedUser={effectiveAssignedUser}
          handoverHistory={effectiveHandovers}
          tasks={effectiveTasks}
          onClose={() => setDetailSchedule(null)}
          onDelaySubmitted={() => {
            setDetailSchedule(null);
            onDelaySubmitted?.();
          }}
        />
      )}
    </div>
  );
}
