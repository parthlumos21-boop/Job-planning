import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  RefreshCw, PlusCircle, Search, X, ArrowUpDown, Eye, ArrowRight,
  FileSpreadsheet, FileText, ChevronLeft, ChevronRight, CalendarRange, ChevronDown, Download,
  Table as TableIcon, PieChart as PieChartIcon, GanttChartSquare, Trash2
} from 'lucide-react';
import DepartmentActivityModal, {
  formatActivityTimestamp,
  formatRelativeTime,
  matchesDepartmentActivity,
  formatActivitySummary
} from './components/DepartmentActivityModal';
import { MiniDonut } from './components/DeptStatusDonutRow';
import DeptProjectCardsGrid from './components/DeptProjectCardsGrid';
import JobGanttTimeline from '../components/timeline/JobGanttTimeline';
import ProjectJobTree from './components/job-planning/ProjectJobTree';
import AddJobsToProjectModal from './components/job-planning/AddJobsToProjectModal';
import SearchJobsSection from '../components/SearchJobsSection';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  cleanJobNo,
} from '../config/marketingFormConfig';
import { useAuth } from '../context/AuthContext';
import { isAdminUser, isKevalUser } from '../config/authUtils';
import { formatDateDMY } from '../utils/dateFormat';

export const DEPARTMENT_DASHBOARD_META = {
  marketing: {
    key: 'marketing',
    name: 'Marketing',
    title: 'Marketing Dashboard',
    tableTitle: 'Marketing Jobs',
    activityTitle: 'Marketing Activity Log',
    reportsTitle: 'Marketing Reports & Export',
    kpiLabels: ['Total Marketing Jobs', 'Not Started', 'In Progress', 'Completed']
  },
  design: {
    key: 'design',
    name: 'Electrical Design',
    title: 'Electrical Design Dashboard',
    tableTitle: 'Electrical Design Jobs',
    activityTitle: 'Electrical Design Activity Log',
    reportsTitle: 'Electrical Design Reports & Export',
    kpiLabels: ['Total Electrical Design Jobs', 'Not Started', 'In Progress', 'Completed']
  },
  mechanical: {
    key: 'mechanical',
    name: 'Mechanical Design',
    title: 'Mechanical Design Dashboard',
    tableTitle: 'Mechanical Design Jobs',
    activityTitle: 'Mechanical Design Activity Log',
    reportsTitle: 'Mechanical Design Reports & Export',
    kpiLabels: ['Total Mechanical Design Jobs', 'Not Started', 'In Progress', 'Completed']
  },
  purchase: {
    key: 'purchase',
    name: 'Procurement',
    title: 'Procurement Dashboard',
    tableTitle: 'Procurement Jobs',
    activityTitle: 'Procurement Activity Log',
    reportsTitle: 'Procurement Reports & Export',
    kpiLabels: ['Total Procurement Jobs', 'Not Started', 'In Progress', 'Completed']
  },
  production: {
    key: 'production',
    name: 'Production & QC & Dispatch',
    title: 'Production & QC & Dispatch Dashboard',
    tableTitle: 'Production & QC & Dispatch Jobs',
    activityTitle: 'Production & QC & Dispatch Activity Log',
    reportsTitle: 'Production & QC & Dispatch Reports & Export',
    kpiLabels: ['Total Production & QC & Dispatch Jobs', 'Not Started', 'In Progress', 'Completed']
  },
  dispatch: {
    key: 'dispatch',
    name: 'Dispatch',
    title: 'Dispatch Dashboard',
    tableTitle: 'Dispatch Jobs',
    activityTitle: 'Dispatch Activity Log',
    reportsTitle: 'Dispatch Reports & Export',
    kpiLabels: ['Total Dispatch Jobs', 'Not Started', 'In Progress', 'Completed']
  }
};

export function resolveDepartmentKey(rawSlug) {
  const s = String(rawSlug || '').trim().toLowerCase();
  if (!s || s === 'all') return null;
  if (s === 'electrical') return 'design';
  if (s === 'procurement') return 'purchase';
  return DEPARTMENT_DASHBOARD_META[s] ? s : null;
}

function getDepartmentEngineerName(job, deptKey) {
  const key = String(deptKey || '').trim().toLowerCase();
  const rawEngList = job?.engineers?.[key];
  const deptEng = Array.isArray(rawEngList)
    ? rawEngList.map((v) => String(v || '').trim()).filter(Boolean).join(', ')
    : String(rawEngList || '').trim();

  if (key === 'marketing') {
    return job?.createdBy || job?.creator || deptEng || job?.responsibleEnggName || 'Unassigned';
  }

  if (deptEng) return deptEng;

  const marketingRespLower = String(job?.responsibleEnggName || job?.responsible_engg_name || '').trim().toLowerCase();
  const isNotMarketingLeak = (name) => {
    const clean = String(name || '').trim();
    return Boolean(clean) && (!marketingRespLower || clean.toLowerCase() !== marketingRespLower);
  };

  const history = Array.isArray(job?.handoverHistory) ? job.handoverHistory : [];
  const incomingHo = history.find((h) => String(h?.toDepartment || '').trim().toLowerCase() === key);
  if (incomingHo) {
    const inName = [
      incomingHo.assignedToUserName,
      incomingHo.targetAssignedUserName,
      incomingHo.receiverName,
      incomingHo.acceptedBy,
    ]
      .map((v) => String(v || '').trim())
      .find(isNotMarketingLeak);
    if (inName) return inName;
  }

  const outgoingHo = history.find((h) => String(h?.senderDepartment || '').trim().toLowerCase() === key);
  if (outgoingHo) {
    const outName = String(outgoingHo.senderName || outgoingHo.handedOverBy || '').trim();
    if (isNotMarketingLeak(outName)) return outName;
  }

  if (key === 'design') {
    const df = job?.fields?.design || job?.allDepartmentsData?.design || {};
    const designFieldName = [
      df['Drawing Submission Engineer Name'],
      df['BOM Prepare Engnieer Name'],
      df['Rev R0 GA Name of Peson'],
      df['Rev R0 GA Name of Person'],
    ]
      .map((v) => String(v || '').trim())
      .find(isNotMarketingLeak);
    if (designFieldName) return designFieldName;
  }

  if (key === 'mechanical') {
    const df = job?.fields?.design || job?.allDepartmentsData?.design || {};
    const gaName = String(df?.designDeliverableHandovers?.ga?.handedOverToName || '').trim();
    if (isNotMarketingLeak(gaName)) return gaName;

    const mf = job?.fields?.mechanical || job?.allDepartmentsData?.mechanical || {};
    const mechFieldName = [
      mf['Drawign Prepare'],
      mf['Door and Service Plate Prepare Engineer Name'],
      mf['DFT Prepare Engineer'],
      mf['Programmer Engineer Name'],
      mf['Name of Fabrication Engineer'],
    ]
      .map((v) => String(v || '').trim())
      .find(isNotMarketingLeak);
    if (mechFieldName) return mechFieldName;
  }

  const latestHo = job?.handoverSummary?.latestHandover;
  const hoTo = String(latestHo?.toDepartment || '').trim().toLowerCase();
  if (hoTo === key) {
    const hoName = String(latestHo?.responsibleEngineer || latestHo?.handedOverTo || '').trim();
    if (isNotMarketingLeak(hoName)) return hoName;
  }

  const curDept = String(job?.currentDepartment || '').trim().toLowerCase();
  const targetDept = String(job?.targetDepartment || '').trim().toLowerCase();
  if (curDept === key || targetDept === key) {
    const targetName = String(
      job?.targetAssignedUserName || job?.assignedToName || ''
    ).trim();
    if (isNotMarketingLeak(targetName)) return targetName;
  }

  return 'Unassigned';
}

const ITEMS_PER_PAGE = 4;

const DATE_PRESETS = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'last7', label: 'Last 7 Days' },
  { value: 'last30', label: 'Last 30 Days' },
  { value: 'thisMonth', label: 'This Month' },
  { value: 'custom', label: 'Custom Range' },
];

function formatDate(val) {
  return formatDateDMY(val, '—');
}

function toIsoDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getPresetDates(preset) {
  const now = new Date();
  const today = toIsoDate(now);
  if (preset === 'today') return { start: today, end: today };
  if (preset === 'last7') {
    const s = new Date(now);
    s.setDate(s.getDate() - 6);
    return { start: toIsoDate(s), end: today };
  }
  if (preset === 'last30') {
    const s = new Date(now);
    s.setDate(s.getDate() - 29);
    return { start: toIsoDate(s), end: today };
  }
  if (preset === 'thisMonth') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: toIsoDate(s), end: today };
  }
  return { start: '', end: '' };
}

function toDayUtcMs(val) {
  if (!val) return null;
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function getJobStartDate(job, deptKey) {
  const deptSchedule = job?.schedulesByDept?.[deptKey] || job?.departmentSchedule || null;
  return (
    deptSchedule?.planned_start_date ||
    job?.plannedStartAt ||
    job?.startDate ||
    job?.poDate ||
    job?.createdAt ||
    null
  );
}

function getJobTargetDate(job, deptKey) {
  const deptSchedule = job?.schedulesByDept?.[deptKey] || job?.departmentSchedule || null;
  return (
    deptSchedule?.approved_target_date ||
    deptSchedule?.calculated_target_date ||
    deptSchedule?.original_target_date ||
    job?.targetDate ||
    job?.plannedEndDate ||
    job?.expectedEndDate ||
    job?.expectedEndAt ||
    job?.endDate ||
    job?.stageDueDate ||
    job?.deliveryDate ||
    job?.originalTargetDate ||
    null
  );
}

export function getJobStatusInfo(job, deptKey) {
  const deptStatus = String(job?.departmentStatus?.[deptKey] || '').toLowerCase();
  const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();
  const stage = String(job?.currentStage || '').toUpperCase();

  const targetMs = toDayUtcMs(getJobTargetDate(job, deptKey));
  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

  const isCompleted = deptStatus === 'completed' || lifecycle === 'completed' || Boolean(job?.actualEndAt);
  if (isCompleted) {
    return {
      bucket: 'completed',
      statusKey: 'completed',
      label: 'Completed',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }

  const hStatus = String(job?.handoverStatus || '').toLowerCase();
  if (hStatus.includes('returned') || Boolean(job?.handoverReturnReason)) {
    return {
      bucket: 'inProgress',
      statusKey: 'in_progress',
      label: 'Rework Required',
      badge: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (lifecycle === 'paused' || String(job?.currentWorkflowStatus || '').toLowerCase().includes('hold')) {
    return {
      bucket: 'inProgress',
      statusKey: 'in_progress',
      label: 'On Hold',
      badge: 'bg-purple-50 text-purple-700 border-purple-200',
    };
  }

  if (targetMs !== null && todayMs > targetMs) {
    return {
      bucket: 'inProgress',
      statusKey: 'overdue',
      label: 'Overdue',
      badge: 'bg-red-50 text-[#C8102E] border-red-200',
    };
  }

  if (
    deptStatus === 'in_progress' ||
    stage === 'PLANNING_ACTIVE' ||
    stage === 'PLANNING_ASSIGNED' ||
    stage === 'RELEASED' ||
    stage === 'NEEDS_CLARIFICATION'
  ) {
    return {
      bucket: 'inProgress',
      statusKey: 'in_progress',
      label: 'In Progress',
      badge: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }

  return {
    bucket: 'incoming',
    statusKey: 'pending',
    label: 'Not Started',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
  };
}

export function getJobProgressPct(job, deptKey) {
  const explicit = Number(job?.progress ?? job?.completionPercentage ?? job?.departmentProgress?.[deptKey]);
  if (Number.isFinite(explicit) && explicit >= 0 && explicit <= 100 && (job?.progress !== undefined || job?.completionPercentage !== undefined || job?.departmentProgress?.[deptKey] !== undefined)) {
    return Math.round(explicit);
  }

  const info = getJobStatusInfo(job, deptKey);
  if (info.bucket === 'completed') return 100;

  const deptStatusObj = job?.departmentStatus;
  if (deptStatusObj && typeof deptStatusObj === 'object') {
    const vals = Object.values(deptStatusObj).map((v) => String(v || '').toLowerCase());
    if (vals.length > 0) {
      const doneCount = vals.filter((v) => v === 'completed' || v === 'done' || v === 'dispatched').length;
      const activeCount = vals.filter((v) => v === 'in_progress').length;
      if (doneCount > 0 || activeCount > 0) {
        return Math.min(95, Math.round(((doneCount + activeCount * 0.5) / vals.length) * 100));
      }
    }
  }

  if (info.bucket === 'inProgress') return 50;
  return 0;
}

function isJobHandedOver(job, deptKey) {
  const summary = job?.handoverSummary;
  if (!summary) return false;
  if (summary.completedByDepartment?.[deptKey]) return true;
  if (summary.hasHandover && !deptKey) return true;
  if (summary.hasHandover && summary.latestHandover?.fromDepartment?.toLowerCase?.() === deptKey) return true;
  const hStatus = String(job?.handoverStatus || '').toLowerCase();
  return hStatus === 'accepted' || hStatus === 'completed' || hStatus === 'handed_over';
}

function isJobDelayed(job, deptKey) {
  const targetMs = toDayUtcMs(getJobTargetDate(job, deptKey));
  if (targetMs === null) return null; // unknown schedule
  const info = getJobStatusInfo(job, deptKey);
  if (info.bucket === 'completed') {
    const actualMs = toDayUtcMs(job?.actualEndAt || job?.actualCompletionDate || job?.completedAt);
    if (actualMs === null) return false;
    return actualMs > targetMs;
  }
  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return todayMs > targetMs;
}

function getDeadlineStatusStyle(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('overdue') || s.includes('late')) {
    return { label: status || 'Overdue', badge: 'bg-red-50 text-[#C8102E] border-red-200' };
  }
  if (s.includes('today')) {
    return { label: status || 'Due Today', badge: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  if (s.includes('completed')) {
    return { label: status || 'Completed', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  return { label: 'On Track', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

function resolveJobPanelName(job, fallbackJobNo = '') {
  if (!job) return '—';
  const direct = [
    job.panelName,
    job.panel_name,
    job.fields?.marketing?.['Name of Panel'],
    job.fields?.marketing?.['Panel Name'],
    job.allDepartmentsData?.marketing?.['Name of Panel'],
    job.allDepartmentsData?.marketing?.['Panel Name'],
  ]
    .map((v) => String(v || '').trim())
    .find(Boolean);
  if (direct) return direct;

  const sched =
    job.fields?.marketing?.excelPanelSchedule ||
    job.allDepartmentsData?.marketing?.excelPanelSchedule ||
    job.excelPanelSchedule ||
    job.excelPanelRows ||
    job.fields?.marketing?.excelPanelRows ||
    job.allDepartmentsData?.marketing?.excelPanelRows ||
    [];
  if (Array.isArray(sched) && sched.length > 0) {
    const cleanNo = cleanJobNo(fallbackJobNo || job.jobNo || job.job_no).toLowerCase();
    const row =
      (cleanNo && sched.find((r) => cleanJobNo(r?.jobNo || r?.job_no || '').toLowerCase() === cleanNo)) ||
      sched[0];
    const rowName = String(
      row?.panelName || row?.panel_name || row?.['Name of Panel'] || row?.['Panel Name'] || ''
    ).trim();
    if (rowName) return rowName;
  }
  return '—';
}

function getActivityEmployeeName(act) {
  const nv = act?.newValue && typeof act.newValue === 'object' ? act.newValue : {};
  return String(nv.senderName || act?.performedBy || act?.performed_by || act?.updated_by || 'System').trim();
}

export default function DepartmentDashboard({ departmentKey }) {
  const { user } = useAuth();
  const isKeval = isKevalUser(user);
  const showAdminInsights = isAdminUser(user) || isKeval;
  const navigate = useNavigate();
  const meta = DEPARTMENT_DASHBOARD_META[departmentKey] || DEPARTMENT_DASHBOARD_META.marketing;

  const [jobs, setJobs] = useState([]);
  const [activities, setActivities] = useState([]);
  const [overdueItems, setOverdueItems] = useState([]);
  const [ganttJobs, setGanttJobs] = useState([]);
  const [overdueLoading, setOverdueLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [showReportsMenu, setShowReportsMenu] = useState(false);
  const [deleteTargetJob, setDeleteTargetJob] = useState(null);
  const [deletingJobId, setDeletingJobId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [addJobsProject, setAddJobsProject] = useState('');
  const reportsRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'in_progress_bucket' | 'in_progress' | 'overdue' | 'completed'
  const [projectFilter, setProjectFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [reportType, setReportType] = useState('all');
  const [sortField, setSortField] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [jobsViewMode, setJobsViewMode] = useState('table'); // 'table' | 'chart' | 'timeline'

  // Close Reports popover on outside click
  useEffect(() => {
    if (!showReportsMenu) return;
    const onDocClick = (e) => {
      if (reportsRef.current && !reportsRef.current.contains(e.target)) {
        setShowReportsMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showReportsMenu]);

  const handleDatePresetChange = (preset) => {
    setDatePreset(preset);
    if (preset !== 'custom') {
      const { start, end } = getPresetDates(preset);
      setStartDateFilter(start);
      setEndDateFilter(end);
    }
    setCurrentPage(1);
  };

  const fetchDepartmentData = useCallback(async ({ signal, silent = false } = {}) => {
    if (!silent) setFetchError('');
    setRefreshing(true);

    const jobsPromise = api
      .get(`/jobs?department=${meta.key}`, { signal })
      .then((res) => {
        if (signal?.aborted) return;
        const raw = res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
        setJobs(raw);
        setFetchError('');
      })
      .catch((err) => {
        if (!signal?.aborted && err?.code !== 'ERR_CANCELED') {
          setFetchError(err.response?.data?.detail || err.message || `Failed to load ${meta.name} jobs.`);
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });

    const actPromise = api
      .get('/jobs/activities/all?limit=150', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        const rawActs = res.data?.activities || [];
        setActivities(rawActs.filter((a) => matchesDepartmentActivity(a, meta.key)));
      })
      .catch(() => {})
      .finally(() => {
        if (!signal?.aborted) setActivitiesLoading(false);
      });

    const overduePromise = api
      .get('/analytics/overdue-summary', { params: { department: meta.key }, signal })
      .then((res) => {
        if (signal?.aborted) return;
        setOverdueItems(Array.isArray(res.data?.items) ? res.data.items : []);
        setGanttJobs(Array.isArray(res.data?.ganttJobs) ? res.data.ganttJobs : []);
      })
      .catch(() => {
        if (!signal?.aborted) {
          setOverdueItems([]);
          setGanttJobs([]);
        }
      })
      .finally(() => {
        if (!signal?.aborted) setOverdueLoading(false);
      });

    await Promise.allSettled([jobsPromise, actPromise, overduePromise]);
    if (!signal?.aborted) {
      setRefreshing(false);
    }
  }, [meta.key, meta.name]);

  useEffect(() => {
    const controller = new AbortController();
    let sseTimer = null;

    setLoading(true);
    setActivitiesLoading(true);
    setOverdueLoading(true);
    setCurrentPage(1);
    setSearchQuery('');
    setStatusFilter('all');
    fetchDepartmentData({ signal: controller.signal });

    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onmessage = () => {
          clearTimeout(sseTimer);
          sseTimer = setTimeout(() => {
            fetchDepartmentData({ signal: controller.signal, silent: true });
          }, 400);
        };
      } catch {
        // fallback to manual refresh
      }
    }
    return () => {
      controller.abort();
      clearTimeout(sseTimer);
      if (eventSource) eventSource.close();
    };
  }, [fetchDepartmentData]);

  // Deduplicated job list by ID
  const uniqueJobs = useMemo(() => {
    const seen = new Set();
    return jobs.filter((j) => {
      const id = j.id ?? j._id;
      if (id === undefined || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [jobs]);

  // Dynamic Filter Options
  const filterOptions = useMemo(() => {
    const projects = new Set();
    const customers = new Set();
    uniqueJobs.forEach((j) => {
      const p = String(j.projectName || '').trim();
      const c = String(j.clientName || '').trim();
      if (p) projects.add(p);
      if (c) customers.add(c);
    });
    return {
      projects: [...projects].sort((a, b) => a.localeCompare(b)),
      customers: [...customers].sort((a, b) => a.localeCompare(b)),
    };
  }, [uniqueJobs]);

  const baseFilteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isStrictDept = ['design', 'mechanical', 'purchase', 'production'].includes(meta.key);
    return uniqueJobs.filter((j) => {
      if (isStrictDept) {
        const hStatus = String(j?.handoverStatus || '').trim().toLowerCase();
        const curDept = String(j?.currentDepartment || j?.targetDepartment || '').trim().toLowerCase();
        const deptStatus = String(j?.departmentStatus?.[meta.key] || '').trim().toLowerCase();
        const isHandedOver =
          hStatus.includes('submitted') ||
          hStatus.includes('accepted') ||
          hStatus.includes('completed') ||
          hStatus.includes('handed') ||
          Boolean(j?.handoverSummary?.hasHandover) ||
          deptStatus === 'in_progress' ||
          deptStatus === 'completed';

        const targetsDept =
          curDept === meta.key ||
          (meta.key === 'design' && curDept.includes('elect')) ||
          (meta.key === 'mechanical' && curDept.includes('mech')) ||
          (meta.key === 'purchase' && (curDept.includes('purch') || curDept.includes('proc'))) ||
          (meta.key === 'production' && (curDept.includes('prod') || curDept.includes('qc') || curDept.includes('disp')));

        const delivMap =
          j?.fields?.design?.designDeliverableHandovers ||
          j?.allDepartmentsData?.design?.designDeliverableHandovers ||
          {};
        const hasDelivForDept =
          meta.key === 'mechanical'
            ? Boolean(delivMap?.ga?.handedOverAt)
            : meta.key === 'production'
              ? Boolean(delivMap?.sld?.handedOverAt)
              : meta.key === 'purchase'
                ? Boolean(delivMap?.boq?.handedOverAt)
                : Object.values(delivMap).some(
                    (d) => String(d?.targetDepartment || '').toLowerCase() === meta.key && Boolean(d?.handedOverAt)
                  );
        const hasDesignDelivSent =
          meta.key === 'design' && Object.values(delivMap).some((d) => Boolean(d?.handedOverAt));
        const historyList = Array.isArray(j?.handoverHistory) ? j.handoverHistory : [];
        const hasHistoryForDept = historyList.some((h) => {
          const toD = String(h?.toDepartment || '').trim().toLowerCase();
          const fromD = String(h?.senderDepartment || '').trim().toLowerCase();
          if (meta.key === 'design') {
            return toD === 'design' || toD.includes('elect') || fromD === 'design' || fromD.includes('elect');
          }
          if (meta.key === 'purchase') {
            const recName = String(h?.assignedToUserName || h?.targetAssignedUserName || h?.receiverName || '').toLowerCase();
            return (
              toD.includes('purch') ||
              toD.includes('proc') ||
              fromD.includes('purch') ||
              fromD.includes('proc') ||
              recName.includes('kavan')
            );
          }
          if (meta.key === 'mechanical') {
            return toD.includes('mech') || fromD.includes('mech');
          }
          return toD === meta.key || fromD === meta.key;
        });

        if (meta.key === 'purchase') {
          if (!(hasDelivForDept || hasHistoryForDept || (targetsDept && isHandedOver))) {
            return false;
          }
        } else if (meta.key === 'mechanical') {
          if (!(hasDelivForDept || hasHistoryForDept || (targetsDept && isHandedOver))) {
            return false;
          }
        } else if (!isHandedOver || (!targetsDept && !hasDelivForDept && !hasDesignDelivSent && !hasHistoryForDept)) {
          return false;
        }
      }
      if (projectFilter && String(j.projectName || '').trim() !== projectFilter) return false;
      if (customerFilter && String(j.clientName || '').trim() !== customerFilter) return false;
      if (startDateFilter || endDateFilter) {
        const rawDate = String(getJobStartDate(j, meta.key) || j.createdAt || '').slice(0, 10);
        if (startDateFilter && (!rawDate || rawDate < startDateFilter)) return false;
        if (endDateFilter && (!rawDate || rawDate > endDateFilter)) return false;
      }
      if (!q) return true;
      return [j.jobNo, cleanJobNo(j.jobNo), j.clientName, j.projectName, j.panelName, j.responsibleEnggName]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [uniqueJobs, searchQuery, projectFilter, customerFilter, startDateFilter, endDateFilter, meta.key]);

  // Bucketed metrics computed strictly from real filtered jobs
  const metrics = useMemo(() => {
    let notStarted = 0;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    let handedOver = 0;
    let onTime = 0;
    let delayed = 0;

    baseFilteredJobs.forEach((job) => {
      const info = getJobStatusInfo(job, meta.key);
      if (info.bucket === 'completed') completed += 1;
      else if (info.bucket === 'inProgress') inProgress += 1;
      else notStarted += 1;

      if (info.statusKey === 'overdue') overdue += 1;
      if (isJobHandedOver(job, meta.key)) handedOver += 1;

      const delayedFlag = isJobDelayed(job, meta.key);
      if (delayedFlag === true) delayed += 1;
      else if (delayedFlag === false) onTime += 1;
    });

    return {
      total: baseFilteredJobs.length,
      notStarted,
      inProgress,
      completed,
      overdue,
      handedOver,
      onTime,
      delayed,
    };
  }, [baseFilteredJobs, meta.key]);

  // Filter & Sort Jobs for table
  const filteredAndSortedJobs = useMemo(() => {
    const filtered = baseFilteredJobs.filter((j) => {
      if (statusFilter === 'all') return true;
      const info = getJobStatusInfo(j, meta.key);
      if (statusFilter === 'in_progress_bucket') return info.bucket === 'inProgress';
      return info.statusKey === statusFilter;
    });

    return [...filtered].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'createdAt') {
        return ((new Date(a.createdAt || 0).getTime()) - (new Date(b.createdAt || 0).getTime())) * dir;
      }
      if (sortField === 'jobStatus') {
        const order = { overdue: 0, in_progress: 1, pending: 2, completed: 3 };
        const sA = order[getJobStatusInfo(a, meta.key).statusKey] ?? 99;
        const sB = order[getJobStatusInfo(b, meta.key).statusKey] ?? 99;
        return (sA - sB) * dir;
      }
      const valA = String(a[sortField] || '').toLowerCase();
      const valB = String(b[sortField] || '').toLowerCase();
      return valA.localeCompare(valB) * dir;
    });
  }, [baseFilteredJobs, statusFilter, sortField, sortDir, meta.key]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedJobs.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedJobs = useMemo(() => {
    const start = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
    return filteredAndSortedJobs.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAndSortedJobs, safeCurrentPage]);

  // 4-donut metrics computed dynamically for filteredAndSortedJobs (Chart mode inside {Dept} Jobs)
  const filteredJobDonuts = useMemo(() => {
    const list = filteredAndSortedJobs;
    const total = list.length;
    let notStarted = 0;
    let inProgress = 0;
    let completed = 0;
    let handedOver = 0;
    let onTime = 0;
    let delayed = 0;

    list.forEach((job) => {
      const info = getJobStatusInfo(job, meta.key);
      if (info.bucket === 'completed') completed += 1;
      else if (info.bucket === 'inProgress') inProgress += 1;
      else notStarted += 1;

      if (isJobHandedOver(job, meta.key)) handedOver += 1;
      const delayedFlag = isJobDelayed(job, meta.key);
      if (delayedFlag === true) delayed += 1;
      else if (delayedFlag === false) onTime += 1;
    });

    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    const handoverPending = Math.max(0, total - handedOver);
    const handoverPct = total > 0 ? Math.round((handedOver / total) * 100) : 0;
    const trackedTotal = onTime + delayed;
    const onTimePct = trackedTotal > 0 ? Math.round((onTime / trackedTotal) * 100) : 0;

    return [
      {
        key: 'dept-status',
        title: `${meta.name} Status`,
        centerValue: total,
        centerSub: 'Total',
        data: [
          { name: 'In Progress', value: inProgress, color: '#3B82F6' },
          { name: 'Not Started', value: notStarted, color: '#94A3B8' },
          { name: 'Completed', value: completed, color: '#10B981' },
        ],
        legend: [
          { label: 'In Progress', value: inProgress, color: '#3B82F6' },
          { label: 'Not Started', value: notStarted, color: '#94A3B8' },
          { label: 'Completed', value: completed, color: '#10B981' },
        ],
      },
      {
        key: 'completion',
        title: 'Completion Status',
        centerValue: `${completionPct}%`,
        centerSub: 'Done',
        data: [
          { name: 'Completed', value: completed, color: '#10B981' },
          { name: 'Pending', value: Math.max(0, total - completed), color: '#E2E8F0' },
        ],
        legend: [
          { label: 'Completed', value: completed, color: '#10B981' },
          { label: 'Pending', value: Math.max(0, total - completed), color: '#CBD5E1' },
        ],
      },
      {
        key: 'handover',
        title: 'Handover Status',
        centerValue: `${handoverPct}%`,
        centerSub: 'Handed Over',
        data: [
          { name: 'Handed Over', value: handedOver, color: '#10B981' },
          { name: 'Pending', value: handoverPending, color: '#F59E0B' },
        ],
        legend: [
          { label: 'Handed Over', value: handedOver, color: '#10B981' },
          { label: 'Pending', value: handoverPending, color: '#F59E0B' },
        ],
      },
      {
        key: 'ontime',
        title: 'On Time vs Delayed',
        centerValue: `${onTimePct}%`,
        centerSub: 'On Time',
        data: [
          { name: 'On Time', value: onTime, color: '#10B981' },
          { name: 'Delayed', value: delayed, color: '#C8102E' },
        ],
        legend: [
          { label: 'On Time', value: onTime, color: '#10B981' },
          { label: 'Delayed', value: delayed, color: '#C8102E' },
        ],
      },
    ];
  }, [filteredAndSortedJobs, meta.key, meta.name]);

  const hasActiveFilters = Boolean(
    searchQuery || projectFilter || customerFilter || statusFilter !== 'all' || startDateFilter || endDateFilter
  );

  const clearAllFilters = () => {
    setSearchQuery('');
    setProjectFilter('');
    setCustomerFilter('');
    setStatusFilter('all');
    setDatePreset('all');
    setStartDateFilter('');
    setEndDateFilter('');
    setCurrentPage(1);
  };

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const getStatusForCard = useCallback((job) => getJobStatusInfo(job, meta.key), [meta.key]);
  const getProgressForCard = useCallback((job) => getJobProgressPct(job, meta.key), [meta.key]);

  const handleConfirmDeleteJob = async () => {
    const targetId = deleteTargetJob?.id ?? deleteTargetJob?._id;
    if (!targetId) return;
    try {
      setDeletingJobId(targetId);
      setDeleteError('');
      await api.delete(`/jobs/${targetId}`);
      setDeleteTargetJob(null);
      await fetchDepartmentData({ silent: true });
    } catch (err) {
      setDeleteError(err.response?.data?.detail || err.response?.data?.error || 'Failed to delete job.');
    } finally {
      setDeletingJobId(null);
    }
  };

  const handleExportExcel = async () => {
    try {
      setExportingExcel(true);
      const res = await api.get(`/export/xlsx?department=${meta.key}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${meta.key}-jobs-report.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setShowReportsMenu(false);
    } catch {
      alert('Failed to export Excel report.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const monthIso = todayIso.slice(0, 7);
    let reportJobs = [...filteredAndSortedJobs];
    let reportLabel = 'Jobs Report';

    if (reportType === 'daily') {
      reportLabel = 'Daily Report';
      reportJobs = uniqueJobs.filter((j) => String(j.createdAt || j.updatedAt || '').slice(0, 10) === todayIso);
    } else if (reportType === 'monthly') {
      reportLabel = 'Monthly Report';
      reportJobs = uniqueJobs.filter((j) => String(j.createdAt || j.updatedAt || '').slice(0, 7) === monthIso);
    } else if (reportType === 'project') {
      reportLabel = 'Project-wise Report';
      reportJobs.sort((a, b) => String(a.projectName || '').localeCompare(String(b.projectName || '')));
    } else if (reportType === 'employee') {
      reportLabel = 'Employee-wise Report';
      reportJobs.sort((a, b) => String(a.responsibleEnggName || '').localeCompare(String(b.responsibleEnggName || '')));
    } else if (reportType === 'pending') {
      reportLabel = 'Not Started Report';
      reportJobs = uniqueJobs.filter((j) => getJobStatusInfo(j, meta.key).statusKey === 'pending');
    } else if (reportType === 'overdue') {
      reportLabel = 'Overdue Report';
      reportJobs = uniqueJobs.filter((j) => getJobStatusInfo(j, meta.key).statusKey === 'overdue');
    } else if (reportType === 'completed') {
      reportLabel = 'Completion Report';
      reportJobs = uniqueJobs.filter((j) => getJobStatusInfo(j, meta.key).statusKey === 'completed');
    }

    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(16);
    doc.text(`${meta.name} — ${reportLabel}`, 14, 16);
    doc.setFontSize(10);
    doc.text(`Records: ${reportJobs.length} • Generated: ${new Date().toLocaleDateString('en-GB')}`, 14, 22);

    const rows = reportJobs.map((j) => [
      cleanJobNo(j.jobNo) || '—',
      j.clientName || '—',
      j.projectName || '—',
      j.panelName || '—',
      j.responsibleEnggName || 'Unassigned',
      formatDate(getJobTargetDate(j, meta.key)),
      `${getJobProgressPct(j, meta.key)}%`,
      getJobStatusInfo(j, meta.key).label
    ]);

    autoTable(doc, {
      startY: 28,
      head: [['Job No.', 'Customer', 'Project Name', 'Panel Name', 'Assigned To', 'Planned End', 'Progress', 'Status']],
      body: rows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [200, 16, 46], textColor: 255 }
    });

    doc.save(`${meta.key}-${reportType}-report.pdf`);
    setShowReportsMenu(false);
  };

  // Top 6 overdue / deadline rows for Row 3 Right
  const delayReasonByJob = useMemo(() => {
    const map = {};
    overdueItems.forEach((it) => {
      const reason = [it.latestDelayReason, it.latestRemarks]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
        .join(' — ');
      if (!reason) return;
      if (it.jobId) map[String(it.jobId)] = reason;
      const jNo = cleanJobNo(it.jobNo);
      if (jNo) map[`no:${jNo.toLowerCase()}`] = reason;
    });
    return map;
  }, [overdueItems]);

  const deadlinePreview = useMemo(() => {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const getDynamicDelay = (item) => {
      if (String(item?.overdueStatus || '').toLowerCase().includes('completed')) return 0;
      const targetRaw = item?.revisedEndDate || item?.originalEndDate || '';
      if (!targetRaw) return 0;
      const targetDate = new Date(targetRaw);
      if (Number.isNaN(targetDate.getTime())) return 0;
      targetDate.setHours(0, 0, 0, 0);
      const diff = Math.floor((todayStart.getTime() - targetDate.getTime()) / 86400000);
      return diff > 0 ? diff : 0;
    };

    return overdueItems
      .map((item) => ({ item, dynamicDelay: getDynamicDelay(item) }))
      .filter(({ dynamicDelay }) => dynamicDelay > 0)
      .sort((a, b) => b.dynamicDelay - a.dynamicDelay)
      .slice(0, 6)
      .map(({ item }) => item);
  }, [overdueItems]);

  const myDeadlinesSection = (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0">
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white truncate">
          My Deadlines &amp; Overdue Tracking
        </h3>
        <button
          type="button"
          onClick={() => navigate(`/admin/overdue-monitoring?department=${encodeURIComponent(meta.key)}`)}
          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0 cursor-pointer"
        >
          <span>View All</span>
          <ArrowRight size={13} />
        </button>
      </div>

      <div className="p-3.5 flex-1 min-w-0">
        {overdueLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">
            <RefreshCw size={18} className="animate-spin text-[#C8102E] mx-auto mb-2" />
            Loading deadlines...
          </div>
        ) : deadlinePreview.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400">
            No overdue items in {meta.name}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Job No.</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Project</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Panel Name</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Assigned To</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Planned Date</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Delay</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap">Reason</th>
                  <th className="py-2.5 px-2.5 whitespace-nowrap text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {deadlinePreview.map((item, idx) => {
                  const st = getDeadlineStatusStyle(item.overdueStatus);
                  const targetRaw = item.revisedEndDate || item.originalEndDate || '';
                  let delayDays = 0;
                  if (targetRaw && !String(item.overdueStatus || '').toLowerCase().includes('completed')) {
                    const targetDate = new Date(targetRaw);
                    if (!Number.isNaN(targetDate.getTime())) {
                      const todayStart = new Date();
                      todayStart.setHours(0, 0, 0, 0);
                      targetDate.setHours(0, 0, 0, 0);
                      const diff = Math.floor((todayStart.getTime() - targetDate.getTime()) / 86400000);
                      if (diff > 0) delayDays = diff;
                    }
                  }
                  const itemReason = [item.latestDelayReason, item.latestRemarks]
                    .map((v) => String(v || '').trim())
                    .filter(Boolean)
                    .join(' — ');
                  const resolvedJobName = (() => {
                    const direct = [item.panelName, item.panel_name, item.jobName, item.job_name]
                      .map((v) => String(v || '').trim())
                      .find(Boolean);
                    if (direct) return direct;

                    const cleanItemNo = cleanJobNo(item.jobNo).toLowerCase();
                    const pool = Array.isArray(baseFilteredJobs) && baseFilteredJobs.length > 0 ? baseFilteredJobs : jobs;
                    const matchedJob = pool.find(
                      (j) =>
                        (item.jobId && String(j?.id) === String(item.jobId)) ||
                        (cleanItemNo && cleanJobNo(j?.jobNo || j?.job_no).toLowerCase() === cleanItemNo)
                    );
                    if (!matchedJob) return '—';

                    const jobDirect = [
                      matchedJob.panelName,
                      matchedJob.panel_name,
                      matchedJob.fields?.marketing?.['Name of Panel'],
                      matchedJob.fields?.marketing?.['Panel Name'],
                      matchedJob.allDepartmentsData?.marketing?.['Name of Panel'],
                      matchedJob.allDepartmentsData?.marketing?.['Panel Name'],
                    ]
                      .map((v) => String(v || '').trim())
                      .find(Boolean);
                    if (jobDirect) return jobDirect;

                    const sched =
                      matchedJob.fields?.marketing?.excelPanelSchedule ||
                      matchedJob.allDepartmentsData?.marketing?.excelPanelSchedule ||
                      matchedJob.excelPanelSchedule ||
                      matchedJob.excelPanelRows ||
                      [];
                    if (Array.isArray(sched) && sched.length > 0) {
                      const row =
                        (cleanItemNo &&
                          sched.find((r) => cleanJobNo(r?.jobNo || r?.job_no || '').toLowerCase() === cleanItemNo)) ||
                        sched[0];
                      const rowName = String(
                        row?.panelName || row?.panel_name || row?.['Name of Panel'] || row?.['Panel Name'] || ''
                      ).trim();
                      if (rowName) return rowName;
                    }
                    return '—';
                  })();
                  return (
                    <tr
                      key={item.scheduleId || `${item.jobId}-${idx}`}
                      onClick={() => item.jobId && navigate(`/admin/jobs/${item.jobId}?department=${encodeURIComponent(meta.key)}`)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-2 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                        {cleanJobNo(item.jobNo) || '—'}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 max-w-[110px] truncate" title={item.projectName}>
                        {item.projectName || '—'}
                      </td>
                      <td className="py-2 px-2.5 font-medium text-slate-800 max-w-[140px] truncate" title={resolvedJobName}>
                        {resolvedJobName}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 max-w-[100px] truncate" title={item.responsibleEngineer}>
                        {item.responsibleEngineer || 'Unassigned'}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDate(item.revisedEndDate || item.originalEndDate)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap tabular-nums">
                        {delayDays > 0 ? (
                          <span className="font-bold text-[#C8102E]">{delayDays}d</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 max-w-[180px] truncate" title={itemReason || 'Pending reason'}>
                        {itemReason || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.badge}`}>
                          {st.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="space-y-4 pb-6">
      {/* Top Department Header + Date Range + Admin Reports */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-1.5 h-6 rounded-full bg-[#C8102E] shrink-0" />
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
            {meta.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Compact Date Range Selector */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 h-[34px] text-xs">
            <CalendarRange size={13} className="text-[#C8102E] shrink-0" />
            <select
              value={datePreset}
              onChange={(e) => handleDatePresetChange(e.target.value)}
              aria-label="Date Range"
              className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </div>

          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 h-[34px] text-xs">
              <input
                type="date"
                value={startDateFilter}
                onChange={(e) => { setStartDateFilter(e.target.value); setCurrentPage(1); }}
                aria-label="Start Date"
                className="text-[11px] text-slate-700 focus:outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                value={endDateFilter}
                onChange={(e) => { setEndDateFilter(e.target.value); setCurrentPage(1); }}
                aria-label="End Date"
                className="text-[11px] text-slate-700 focus:outline-none"
              />
            </div>
          )}

          {/* Compact Admin/Keval Reports & Export Popover */}
          {showAdminInsights && (
            <div className="relative" ref={reportsRef}>
              <button
                type="button"
                onClick={() => setShowReportsMenu((prev) => !prev)}
                className="h-[34px] px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Download size={13} className="text-[#C8102E]" />
                <span>Reports</span>
                <ChevronDown size={12} className="text-slate-400" />
              </button>

              {showReportsMenu && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-lg p-3 space-y-2.5 z-40">
                  <p className="text-xs font-bold text-slate-900 truncate">{meta.reportsTitle}</p>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    aria-label="Report Type"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E]"
                  >
                    <option value="all">Full Department Report</option>
                    <option value="daily">Daily Report</option>
                    <option value="monthly">Monthly Report</option>
                    <option value="project">Project-wise Report</option>
                    <option value="employee">Employee-wise Report</option>
                    <option value="pending">Not Started Report</option>
                    <option value="overdue">Overdue Report</option>
                    <option value="completed">Completion Report</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleExportExcel}
                      disabled={exportingExcel}
                      className="h-8 px-2.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <FileSpreadsheet size={13} />
                      <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      className="h-8 px-2.5 rounded-lg bg-white hover:bg-red-50 text-[#C8102E] border border-[#C8102E]/25 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileText size={13} />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchDepartmentData()}
            disabled={refreshing}
            className="h-[34px] px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-[#C8102E]' : 'text-slate-500'} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/admin/jobs/new')}
            className="h-[34px] px-3.5 rounded-lg flex items-center gap-1.5 text-xs font-bold text-white bg-[#C8102E] hover:bg-[#9E0B22] transition-colors cursor-pointer"
          >
            <PlusCircle size={14} />
            <span>Create Job</span>
          </button>
        </div>
      </div>

      {/* ROW 2 — 9/3 Split Grid: Jobs Table (or Jobs Register for Admin Marketing) + Red-Dot Activity Timeline */}
      <div className={`grid grid-cols-1 xl:grid-cols-12 gap-4 ${showAdminInsights ? 'items-start' : 'items-stretch'}`}>
        {/* Left (xl:col-span-9): Department Jobs */}
        {meta.key === 'marketing' && showAdminInsights && !isKeval ? (
          <div className="xl:col-span-9 min-w-0 space-y-4">
            <SearchJobsSection
              jobs={filteredAndSortedJobs}
              loading={loading}
              onRefresh={() => fetchDepartmentData()}
              isAdmin={showAdminInsights}
              userDeptName={meta.name}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
            />
            {showAdminInsights && myDeadlinesSection}
          </div>
        ) : (
        <div className="xl:col-span-9 min-w-0 space-y-4">
        <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0">
          {/* Solid #C8102E Header Bar */}
          <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-white truncate">{meta.name} Status Monitoring</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0">
                {filteredAndSortedJobs.length}
              </span>
            </div>
            <div className="inline-flex items-center bg-white/15 rounded-lg p-0.5 shrink-0">
              {[
                { key: 'table', label: 'Table', Icon: TableIcon },
                { key: 'chart', label: 'Chart', Icon: PieChartIcon },
                { key: 'timeline', label: 'Timeline', Icon: GanttChartSquare },
              ].map(({ key, label, Icon }) => {
                const isActive = jobsViewMode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setJobsViewMode(key)}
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

          <div className="p-3.5 space-y-3 flex-1 flex flex-col min-w-0">
            {/* Single-Row Inline Filter Bar */}
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <div className="relative flex-1 min-w-[160px]">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search Job..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full h-8 pl-8 pr-7 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => { setSearchQuery(''); setCurrentPage(1); }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <select
                value={projectFilter}
                onChange={(e) => { setProjectFilter(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by Project"
                className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 max-w-[155px] truncate focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E]"
              >
                <option value="">Project</option>
                {filterOptions.projects.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>

              <select
                value={customerFilter}
                onChange={(e) => { setCustomerFilter(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by Customer"
                className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 max-w-[155px] truncate focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E]"
              >
                <option value="">Customer</option>
                {filterOptions.customers.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
                aria-label="Filter by Status"
                className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E]"
              >
                <option value="all">Status</option>
                <option value="pending">Not Started</option>
                <option value="in_progress_bucket">In Progress (All Active)</option>
                <option value="overdue">Overdue</option>
                <option value="completed">Completed</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  title="Clear all filters"
                  className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 text-xs inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <X size={12} />
                  <span className="hidden sm:inline">Clear</span>
                </button>
              )}
            </div>

            {/* Table / Cards Container */}
            <div className="overflow-hidden min-w-0 flex-1">
              {loading ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <RefreshCw size={20} className="animate-spin text-[#C8102E] mx-auto mb-2" />
                  Loading {meta.name} jobs...
                </div>
              ) : fetchError ? (
                <div className="py-10 text-center text-xs text-rose-600 space-y-2">
                  <p className="font-semibold">{fetchError}</p>
                  <button
                    type="button"
                    onClick={() => { setLoading(true); fetchDepartmentData(); }}
                    className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : paginatedJobs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No jobs found in {meta.name}.
                </div>
              ) : jobsViewMode === 'chart' ? (
                <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {filteredJobDonuts.map((d) => (
                    <MiniDonut
                      key={d.key}
                      title={d.title}
                      centerValue={d.centerValue}
                      centerSub={d.centerSub}
                      data={d.data}
                      legend={d.legend}
                    />
                  ))}
                </div>
              ) : jobsViewMode === 'timeline' ? (
                (() => {
                  const toIsoDay = (raw) => {
                    const ms = toDayUtcMs(raw);
                    return ms !== null ? new Date(ms).toISOString().slice(0, 10) : null;
                  };
                  const nowDt = new Date();
                  const todayUtcMs = Date.UTC(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate());
                  const allSchedules = [];
                  filteredAndSortedJobs.forEach((j) => {
                    const jNo = cleanJobNo(j.jobNo);
                    const jobStatus = getJobStatusInfo(j, meta.key);
                    const jobDelayReason =
                      delayReasonByJob[String(j.id)] ||
                      (jNo ? delayReasonByJob[`no:${jNo.toLowerCase()}`] : '') ||
                      '';
                    const startIso = toIsoDay(getJobStartDate(j, meta.key));
                    const endIso = toIsoDay(getJobTargetDate(j, meta.key));
                    const endMs = toDayUtcMs(getJobTargetDate(j, meta.key));
                    const fallbackOverdueDays =
                      endMs !== null && todayUtcMs > endMs
                        ? Math.max(1, Math.floor((todayUtcMs - endMs) / 86400000))
                        : 0;

                    const matched = ganttJobs.find(
                      (gj) =>
                        gj.jobId === j.id ||
                        (jNo && String(gj.jobNo || '').toLowerCase() === jNo.toLowerCase())
                    );
                    const list = Array.isArray(matched?.schedules) ? matched.schedules : [];
                    if (list.length > 0) {
                      list.forEach((s) => {
                        const isOverdueRow = jobStatus.statusKey === 'overdue' || String(s.overdue_status || '').toLowerCase().includes('overdue');
                        allSchedules.push({
                          ...s,
                          job_id: s.job_id || j.id,
                          job_no: s.job_no || jNo,
                          project_name: s.project_name || j.projectName || j.panelName || '',
                          assigned_user: s.assigned_user || j.assignedToName || j.responsibleEnggName || '',
                          jobResponsibleEngg: j.responsibleEnggName || '',
                          departmentEngineers: j.engineers || null,
                          planned_start_date: s.planned_start_date || startIso || endIso,
                          original_target_date: s.original_target_date || endIso || startIso,
                          overdue_status: isOverdueRow ? 'Overdue' : s.overdue_status,
                          overdue_days: Number(s.overdue_days || 0) || (isOverdueRow ? fallbackOverdueDays : 0),
                          latest_delay_reason: s.latest_delay_reason || s.latestDelayReason || jobDelayReason,
                        });
                      });
                    } else if (startIso || endIso) {
                      allSchedules.push({
                        job_id: j.id,
                        job_no: jNo,
                        department: meta.key,
                        project_name: j.projectName || j.panelName || '',
                        assigned_user: getDepartmentEngineerName(j, meta.key),
                        jobResponsibleEngg: j.responsibleEnggName || '',
                        departmentEngineers: j.engineers || null,
                        planned_start_date: startIso || endIso,
                        original_target_date: endIso || startIso,
                        overdue_status:
                          jobStatus.statusKey === 'overdue'
                            ? 'Overdue'
                            : jobStatus.bucket === 'completed'
                              ? 'Completed'
                              : jobStatus.bucket === 'inProgress'
                                ? 'On Time'
                                : 'Pending Deadline',
                        overdue_days: jobStatus.statusKey === 'overdue' ? Math.max(1, fallbackOverdueDays) : 0,
                        latest_delay_reason: jobDelayReason,
                      });
                    }
                  });
                  return (
                    <div className="overflow-hidden">
                      <JobGanttTimeline
                        schedules={allSchedules}
                        jobTitle={`${meta.name} — All Projects`}
                        embedded
                        onDelaySubmitted={() => fetchDepartmentData({ silent: true })}
                      />
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* Phone & Tablet Card View (< lg) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 lg:hidden">
                    {paginatedJobs.map((job) => {
                      const status = getJobStatusInfo(job, meta.key);
                      const pct = getJobProgressPct(job, meta.key);
                      const jNo = cleanJobNo(job.jobNo);
                      const jobDelayReason =
                        delayReasonByJob[String(job.id)] ||
                        (jNo ? delayReasonByJob[`no:${jNo.toLowerCase()}`] : '') ||
                        '';
                      const barColor = status.statusKey === 'overdue'
                        ? 'bg-[#C8102E]'
                        : status.bucket === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-blue-500';
                      return (
                        <div
                          key={job.id}
                          onClick={() => navigate(showAdminInsights ? `/admin/jobs/${job.id}?department=${meta.key}` : `/jobs/${job.id}?department=${meta.key}`)}
                          className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 hover:border-[#C8102E]/40 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono text-xs font-bold text-[#C8102E]">
                                {cleanJobNo(job.jobNo) || '—'}
                              </span>
                              <p className="text-xs font-bold text-slate-900 truncate">{resolveJobPanelName(job)}</p>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${status.badge}`}>
                              {status.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                            <div className="truncate"><span className="text-slate-400">Customer: </span>{job.clientName || '—'}</div>
                            <div className="truncate"><span className="text-slate-400">Project: </span>{job.projectName || '—'}</div>
                            <div className="truncate"><span className="text-slate-400">Assigned: </span>{getDepartmentEngineerName(job, meta.key)}</div>
                            <div className="truncate"><span className="text-slate-400">End: </span>{formatDate(getJobTargetDate(job, meta.key))}</div>
                          </div>
                          {jobDelayReason && (
                            <div className="rounded-lg bg-red-50/70 border border-red-200/80 px-2 py-1 text-[10.5px] text-slate-700 break-words">
                              <span className="font-bold text-[#C8102E]">Reason: </span>
                              {jobDelayReason}
                            </div>
                          )}
                          <div className="flex items-center gap-2 pt-1">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-[10.5px] font-bold text-slate-700 tabular-nums">{pct}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Compact Table View (lg+) */}
                  <div className="hidden lg:block w-full overflow-x-auto">
                    <table className="w-full min-w-[880px] table-fixed text-left border-collapse text-[11px]">
                      <thead className="bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                        {(() => {
                          const nextDeptMap = {
                            marketing: { key: 'design', label: 'Electrical Designer' },
                            design: { key: 'mechanical', label: 'Mechanical Designer' },
                            mechanical: { key: 'purchase', label: 'Procurement' },
                            purchase: { key: 'production', label: 'Production' },
                            production: { key: 'dispatch', label: 'QC / Dispatch' },
                          };
                          const nextDept = nextDeptMap[meta.key] || { key: 'design', label: 'Next Department' };
                          return (
                            <tr className="text-slate-500 font-bold uppercase tracking-wider text-[9.5px] leading-tight">
                              <th className="py-2.5 px-2 w-[13%] whitespace-nowrap align-middle">
                                <button type="button" onClick={() => handleSort('jobNo')} className="inline-flex items-center gap-0.5 cursor-pointer hover:text-slate-800 max-w-full">
                                  <span className="truncate">Job No.</span>
                                  <ArrowUpDown size={9} className="shrink-0" />
                                </button>
                              </th>
                              <th className="py-2.5 px-2 w-[16%] whitespace-nowrap align-middle truncate">Project Name</th>
                              <th className="py-2.5 px-2 w-[15%] whitespace-nowrap align-middle">
                                <button type="button" onClick={() => handleSort('clientName')} className="inline-flex items-center gap-0.5 cursor-pointer hover:text-slate-800 max-w-full">
                                  <span className="truncate">Customer</span>
                                  <ArrowUpDown size={9} className="shrink-0" />
                                </button>
                              </th>
                              <th className="py-2.5 px-2 w-[17%] whitespace-nowrap align-middle truncate">Panel Name</th>
                              <th className="py-2.5 px-2 w-[13%] whitespace-nowrap align-middle truncate">Engineer</th>
                              <th className="py-2.5 px-2 w-[12%] whitespace-nowrap align-middle truncate">{nextDept.label}</th>
                              {isKeval && (
                                <th className="py-2.5 px-2 w-[7%] whitespace-nowrap align-middle text-center">Delay</th>
                              )}
                              <th className="py-2.5 px-2 w-[12%] whitespace-nowrap align-middle">
                                <button type="button" onClick={() => handleSort('jobStatus')} className="inline-flex items-center gap-0.5 cursor-pointer hover:text-slate-800 max-w-full">
                                  <span className="truncate">Handover Status</span>
                                  <ArrowUpDown size={9} className="shrink-0" />
                                </button>
                              </th>
                            </tr>
                          );
                        })()}
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedJobs.map((job) => {
                          const status = getJobStatusInfo(job, meta.key);
                          const nextDeptMap = {
                            marketing: { key: 'design', label: 'Electrical Designer' },
                            design: { key: 'mechanical', label: 'Mechanical Designer' },
                            mechanical: { key: 'purchase', label: 'Procurement' },
                            purchase: { key: 'production', label: 'Production' },
                            production: { key: 'dispatch', label: 'QC / Dispatch' },
                          };
                          const nextDept = nextDeptMap[meta.key] || { key: 'design', label: 'Next Department' };
                          const currEngName = getDepartmentEngineerName(job, meta.key);
                          const delivMapRow =
                            job?.fields?.design?.designDeliverableHandovers ||
                            job?.allDepartmentsData?.design?.designDeliverableHandovers ||
                            {};
                          const mechHoRow = (Array.isArray(job?.handoverHistory) ? job.handoverHistory : []).find(
                            (h) => String(h?.toDepartment || '').toLowerCase().includes('mech')
                          );
                          const nextEngName =
                            meta.key === 'design'
                              ? (delivMapRow?.ga?.handedOverToName ||
                                  mechHoRow?.assignedToUserName ||
                                  mechHoRow?.targetAssignedUserName ||
                                  mechHoRow?.receiverName ||
                                  getDepartmentEngineerName(job, nextDept.key))
                              : getDepartmentEngineerName(job, nextDept.key);
                          const jobDetailPath = showAdminInsights
                            ? `/admin/jobs/${job.id}?department=${meta.key}`
                            : `/jobs/${job.id}?department=${meta.key}`;

                          return (
                            <tr
                              key={job.id}
                              onClick={() => navigate(jobDetailPath)}
                              className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                            >
                              <td className="py-2.5 px-2 align-middle font-mono font-bold text-[#C8102E] whitespace-nowrap truncate" title={cleanJobNo(job.jobNo) || '—'}>
                                {cleanJobNo(job.jobNo) || '—'}
                              </td>
                              <td className="py-2.5 px-2 align-middle text-slate-600 truncate" title={job.projectName}>
                                {job.projectName || '—'}
                              </td>
                              <td className="py-2.5 px-2 align-middle text-slate-700 truncate" title={job.clientName}>
                                {job.clientName || '—'}
                              </td>
                              <td className="py-2.5 px-2 align-middle font-medium text-slate-800 truncate" title={resolveJobPanelName(job)}>
                                {resolveJobPanelName(job)}
                              </td>
                              <td className="py-2.5 px-2 align-middle text-slate-700 truncate" title={currEngName}>
                                {currEngName}
                              </td>
                              <td className="py-2.5 px-2 align-middle text-slate-700 truncate" title={nextEngName}>
                                {nextEngName === 'Unassigned' ? '—' : nextEngName}
                              </td>
                              {isKeval && (
                                <td className="py-2.5 px-2 align-middle text-center whitespace-nowrap tabular-nums">
                                  {(() => {
                                    const dsCurr = String(job?.departmentStatus?.[meta.key] || '').toLowerCase();
                                    const isComp = dsCurr === 'completed' || status.bucket === 'completed';
                                    if (isComp) return <span className="text-slate-400">—</span>;
                                    const cleanNo = cleanJobNo(job.jobNo).toLowerCase();
                                    const od = overdueItems.find(
                                      (it) =>
                                        (it.jobId && String(it.jobId) === String(job.id)) ||
                                        (cleanNo && cleanJobNo(it.jobNo).toLowerCase() === cleanNo)
                                    );
                                    const targetRaw =
                                      od?.revisedEndDate ||
                                      od?.originalEndDate ||
                                      getJobTargetDate(job, meta.key) ||
                                      '';
                                    let delayDays = 0;
                                    if (targetRaw) {
                                      const targetDate = new Date(targetRaw);
                                      if (!Number.isNaN(targetDate.getTime())) {
                                        const todayStart = new Date();
                                        todayStart.setHours(0, 0, 0, 0);
                                        targetDate.setHours(0, 0, 0, 0);
                                        const diff = Math.floor((todayStart.getTime() - targetDate.getTime()) / 86400000);
                                        if (diff > 0) delayDays = diff;
                                      }
                                    }
                                    return delayDays > 0 ? (
                                      <span className="font-bold text-[#C8102E]">{delayDays}d</span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    );
                                  })()}
                                </td>
                              )}
                              <td className="py-2.5 px-2 align-middle min-w-0">
                                {(() => {
                                  if (meta.key !== 'design') {
                                    return (
                                      <span className={`inline-block max-w-full truncate px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${status.badge}`} title={status.label}>
                                        {status.label}
                                      </span>
                                    );
                                  }
                                  const dsDesign = String(job?.departmentStatus?.design || '').toLowerCase();
                                  const hasDesignDelivSent = Object.values(delivMapRow).some((d) => Boolean(d?.handedOverAt));
                                  const hasOutgoingDesignHo = (Array.isArray(job?.handoverHistory) ? job.handoverHistory : []).some(
                                    (h) =>
                                      String(h?.senderDepartment || '').toLowerCase().includes('design') ||
                                      String(h?.senderDepartment || '').toLowerCase().includes('elect')
                                  );
                                  const hStatLow = String(job?.handoverStatus || '').toLowerCase();
                                  const isComp = dsDesign === 'completed' || hasDesignDelivSent || hasOutgoingDesignHo;
                                  const isOver = !isComp && status.statusKey === 'overdue';
                                  const isInProg = dsDesign === 'in_progress' || hStatLow.includes('accepted');
                                  const label = isComp ? 'Completed' : isOver ? 'Overdue' : isInProg ? 'In Progress' : 'Not Started';
                                  const cls = isComp
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : isOver
                                      ? 'bg-rose-50 text-[#C8102E] border-rose-200'
                                      : isInProg
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-slate-100 text-slate-600 border-slate-200';
                                  return (
                                    <span className={`inline-block max-w-full truncate px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${cls}`} title={label}>
                                      {label}
                                    </span>
                                  );
                                })()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {/* Pagination (Table mode only; hidden in Chart & Timeline views) */}
            {jobsViewMode === 'table' && totalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-500 pt-0.5">
                <span>
                  Page <strong className="text-slate-800">{safeCurrentPage}</strong> of <strong className="text-slate-800">{totalPages}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeCurrentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={safeCurrentPage === totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))}
                    className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
        {showAdminInsights && myDeadlinesSection}
        </div>
        )}

        {/* Right (xl:col-span-3): Red-Dot Activity Timeline */}
        <aside className="xl:col-span-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0">
          {/* Solid #C8102E Header Bar */}
          <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white truncate">{meta.activityTitle}</h3>
            <button
              type="button"
              onClick={() => setShowActivityModal(true)}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="p-3.5 flex-1 overflow-y-auto max-h-[440px]">
            {activitiesLoading && activities.length === 0 ? (
              <div className="space-y-3 py-1">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : activities.length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">
                No recent {meta.name.toLowerCase()} activity.
              </p>
            ) : (
              <ol className="relative border-l-2 border-red-100 ml-2 space-y-3.5">
                {activities.slice(0, 7).map((act, idx) => {
                  const empName = getActivityEmployeeName(act);
                  const ts = formatActivityTimestamp(act.timestamp);
                  const rel = formatRelativeTime(act.timestamp);
                  const jobNo = act.jobNo ? cleanJobNo(act.jobNo) : '';

                  return (
                    <li key={act.id || idx} className="ml-4 relative">
                      <span className="absolute -left-[22px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#C8102E] ring-4 ring-white" />
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 min-w-0 truncate">
                          {empName}
                          {jobNo && (
                            <>
                              <span className="text-slate-400 font-normal"> — </span>
                              {act.jobId ? (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/admin/jobs/${act.jobId}?department=${encodeURIComponent(meta.key)}`)}
                                  className="font-mono font-bold text-[#C8102E] hover:underline cursor-pointer"
                                >
                                  {jobNo}
                                </button>
                              ) : (
                                <span className="font-mono font-bold text-[#C8102E]">{jobNo}</span>
                              )}
                            </>
                          )}
                        </p>
                        <span
                          className="text-[10px] font-medium text-slate-400 whitespace-nowrap shrink-0 mt-0.5"
                          title={ts}
                        >
                          {rel || ts}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug line-clamp-2">
                        {formatActivitySummary(act)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </aside>
      </div>

      {/* ROW 3 — My Deadlines & Overdue Tracking (Left) + Project & Job Structure (Right) */}
      {!showAdminInsights && (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className={meta.key !== 'design' && !showAdminInsights ? 'xl:col-span-7 min-w-0' : 'xl:col-span-12 min-w-0'}>
          {myDeadlinesSection}
        </div>

        {meta.key !== 'design' && !showAdminInsights && (
          <div className="xl:col-span-5 min-w-0">
            <ProjectJobTree
              jobs={baseFilteredJobs}
              onOpenJob={(j) => {
                const dept = encodeURIComponent((j.currentDepartment || j.targetDepartment || meta.key || 'marketing').toLowerCase());
                navigate(showAdminInsights ? `/admin/jobs/${j.id}?department=${dept}` : `/jobs/${j.id}?department=${dept}`);
              }}
              onAddJobToProject={(projectName) => setAddJobsProject(projectName)}
            />
          </div>
        )}
      </div>
      )}

      {/* ROW 4 — Full-Width Project-wise Cards Grid (hidden for Admin / Keval V Shah) */}
      {!showAdminInsights && (
        <DeptProjectCardsGrid
          deptKey={meta.key}
          deptName={meta.name}
          jobs={baseFilteredJobs}
          getStatusInfo={getStatusForCard}
          getProgressPct={getProgressForCard}
          isAdmin={showAdminInsights}
        />
      )}

      <DepartmentActivityModal
        isOpen={showActivityModal}
        onClose={() => setShowActivityModal(false)}
        deptKey={meta.key}
        deptName={meta.name}
        initialActivities={activities}
      />

      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={uniqueJobs}
        onSaved={() => fetchDepartmentData({ silent: true })}
      />

      {isKeval && deleteTargetJob && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-sm w-full overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between">
              <h4 className="text-sm font-bold text-white">Delete Job</h4>
              <button
                type="button"
                onClick={() => setDeleteTargetJob(null)}
                disabled={Boolean(deletingJobId)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete job{' '}
                <strong className="font-mono text-slate-900">
                  {cleanJobNo(deleteTargetJob.jobNo) || `#${deleteTargetJob.id}`}
                </strong>
                {deleteTargetJob.panelName ? ` (${deleteTargetJob.panelName})` : ''}? This action cannot be undone.
              </p>
              {deleteError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-[#C8102E] font-medium">
                  {deleteError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteTargetJob(null)}
                  disabled={Boolean(deletingJobId)}
                  className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteJob}
                  disabled={Boolean(deletingJobId)}
                  className="h-8 px-3.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Trash2 size={12} />
                  <span>{deletingJobId ? 'Deleting...' : 'Delete'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
