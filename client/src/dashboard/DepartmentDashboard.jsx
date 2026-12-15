import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import {
  Briefcase, Inbox, Clock, CheckCircle2, AlertTriangle, UserX,
  RefreshCw, PlusCircle, Search, X, ArrowUpDown, Eye, ArrowRight,
  Activity, FileSpreadsheet, FileText, ChevronLeft, ChevronRight, SlidersHorizontal
} from 'lucide-react';
import DepartmentActivityModal, {
  formatActivityTimestamp,
  formatLoggedDuration,
  formatRelativeTime,
  matchesDepartmentActivity,
  formatActivitySummary
} from './components/DepartmentActivityModal';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  cleanJobNo,
  DEFAULT_MARKETING_REQUIRED_FIELDS,
  extractMarketingFieldValue,
  getMissingMarketingFields
} from '../config/marketingFormConfig';
import { useAuth } from '../context/AuthContext';
import { isAdminUser, isKevalUser } from '../config/authUtils';
import { normalizeDepartment } from './LiveActivityDashboard';
import OverdueMonitoringSection from './components/OverdueMonitoringSection';
import ProjectJobStatusMonitor from './components/ProjectJobStatusMonitor';
import { formatDateDMY } from '../utils/dateFormat';

export const DEPARTMENT_DASHBOARD_META = {
  marketing: {
    key: 'marketing',
    name: 'Marketing',
    title: 'Marketing Dashboard',
    tableTitle: 'Marketing Jobs',
    activityTitle: 'Marketing Activity',
    reportsTitle: 'Marketing Reports & Export',
    kpiLabels: ['Total Jobs', 'Incoming Jobs', 'In Progress', 'Completed Jobs', 'Overdue Jobs', 'Unassigned Jobs']
  },
  design: {
    key: 'design',
    name: 'Electrical Design',
    title: 'Electrical Design Dashboard',
    tableTitle: 'Electrical Design Jobs',
    activityTitle: 'Electrical Design Activity',
    reportsTitle: 'Electrical Design Reports & Export',
    kpiLabels: ['Total Jobs', 'Pending Planning', 'Drawings In Progress', 'Approved / Completed', 'Overdue Jobs', 'Unassigned Jobs']
  },
  mechanical: {
    key: 'mechanical',
    name: 'Mechanical Design',
    title: 'Mechanical Design Dashboard',
    tableTitle: 'Mechanical Design Jobs',
    activityTitle: 'Mechanical Design Activity',
    reportsTitle: 'Mechanical Design Reports & Export',
    kpiLabels: ['Total Jobs', 'Pending / Incoming', 'In Progress', 'Completed Jobs', 'Overdue Jobs', 'Unassigned Jobs']
  },
  purchase: {
    key: 'purchase',
    name: 'Procurement',
    title: 'Procurement Dashboard',
    tableTitle: 'Procurement Jobs',
    activityTitle: 'Procurement Activity',
    reportsTitle: 'Procurement Reports & Export',
    kpiLabels: ['Total Jobs', 'Pending Procurement', 'In Progress', 'Completed Jobs', 'Overdue Jobs', 'Unassigned Jobs']
  },
  production: {
    key: 'production',
    name: 'Production & QC & Dispatch',
    title: 'Production & QC & Dispatch Dashboard',
    tableTitle: 'Production & QC & Dispatch Jobs',
    activityTitle: 'Production & QC & Dispatch Activity',
    reportsTitle: 'Production & QC & Dispatch Reports & Export',
    kpiLabels: ['Total Jobs', 'Pending Production', 'In Progress', 'Completed / QC Done', 'Overdue Jobs', 'Unassigned Jobs']
  },
  dispatch: {
    key: 'dispatch',
    name: 'Dispatch',
    title: 'Dispatch Dashboard',
    tableTitle: 'Dispatch Jobs',
    activityTitle: 'Dispatch Activity',
    reportsTitle: 'Dispatch Reports & Export',
    kpiLabels: ['Total Jobs', 'Ready for Dispatch', 'In Progress', 'Dispatched', 'Overdue Jobs', 'Unassigned Jobs']
  }
};

export function resolveDepartmentKey(rawSlug) {
  const s = String(rawSlug || '').trim().toLowerCase();
  if (!s || s === 'all') return null;
  if (s === 'electrical') return 'design';
  if (s === 'procurement') return 'purchase';
  return DEPARTMENT_DASHBOARD_META[s] ? s : null;
}

const ITEMS_PER_PAGE = 10;

function formatDate(val) {
  return formatDateDMY(val, '—');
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
    job?.originalTargetDate ||
    null
  );
}

function getJobStatusInfo(job, deptKey) {
  const deptStatus = String(job?.departmentStatus?.[deptKey] || '').toLowerCase();
  const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();
  const stage = String(job?.currentStage || '').toUpperCase();

  const targetMs = toDayUtcMs(getJobTargetDate(job, deptKey));
  const actualMs = toDayUtcMs(job?.actualEndAt || job?.actualCompletionDate || job?.completedAt);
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

  // Read-only status mapping for On Hold / Rework Required (never mutates backend workflow)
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

  // Keep overdue jobs visible inside the department table with explicit Overdue status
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
    stage === 'NEEDS_CLARIFICATION' ||
    String(job?.handoverStatus || '').toLowerCase().includes('returned')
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
    label: 'Pending',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
  };
}

export default function DepartmentDashboard({ departmentKey }) {
  const { user } = useAuth();
  const showAdminInsights = isAdminUser(user) || isKevalUser(user);
  const navigate = useNavigate();
  const meta = DEPARTMENT_DASHBOARD_META[departmentKey] || DEPARTMENT_DASHBOARD_META.marketing;

  const [jobs, setJobs] = useState([]);
  const [activities, setActivities] = useState([]);
  const [marketingRequiredFields, setMarketingRequiredFields] = useState(DEFAULT_MARKETING_REQUIRED_FIELDS);
  const [loading, setLoading] = useState(true);
  const [activitiesLoading, setActivitiesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [exportingExcel, setExportingExcel] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [projectFilter, setProjectFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [reportType, setReportType] = useState('all');
  const [sortField, setSortField] = useState('createdAt');
  const [sortDir, setSortDir] = useState('desc');
  const [currentPage, setCurrentPage] = useState(1);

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

    const reqFieldsPromise = meta.key === 'marketing'
      ? api
          .get('/departments/marketing/required-fields', { signal })
          .then((res) => {
            if (signal?.aborted) return;
            const dynamicFields = res.data?.fields;
            if (Array.isArray(dynamicFields) && dynamicFields.length > 0) {
              setMarketingRequiredFields(dynamicFields);
            }
          })
          .catch(() => {})
      : Promise.resolve();

    await Promise.allSettled([jobsPromise, actPromise, reqFieldsPromise]);
    if (!signal?.aborted) {
      setRefreshing(false);
    }
  }, [meta.key, meta.name]);

  useEffect(() => {
    const controller = new AbortController();
    let sseTimer = null;

    setLoading(true);
    setActivitiesLoading(true);
    setCurrentPage(1);
    setSearchQuery('');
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

  // 6 Department-Specific KPIs (mutually exclusive buckets, zero hardcoding)
  const kpiValues = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    let incoming = 0;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    let unassigned = 0;

    uniqueJobs.forEach((job) => {
      const { bucket } = getJobStatusInfo(job, meta.key);
      if (bucket === 'completed') completed += 1;
      else if (bucket === 'inProgress') inProgress += 1;
      else incoming += 1;

      if (bucket !== 'completed') {
        const dueRaw = job.stageDueDate || job.plannedEndAt || job.deliveryDate;
        if (dueRaw) {
          const d = new Date(dueRaw);
          if (!isNaN(d.getTime()) && d.getTime() < todayStart) {
            overdue += 1;
          }
        }

        const deptEngs = job.engineers?.[meta.key];
        const hasDeptEng = Array.isArray(deptEngs) ? deptEngs.filter(Boolean).length > 0 : Boolean(deptEngs);
        if (!hasDeptEng && !job.planningOwnerName && !job.responsibleEnggName) {
          unassigned += 1;
        }
      }
    });

    return [uniqueJobs.length, incoming, inProgress, completed, overdue, unassigned];
  }, [uniqueJobs, meta.key]);

  const kpiCards = useMemo(() => {
    const icons = [Briefcase, Inbox, Clock, CheckCircle2, AlertTriangle, UserX];
    return meta.kpiLabels.map((label, idx) => ({
      label,
      value: kpiValues[idx] ?? 0,
      Icon: icons[idx],
      isAlert: idx === 4 && (kpiValues[idx] ?? 0) > 0
    }));
  }, [meta.kpiLabels, kpiValues]);

  // Accurate status counts across unique jobs in this department
  const statusCounts = useMemo(() => {
    const counts = { all: uniqueJobs.length, pending: 0, in_progress: 0, overdue: 0, completed: 0 };
    uniqueJobs.forEach((job) => {
      const { statusKey } = getJobStatusInfo(job, meta.key);
      if (counts[statusKey] !== undefined) counts[statusKey] += 1;
    });
    return counts;
  }, [uniqueJobs, meta.key]);

  // Dynamic Filter Options (derived from actual department records)
  const filterOptions = useMemo(() => {
    const projects = new Set();
    const customers = new Set();
    const employees = new Set();
    uniqueJobs.forEach((j) => {
      const p = String(j.projectName || '').trim();
      const c = String(j.clientName || '').trim();
      const e = String(j.responsibleEnggName || '').trim();
      if (p) projects.add(p);
      if (c) customers.add(c);
      if (e) employees.add(e);
    });
    return {
      projects: [...projects].sort((a, b) => a.localeCompare(b)),
      customers: [...customers].sort((a, b) => a.localeCompare(b)),
      employees: [...employees].sort((a, b) => a.localeCompare(b))
    };
  }, [uniqueJobs]);

  const activeExtraFilterCount = [
    projectFilter,
    customerFilter,
    employeeFilter,
    startDateFilter,
    endDateFilter
  ].filter(Boolean).length;

  const baseFilteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return uniqueJobs.filter((j) => {
      if (projectFilter && String(j.projectName || '').trim() !== projectFilter) return false;
      if (customerFilter && String(j.clientName || '').trim() !== customerFilter) return false;
      if (employeeFilter && String(j.responsibleEnggName || '').trim() !== employeeFilter) return false;
      if (startDateFilter || endDateFilter) {
        const rawDate = String(j.plannedStartAt || j.createdAt || j.date || '').slice(0, 10);
        if (startDateFilter && (!rawDate || rawDate < startDateFilter)) return false;
        if (endDateFilter && (!rawDate || rawDate > endDateFilter)) return false;
      }
      if (!q) return true;
      return [j.jobNo, cleanJobNo(j.jobNo), j.clientName, j.projectName, j.panelName, j.responsibleEnggName]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [uniqueJobs, searchQuery, projectFilter, customerFilter, employeeFilter, startDateFilter, endDateFilter]);

  // Filter & Sort Jobs
  const filteredAndSortedJobs = useMemo(() => {
    const filtered = baseFilteredJobs.filter((j) => {
      if (statusFilter !== 'all' && getJobStatusInfo(j, meta.key).statusKey !== statusFilter) {
        return false;
      }
      return true;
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
  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredAndSortedJobs.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAndSortedJobs, currentPage]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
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
      reportLabel = 'Pending Report';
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

    const rows = reportJobs.map((j) => {
      const status = getJobStatusInfo(j, meta.key).label;
      return [
        cleanJobNo(j.jobNo) || '—',
        j.clientName || '—',
        j.projectName || '—',
        j.panelName || '—',
        j.responsibleEnggName || 'Unassigned',
        formatDate(j.stageDueDate || j.plannedEndAt || j.deliveryDate),
        status
      ];
    });

    autoTable(doc, {
      startY: 28,
      head: [['Job No.', 'Customer', 'Project Name', 'Panel Name', 'Engineer', 'Expected Delivery', 'Status']],
      body: rows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [200, 16, 46], textColor: 255 }
    });

    doc.save(`${meta.key}-${reportType}-report.pdf`);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Simplified Department Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-1.5 h-6 rounded-full bg-[#C8102E] shrink-0" />
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
            {meta.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchDepartmentData}
            disabled={refreshing}
            className="h-[34px] px-3 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-[#C8102E]' : 'text-slate-500'} />
            <span>Refresh</span>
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

      {/* 2. Ultra-Clean Minimal 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 lg:gap-4">
        {[
          { key: 'all', label: 'Total Jobs', value: statusCounts.all },
          { key: 'pending', label: 'Pending', value: statusCounts.pending },
          {
            key: 'in_progress',
            label: 'In Progress',
            value: statusCounts.in_progress,
            sub: statusCounts.overdue > 0 ? `${statusCounts.overdue} overdue` : null
          },
          { key: 'completed', label: 'Completed', value: statusCounts.completed }
        ].map(({ key, label, value, sub }) => {
          const isActive = statusFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setStatusFilter(key);
                setCurrentPage(1);
              }}
              className={`text-left bg-white rounded-xl border px-5 py-4 shadow-2xs hover:shadow-sm transition-all cursor-pointer ${
                isActive
                  ? 'border-[#C8102E] ring-1 ring-[#C8102E]/20'
                  : 'border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block truncate">
                {label}
              </span>
              <div className="flex items-baseline gap-2.5 mt-1.5">
                <span className="text-2xl font-bold text-slate-900 tabular-nums leading-none">
                  {value}
                </span>
                {sub && (
                  <span className="text-[11px] font-semibold text-[#C8102E] truncate">
                    {sub}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Main Content Grid: Department Jobs (8 cols) + Activity & Reports (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Department Jobs Table */}
        <section className="xl:col-span-8 bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">{meta.tableTitle}</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20">
                {filteredAndSortedJobs.length}
              </span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder={`Search ${meta.name.toLowerCase()} jobs...`}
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
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((p) => !p)}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
                  showFilters || activeExtraFilterCount > 0
                    ? 'bg-rose-50 text-[#C8102E] border-[#C8102E]/30'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal size={12} />
                <span>Filters{activeExtraFilterCount > 0 ? ` (${activeExtraFilterCount})` : ''}</span>
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 text-xs">
              <select
                value={projectFilter}
                onChange={(e) => { setProjectFilter(e.target.value); setCurrentPage(1); }}
                className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
              >
                <option value="">All Projects</option>
                {filterOptions.projects.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>

              <select
                value={customerFilter}
                onChange={(e) => { setCustomerFilter(e.target.value); setCurrentPage(1); }}
                className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
              >
                <option value="">All Customers</option>
                {filterOptions.customers.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              <select
                value={employeeFilter}
                onChange={(e) => { setEmployeeFilter(e.target.value); setCurrentPage(1); }}
                className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
              >
                <option value="">All Employees</option>
                {filterOptions.employees.map((e) => <option key={e} value={e}>{e}</option>)}
              </select>

              <input
                type="date"
                value={startDateFilter}
                onChange={(e) => { setStartDateFilter(e.target.value); setCurrentPage(1); }}
                title="Start Date"
                className="h-8 px-2 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
              />

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={endDateFilter}
                  onChange={(e) => { setEndDateFilter(e.target.value); setCurrentPage(1); }}
                  title="End Date"
                  className="h-8 px-2 flex-1 min-w-0 rounded-md border border-slate-200 bg-white text-xs text-slate-700"
                />
                {activeExtraFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setProjectFilter('');
                      setCustomerFilter('');
                      setEmployeeFilter('');
                      setStartDateFilter('');
                      setEndDateFilter('');
                      setCurrentPage(1);
                    }}
                    title="Clear filters"
                    className="h-8 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 cursor-pointer shrink-0"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="border border-slate-200 rounded-xl overflow-hidden min-w-0">
            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                <RefreshCw size={22} className="animate-spin text-[#C8102E] mx-auto mb-2" />
                Loading {meta.name} jobs...
              </div>
            ) : fetchError ? (
              <div className="py-8 text-center text-xs text-rose-600 space-y-2">
                <p className="font-semibold">{fetchError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    fetchDepartmentData();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : paginatedJobs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No jobs found in {meta.name}.
              </div>
            ) : (
              <>
                {/* Phone & Tablet Card View (< lg) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 lg:hidden">
                  {paginatedJobs.map((job) => {
                    const status = getJobStatusInfo(job, meta.key);
                    const due = job.stageDueDate || job.plannedEndAt || job.deliveryDate;
                    const missingMarketing = meta.key === 'marketing'
                      ? getMissingMarketingFields(job, marketingRequiredFields)
                      : [];
                    return (
                      <div
                        key={job.id}
                        onClick={() => navigate(`/admin/jobs/${job.id}?department=${meta.key}`)}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 hover:border-[#C8102E]/50 shadow-2xs transition-all cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-sm font-bold text-[#C8102E]">
                              {cleanJobNo(job.jobNo) || '—'}
                            </span>
                            <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={job.projectName}>
                              {job.projectName || '—'}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${status.badge}`}>
                              {status.label}
                            </span>
                            {meta.key === 'marketing' && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border max-w-full whitespace-normal break-words ${
                                  missingMarketing.length === 0
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                                title={missingMarketing.length > 0 ? `Missing: ${missingMarketing.join(', ')}` : 'All required fields filled'}
                              >
                                {missingMarketing.length === 0
                                  ? 'All Fields Ready'
                                  : `${missingMarketing.length} Missing: ${missingMarketing.slice(0, 2).join(', ')}${missingMarketing.length > 2 ? ` +${missingMarketing.length - 2}` : ''}`}
                              </span>
                            )}
                          </div>
                        </div>

                        {meta.key === 'marketing' ? (
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-slate-100 text-[11px]">
                            {marketingRequiredFields.map((fieldDef) => {
                              const val = extractMarketingFieldValue(job, fieldDef);
                              return (
                                <div key={fieldDef.key} className="min-w-0">
                                  <span className="text-slate-400 block truncate">{fieldDef.label}</span>
                                  <span
                                    className={`truncate block ${
                                      val ? 'font-semibold text-slate-800' : 'font-semibold text-rose-600'
                                    }`}
                                    title={val || 'Missing'}
                                  >
                                    {val || 'Missing'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-slate-100 text-[11px]">
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Customer</span>
                              <span className="font-semibold text-slate-800 truncate block">{job.clientName || '—'}</span>
                            </div>
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Panel</span>
                              <span className="font-semibold text-slate-800 truncate block">{job.panelName || '—'}</span>
                            </div>
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Engineer</span>
                              <span className="font-medium text-slate-700 truncate block">{job.responsibleEnggName || 'Unassigned'}</span>
                            </div>
                            <div className="min-w-0">
                              <span className="text-slate-400 block">Expected Delivery</span>
                              <span className="font-semibold text-slate-800 truncate block">{formatDate(due)}</span>
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-end">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/admin/jobs/${job.id}?department=${meta.key}`);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F8FAFC] hover:bg-red-100 text-[#C8102E] font-semibold text-[11px] border border-[#C8102E]/20 transition-colors cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>View</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table View (lg+) */}
                <div className="hidden lg:block w-full max-w-full overflow-x-auto overflow-y-auto max-h-[420px]">
                  {['marketing', 'design', 'mechanical', 'purchase', 'production'].includes(meta.key) ? (
                    <table className="w-full min-w-[1040px] text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10.5px]">
                          <th className="py-2.5 px-3 w-[19%]">
                            <button
                              type="button"
                              onClick={() => handleSort('jobNo')}
                              className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                            >
                              <span>Job &amp; Panel</span>
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                          <th className="py-2.5 px-3 w-[19%]">
                            <button
                              type="button"
                              onClick={() => handleSort('clientName')}
                              className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                            >
                              <span>Customer &amp; Project</span>
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                          <th className="py-2.5 px-3 w-[22%]">Specs &amp; Priority</th>
                          <th className="py-2.5 px-3 w-[18%]">Engineer &amp; Dates</th>
                          <th className="py-2.5 px-3 w-[13%]">
                            <button
                              type="button"
                              onClick={() => handleSort('jobStatus')}
                              className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                            >
                              <span>Job Status</span>
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                          <th className="py-2.5 px-3 w-[9%] text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedJobs.map((job) => {
                          const status = getJobStatusInfo(job, meta.key);
                          const missingMarketing = getMissingMarketingFields(job, marketingRequiredFields);
                          const getVal = (fieldKey) => {
                            const def = marketingRequiredFields.find((f) => f.key === fieldKey) || { key: fieldKey };
                            return extractMarketingFieldValue(job, def);
                          };
                          const jobNo = getVal('jobNo');
                          const panelName = getVal('panelName');
                          const qty = getVal('qty');
                          const clientName = getVal('clientName');
                          const projectName = getVal('projectName');
                          const typeOfPanel = getVal('typeOfPanel');
                          const industry = getVal('typeOfIndustries');
                          const complexity = getVal('complexity');
                          const priority = getVal('priority');
                          const engineer = getVal('responsibleEnggName');
                          const poDate = getVal('poDate');
                          const designDate = getVal('dataGivenToDesign');

                          return (
                            <tr key={job.id} className="hover:bg-slate-50/80 transition-colors align-top">
                              {/* 1. Job & Panel */}
                              <td className="py-2.5 px-3 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-[#C8102E]">
                                    {jobNo || '—'}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${qty ? 'bg-slate-100 text-slate-700' : 'bg-rose-50 text-rose-600'}`}>
                                    Qty: {qty || 'Missing'}
                                  </span>
                                </div>
                                <p className={`text-[11px] truncate mt-0.5 ${panelName ? 'font-medium text-slate-800' : 'font-semibold text-rose-600'}`} title={panelName || 'Missing Panel Name'}>
                                  {panelName || 'Missing Panel Name'}
                                </p>
                              </td>

                              {/* 2. Customer & Project */}
                              <td className="py-2.5 px-3 min-w-0">
                                <p className={`text-[11px] truncate ${clientName ? 'font-semibold text-slate-800' : 'font-semibold text-rose-600'}`} title={clientName || 'Missing Customer'}>
                                  {clientName || 'Missing Customer'}
                                </p>
                                <p className={`text-[11px] truncate mt-0.5 ${projectName ? 'text-slate-600' : 'font-semibold text-rose-600'}`} title={projectName || 'Missing Project'}>
                                  {projectName || 'Missing Project'}
                                </p>
                              </td>

                              {/* 3. Specs & Priority */}
                              <td className="py-2.5 px-3 min-w-0">
                                <p className="text-[11px] truncate text-slate-700" title={`${typeOfPanel || 'Missing'} • ${industry || 'Missing'}`}>
                                  <span className={typeOfPanel ? 'font-medium' : 'font-semibold text-rose-600'}>
                                    {typeOfPanel || 'No Panel Type'}
                                  </span>
                                  <span className="text-slate-400"> · </span>
                                  <span className={industry ? 'text-slate-600' : 'font-semibold text-rose-600'}>
                                    {industry || 'No Industry'}
                                  </span>
                                </p>
                                <div className="flex flex-wrap items-center gap-1 mt-1">
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize ${complexity ? 'bg-slate-100 text-slate-700' : 'bg-rose-50 text-rose-600'}`}>
                                    {complexity || 'No Complexity'}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize ${priority ? 'bg-[#F8FAFC] text-[#C8102E]' : 'bg-rose-50 text-rose-600'}`}>
                                    {priority || 'No Priority'}
                                  </span>
                                </div>
                              </td>

                              {/* 4. Engineer & Dates */}
                              <td className="py-2.5 px-3 min-w-0">
                                <p className={`text-[11px] truncate ${engineer ? 'font-semibold text-slate-800' : 'font-semibold text-rose-600'}`} title={engineer || 'Missing Engineer'}>
                                  {engineer || 'Missing Engineer'}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate mt-0.5" title={`PO: ${poDate || 'Missing'} | Design: ${designDate || 'Missing'}`}>
                                  PO: <span className={poDate ? 'text-slate-700' : 'text-rose-600 font-semibold'}>{poDate ? formatDate(poDate) : 'Missing'}</span>
                                </p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  Design: <span className={designDate ? 'text-slate-700' : 'text-rose-600 font-semibold'}>{designDate ? formatDate(designDate) : 'Missing'}</span>
                                </p>
                              </td>

                              {/* 5. Job Status */}
                              <td className="py-2.5 px-3 min-w-0">
                                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border whitespace-nowrap ${status.badge}`}>
                                  {status.label}
                                </span>
                              </td>

                              {/* 6. Action */}
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/admin/jobs/${job.id}?department=${meta.key}`)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F8FAFC] hover:bg-red-100 text-[#C8102E] font-semibold text-[11px] border border-[#C8102E]/20 transition-colors cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>View</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full min-w-[1040px] text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                          <th className="py-2.5 px-3 whitespace-nowrap">
                            <button type="button" onClick={() => handleSort('jobNo')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800">
                              <span>Job No.</span>
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                          <th className="py-2.5 px-3 whitespace-nowrap">
                            <button type="button" onClick={() => handleSort('clientName')} className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800">
                              <span>Customer</span>
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Project Name</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Panel Name</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Engineer</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Expected Delivery</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {paginatedJobs.map((job) => {
                          const status = getJobStatusInfo(job, meta.key);
                          const due = job.stageDueDate || job.plannedEndAt || job.deliveryDate;
                          return (
                            <tr key={job.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-2.5 px-3 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                                {cleanJobNo(job.jobNo) || '—'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-800 max-w-[150px] truncate" title={job.clientName}>
                                {job.clientName || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-[140px] truncate" title={job.projectName}>
                                {job.projectName || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-[150px] truncate" title={job.panelName}>
                                {job.panelName || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                                {job.responsibleEnggName || 'Unassigned'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                                {formatDate(due)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${status.badge}`}>
                                  {status.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/admin/jobs/${job.id}?department=${meta.key}`)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F8FAFC] hover:bg-red-100 text-[#C8102E] font-semibold text-[11px] border border-[#C8102E]/20 transition-colors cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>View</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                Page <strong className="text-slate-800">{currentPage}</strong> of <strong className="text-slate-800">{totalPages}</strong>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right: Department-Only Activity & Reports (Admin Only) */}
        <aside className="xl:col-span-4 space-y-4 min-w-0">
          {/* Department Activity Log */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
                  <Activity size={14} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">Activity Log</h3>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowActivityModal(true)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C8102E] hover:underline shrink-0 cursor-pointer"
              >
                <span>View All</span>
                <ArrowRight size={12} />
              </button>
            </div>

            {activitiesLoading ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : activities.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No recent {meta.name.toLowerCase()} activity.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {activities.slice(0, 6).map((act, idx) => {
                  const duration = formatLoggedDuration(act);
                  const tsFormatted = formatActivityTimestamp(act.timestamp);
                  const relTime = formatRelativeTime(act.timestamp);

                  return (
                    <li key={act.id || idx} className="py-2 first:pt-1 last:pb-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {act.jobNo && (
                              act.jobId ? (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/admin/jobs/${act.jobId}?department=${encodeURIComponent(meta.key)}`)}
                                  className="text-[11px] font-bold text-[#C8102E] bg-[#F8FAFC] hover:bg-[#E2E2FF] px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                                >
                                  {cleanJobNo(act.jobNo)}
                                </button>
                              ) : (
                                <span className="text-[11px] font-bold text-[#C8102E] bg-[#F8FAFC] px-1.5 py-0.5 rounded">
                                  {cleanJobNo(act.jobNo)}
                                </span>
                              )
                            )}
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {String(act.action || 'Updated').replace(/_/g, ' ')}
                            </span>
                            {duration && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded-full">
                                {duration}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {formatActivitySummary(act)}
                          </p>
                        </div>
                        <div className="text-right shrink-0 whitespace-nowrap mt-0.5">
                          {tsFormatted && (
                            <div className="text-[10px] font-semibold text-slate-600">{tsFormatted}</div>
                          )}
                          {relTime && (
                            <div className="text-[10px] text-slate-400">{relTime}</div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Department Reports & Export (Right Sidebar — Admin / Keval Only) */}
          {showAdminInsights && (
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 space-y-3">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
                  <FileSpreadsheet size={14} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 truncate">{meta.reportsTitle}</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Export <strong className="text-slate-700">{meta.name}</strong> department records in Excel or PDF format.
              </p>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                aria-label="Report Type"
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E]"
              >
                <option value="all">Full Department Report</option>
                <option value="daily">Daily Report</option>
                <option value="monthly">Monthly Report</option>
                <option value="project">Project-wise Report</option>
                <option value="employee">Employee-wise Report</option>
                <option value="pending">Pending Report</option>
                <option value="overdue">Overdue Report</option>
                <option value="completed">Completion Report</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportingExcel}
                  className="h-9 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <FileSpreadsheet size={13} />
                  <span>{exportingExcel ? 'Exporting...' : 'Excel'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  className="h-9 px-3 rounded-lg bg-white hover:bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileText size={13} />
                  <span>PDF</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Department Scoped Overdue Tracking & Delay Reason Submission (5-row preview + View All) */}
      <OverdueMonitoringSection
        isAdmin={false}
        currentUser={user}
        initialFilters={{ department: meta.key }}
        previewMode
        previewLimit={5}
        viewAllPath="/admin/overdue-monitoring"
      />

      {/* Project & Job Status Monitoring Donut Chart & Filtered Table (Keval V Shah / Admin) */}
      {showAdminInsights && (
        <ProjectJobStatusMonitor
          defaultDepartment={meta.key}
          previewMode
          defaultPageSize={5}
          viewAllPath="/admin/project-job-status"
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
    </div>
  );
}
