import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import { cleanJobNo } from '../config/marketingFormConfig';
import ActiveJobTimelineDrawer from '../components/timeline/ActiveJobTimelineDrawer';
import { Search, RefreshCw, X, Clock, ChevronLeft, ChevronRight, ArrowLeft } from 'lucide-react';

const DEPT_OPTIONS = [
  { key: 'all', label: 'All Departments' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'design', label: 'Design – Electrical' },
  { key: 'mechanical', label: 'Design – Mechanical' },
  { key: 'purchase', label: 'Procurement' },
  { key: 'production', label: 'Production' },
  { key: 'qc', label: 'Quality Control' },
  { key: 'dispatch', label: 'Dispatch' }
];

const DEPT_LABEL_MAP = DEPT_OPTIONS.reduce((acc, d) => {
  acc[d.key] = d.label;
  return acc;
}, {});

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('qc') || s.includes('quality')) return 'qc';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod')) return 'production';
  if (s.includes('market')) return 'marketing';
  return s;
}

function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getStatusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('run') || s.includes('progress')) return 'bg-[#3ea9c4]/15 text-[#0e6b82] border-[#3ea9c4]/40';
  if (s.includes('complet') || s.includes('dispatch') || s.includes('releas')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s.includes('hold') || s.includes('paus') || s.includes('pending') || s.includes('wait')) return 'bg-amber-50 text-amber-800 border-amber-200';
  if (s.includes('overdue') || s.includes('delay')) return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function matchesTimePeriod(ts, period) {
  if (period === 'all' || !ts) return true;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return true;
  const now = new Date();
  if (period === 'shift') {
    return now.getTime() - d.getTime() <= 12 * 3600 * 1000;
  }
  if (period === 'today') {
    return d.toDateString() === now.toDateString();
  }
  if (period === '7d') {
    return now.getTime() - d.getTime() <= 7 * 86400 * 1000;
  }
  if (period === '30d') {
    return now.getTime() - d.getTime() <= 30 * 86400 * 1000;
  }
  return true;
}

const ITEMS_PER_PAGE = 15;

export default function KevalDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);

  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [connectionState, setConnectionState] = useState('reconnecting'); // connected | reconnecting | offline
  const [lastUpdated, setLastUpdated] = useState(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [timePeriod, setTimePeriod] = useState('30d');
  const [currentPage, setCurrentPage] = useState(1);

  const serverOffsetRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Drawer state
  const [selectedJob, setSelectedJob] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [timelineDetail, setTimelineDetail] = useState(null);
  const [historyEvents, setHistoryEvents] = useState([]);

  const fetchMonitoringData = useCallback(async () => {
    try {
      setRefreshing(true);
      const [runningRes, jobsRes] = await Promise.all([
        api.get('/job-monitoring/running'),
        api.get('/jobs')
      ]);

      const runData = runningRes.data || {};
      if (runData.serverTime) {
        serverOffsetRef.current = new Date(runData.serverTime).getTime() - Date.now();
      }

      const rawJobsList = jobsRes.data?.jobs || (Array.isArray(jobsRes.data) ? jobsRes.data : []);
      const jobsById = new Map();
      rawJobsList.forEach((j) => {
        const key = j.externalId || j.id;
        if (key !== undefined) jobsById.set(key, j);
      });

      const merged = (runData.jobs || []).map((rj) => {
        const meta = jobsById.get(rj.id) || {};
        const deptKey = normalizeDeptKey(meta.currentDepartment || meta.targetDepartment || 'marketing');
        const deptLabel = DEPT_LABEL_MAP[deptKey] || meta.currentDepartment || 'Marketing';
        const statusLower = String(rj.status || meta.currentWorkflowStatus || 'Draft').toLowerCase();
        const isRunning = ['running', 'in progress', 'in_progress'].includes(statusLower);
        const isCompleted = ['completed', 'dispatched', 'released'].includes(statusLower) || Number(rj.progressPercentage || 0) >= 100;
        const isOnHold = statusLower.includes('paus') || statusLower.includes('hold');
        const endRef = meta.actualEndAt || rj.actualEndAt || meta.updatedAt;
        const isCompletedToday = isCompleted && (!endRef || new Date(endRef).toDateString() === new Date().toDateString());
        const isPendingHandover = String(meta.currentWorkflowStatus || rj.status || '').toLowerCase().includes('pending');

        const dueRaw = rj.plannedEndAt || meta.plannedEndAt || meta.deliveryDate;
        const isOverdue = !isCompleted && Boolean(dueRaw) && !isNaN(new Date(dueRaw).getTime()) && new Date(dueRaw).getTime() < Date.now();

        // Build multi-department active worker assignments without assuming only 1 worker
        const engineersMap = meta.engineers && typeof meta.engineers === 'object' ? meta.engineers : {};
        const deptStatusMap = meta.departmentStatus && typeof meta.departmentStatus === 'object' ? meta.departmentStatus : {};
        const activeAssignments = [];

        Object.entries(engineersMap).forEach(([dKey, list]) => {
          const normK = normalizeDeptKey(dKey);
          const names = Array.isArray(list) ? list.filter(Boolean) : [];
          if (names.length === 0) return;
          if (String(deptStatusMap[normK] || '').toLowerCase() === 'completed' && normK !== deptKey) return;
          const isDeptRunning = normK === deptKey && isRunning;
          const statusLabel = isDeptRunning
            ? 'Working Now'
            : (isPendingHandover && normK === deptKey ? 'Waiting for Handover' : 'Assigned – Not Started');
          activeAssignments.push({
            deptKey: normK,
            deptLabel: DEPT_LABEL_MAP[normK] || dKey,
            worker: names.join(', '),
            position: normK === deptKey ? (rj.currentWorkerPosition || 'Engineer') : 'Department Assignee',
            statusLabel
          });
        });

        const fallbackWorkerRaw = String(rj.currentWorkerName || rj.assignedEngineer || meta.responsibleEnggName || '').trim();
        const fallbackWorker = !fallbackWorkerRaw || fallbackWorkerRaw.toLowerCase() === 'unassigned' ? '' : fallbackWorkerRaw;
        if (activeAssignments.length === 0 && fallbackWorker) {
          activeAssignments.push({
            deptKey,
            deptLabel,
            worker: fallbackWorker,
            position: rj.currentWorkerPosition || 'Engineer',
            statusLabel: isRunning ? 'Working Now' : (isPendingHandover ? 'Waiting for Handover' : 'Assigned – Not Started')
          });
        }

        const executionStateLabel = isRunning
          ? 'Working Now'
          : isPendingHandover
            ? 'Waiting for Handover'
            : activeAssignments.length > 0
              ? 'Assigned – Not Started'
              : 'Unassigned';

        const prevWorker = rj.previousWorkerName && rj.previousWorkerName !== '—'
          ? rj.previousWorkerName
          : (meta.handoverHistory?.[0]?.senderName || '—');

        const latestH = meta.latestHandover || meta.handoverHistory?.[0] || null;
        const handoverLabel = latestH
          ? `${latestH.senderName || 'Sender'} → ${latestH.receiverName || 'Receiver'}`
          : '—';
        const handoverStatus = latestH?.status || meta.handoverStatus || '—';

        return {
          ...rj,
          currentDepartmentKey: deptKey,
          currentDepartmentLabel: deptLabel,
          assignedWorker: fallbackWorker || 'Not Assigned',
          activeAssignments,
          executionStateLabel,
          previousWorker: prevWorker,
          handoverLabel,
          handoverStatus,
          isPendingHandover,
          isRunning,
          isCompleted,
          isOnHold,
          isCompletedToday,
          isOverdue,
          baseElapsedSeconds: Number(rj.elapsedWorkingSeconds ?? rj.elapsedSeconds ?? 0),
          fetchedAtMs: Date.now() + serverOffsetRef.current,
          engineers: engineersMap,
          departmentStatus: deptStatusMap,
          visibleToDepartments: meta.visibleToDepartments || [],
          handoverHistory: Array.isArray(meta.handoverHistory) ? meta.handoverHistory : [],
          activityTimestamp: rj.actualStartAt || rj.lastHandoverAt || meta.updatedAt || meta.createdAt || null
        };
      });

      setJobs(merged);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to load Active Jobs Monitor:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    fetchMonitoringData();

    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onopen = () => setConnectionState('connected');
        eventSource.onmessage = () => fetchMonitoringData();
        eventSource.onerror = () => setConnectionState('reconnecting');
      } catch {
        setConnectionState('offline');
      }
    } else {
      setConnectionState('offline');
    }

    const pollTimer = setInterval(fetchMonitoringData, 5000);
    return () => {
      if (eventSource) eventSource.close();
      clearInterval(pollTimer);
    };
  }, [isAdmin, fetchMonitoringData]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now() + serverOffsetRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const openJobDrawer = async (job) => {
    setSelectedJob(job);
    setDrawerLoading(true);
    setTimelineDetail(null);
    setHistoryEvents([]);
    try {
      const [tlRes, histRes, detailRes] = await Promise.allSettled([
        api.get(`/job-monitoring/timeline/${job.id}`),
        api.get(`/job-monitoring/timeline/${job.id}/history`),
        api.get(`/jobs/${job.id}`)
      ]);
      if (tlRes.status === 'fulfilled') setTimelineDetail(tlRes.value.data || null);
      if (histRes.status === 'fulfilled') {
        const events = histRes.value.data?.events || histRes.value.data?.history || (Array.isArray(histRes.value.data) ? histRes.value.data : []);
        setHistoryEvents(events);
      }
      if (detailRes.status === 'fulfilled' && detailRes.value.data) {
        const d = detailRes.value.data;
        setSelectedJob((prev) => prev && prev.id === job.id ? {
          ...prev,
          handoverHistory: Array.isArray(d.handoverHistory) ? d.handoverHistory : prev.handoverHistory,
          engineers: d.engineers || prev.engineers,
          departmentStatus: d.departmentStatus || prev.departmentStatus
        } : prev);
      }
    } finally {
      setDrawerLoading(false);
    }
  };

  // 5 Dynamic Operational Summary Cards (using unified overdue rule)
  const summary = useMemo(() => {
    return {
      activeNow: jobs.filter((j) => j.isRunning).length,
      waitingToStart: jobs.filter((j) => !j.isRunning && !j.isCompleted && !j.isOnHold).length,
      completedToday: jobs.filter((j) => j.isCompletedToday).length,
      onHold: jobs.filter((j) => j.isOnHold).length,
      overdue: jobs.filter((j) => j.isOverdue).length
    };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return jobs.filter((j) => {
      if (deptFilter !== 'all' && j.currentDepartmentKey !== deptFilter) return false;
      if (statusFilter !== 'all') {
        const st = String(j.status || '').toLowerCase();
        if (statusFilter === 'in_progress' && !j.isRunning) return false;
        if (statusFilter === 'on_hold' && !st.includes('paus') && !st.includes('hold')) return false;
        if (statusFilter === 'completed' && !j.isCompleted) return false;
        if (statusFilter === 'overdue' && !j.isOverdue) return false;
        if (statusFilter === 'draft' && !st.includes('draft')) return false;
        if (statusFilter === 'scheduled' && !st.includes('sched')) return false;
      }
      if (!matchesTimePeriod(j.activityTimestamp, timePeriod)) return false;
      if (q) {
        const matches = [
          j.jobNo,
          cleanJobNo(j.jobNo),
          j.panelName,
          j.clientName,
          j.currentDepartmentLabel,
          j.currentDepartmentKey,
          j.assignedWorker,
          j.previousWorker,
          ...j.activeAssignments.map((a) => `${a.worker} ${a.deptLabel}`)
        ].some((val) => String(val || '').toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [jobs, deptFilter, statusFilter, timePeriod, searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
  }, [deptFilter, statusFilter, timePeriod, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / ITEMS_PER_PAGE));
  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredJobs.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredJobs, currentPage]);

  const getLiveElapsed = (job) => {
    if (!job) return 0;
    if (!job.isRunning) return job.baseElapsedSeconds;
    const delta = Math.max(0, Math.floor((nowMs - job.fetchedAtMs) / 1000));
    return job.baseElapsedSeconds + delta;
  };

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto p-6 bg-white rounded-xl border border-slate-200 text-center text-xs text-slate-600">
        Access restricted to administrators.
      </div>
    );
  }

  return (
    <div className="w-full space-y-3.5 pb-12 overflow-x-hidden">
      {/* 1. Clean Header */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/admin/dashboard'))}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 hover:text-[#C8102E] inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 tracking-tight truncate">
              Live monitor and analytics
            </h1>
            <p className="text-xs text-slate-500">
              {new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
              {lastUpdated ? ` · updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {connectionState === 'connected' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50 text-[11px] font-semibold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-rose-200 bg-rose-50 text-[11px] font-semibold text-rose-700">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span>Disconnected</span>
            </span>
          )}
          <button
            type="button"
            onClick={fetchMonitoringData}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-[#C8102E]' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Five Summary Cards (2x2+1 mobile, 5 in a row desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-[#E5E7EB] px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Active now</div>
          <div className="text-xl font-bold text-[#C8102E] mt-0.5">{summary.activeNow}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Waiting to start</div>
          <div className="text-xl font-bold text-slate-800 mt-0.5">{summary.waitingToStart}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Completed today</div>
          <div className="text-xl font-bold text-emerald-600 mt-0.5">{summary.completedToday}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E5E7EB] px-4 py-3">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">On hold</div>
          <div className="text-xl font-bold text-amber-600 mt-0.5">{summary.onHold}</div>
        </div>
        <div className="bg-rose-50/70 rounded-xl border border-rose-200 px-4 py-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider">Overdue</div>
          <div className="text-xl font-bold text-rose-700 mt-0.5">{summary.overdue}</div>
        </div>
      </div>

      {/* 3. Simple Filters */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Job, Department, Worker, Panel, or Customer..."
            className="w-full pl-8 pr-7 h-8.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-[#C8102E] focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 lg:flex lg:items-center shrink-0">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Department"
            className="h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none cursor-pointer"
          >
            {DEPT_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>{opt.label}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Job Status"
            className="h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="in_progress">In Progress</option>
            <option value="on_hold">On Hold</option>
            <option value="overdue">Overdue</option>
            <option value="completed">Completed</option>
          </select>

          <select
            value={timePeriod}
            onChange={(e) => setTimePeriod(e.target.value)}
            aria-label="Time Period"
            className="h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none cursor-pointer"
          >
            <option value="shift">Current Shift</option>
            <option value="today">Today</option>
            <option value="7d">7 Days</option>
            <option value="30d">30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* 4. Compact Active Jobs Table (8 Columns) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                <th className="py-2 px-3">Job</th>
                <th className="py-2 px-3">Current Department</th>
                <th className="py-2 px-3">Currently Responsible</th>
                <th className="py-2 px-3">Previous Worker</th>
                <th className="py-2 px-3">Handover</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Live Time</th>
                <th className="py-2 px-3">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    Loading active jobs...
                  </td>
                </tr>
              ) : paginatedJobs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No jobs match the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedJobs.map((job) => {
                  const pct = Math.min(100, Math.max(0, Math.round(Number(job.progressPercentage || 0))));
                  const liveSecs = getLiveElapsed(job);

                  return (
                    <tr
                      key={job.id}
                      onClick={() => openJobDrawer(job)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-2 px-3 max-w-[220px]">
                        <div className="font-bold text-[#C8102E] truncate">
                          {cleanJobNo(job.jobNo) || `#${job.id}`}
                        </div>
                        <div className="font-semibold text-slate-800 truncate">{job.panelName || 'Untitled Panel'}</div>
                        <div className="text-[11px] text-slate-500 truncate">{job.clientName || '—'}</div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/80">
                          {job.currentDepartmentLabel}
                        </span>
                      </td>
                      <td className="py-2 px-3 max-w-[220px]">
                        {job.activeAssignments.length > 0 ? (
                          <div className="space-y-0.5">
                            {job.activeAssignments.slice(0, 2).map((a, i) => (
                              <div key={i} className="truncate">
                                <span className="font-semibold text-slate-800">{a.worker}</span>
                                <span className="text-[10px] text-slate-500"> · {a.position}</span>
                              </div>
                            ))}
                            <div className="text-[10px] font-semibold text-[#0e6b82]">
                              {job.executionStateLabel}
                              {job.activeAssignments.length > 2 ? ` (+${job.activeAssignments.length - 2} more)` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                        {job.previousWorker}
                      </td>
                      <td className="py-2 px-3 max-w-[190px]">
                        <div className="font-medium text-slate-800 truncate">{job.handoverLabel}</div>
                        <div className="text-[10px] text-slate-500 truncate">{job.handoverStatus}</div>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeClass(job.isOverdue ? 'Overdue' : job.status)}`}>
                          {job.isOverdue ? 'Overdue' : (job.status || 'Draft')}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} className={job.isRunning ? 'text-[#3ea9c4]' : 'text-slate-400'} />
                          {formatDuration(liveSecs)}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap min-w-[100px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-[#3ea9c4]" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="text-[11px] font-semibold text-slate-700 w-8 text-right">{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-2 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Page <strong className="text-slate-800">{currentPage}</strong> of {totalPages} ({filteredJobs.length} jobs)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Per-Job Department Timeline Monitor & Work History Drawer */}
      <ActiveJobTimelineDrawer
        job={selectedJob}
        loading={drawerLoading}
        timelineDetail={timelineDetail}
        historyEvents={historyEvents}
        nowMs={nowMs}
        lastUpdated={lastUpdated}
        connectionState={connectionState}
        onClose={() => setSelectedJob(null)}
      />
    </div>
  );
}
