import { Fragment, useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import { Search, RefreshCw, X } from 'lucide-react';
import { cleanJobNo } from '../config/marketingFormConfig';
import Pagination from '../components/common/Pagination';

// Preserved export for LiveActivityWidget.jsx and DepartmentDashboard.jsx
export const normalizeDepartment = (deptStr) => {
  const s = String(deptStr || '').trim().toLowerCase();
  if (!s) return 'planning';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  if (s.includes('market')) return 'marketing';
  if (s.includes('plan')) return 'planning';
  return s;
};

// Granular department normalizer for Live Activity badges & filters
function normalizeActivityDept(deptStr) {
  const s = String(deptStr || '').trim().toLowerCase();
  if (!s) return 'planning';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('qc') || s.includes('quality')) return 'qc';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod')) return 'production';
  if (s.includes('market')) return 'marketing';
  if (s.includes('plan')) return 'planning';
  return s;
}

const DEPT_LABELS = {
  marketing: 'Marketing',
  design: 'Design – Electrical',
  mechanical: 'Design – Mechanical',
  purchase: 'Purchase',
  planning: 'Planning',
  production: 'Production',
  qc: 'QC',
  dispatch: 'Dispatch'
};

const DEPARTMENT_OPTIONS = [
  { value: 'all', label: 'All Departments' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'design', label: 'Design – Electrical' },
  { value: 'mechanical', label: 'Design – Mechanical' },
  { value: 'purchase', label: 'Purchase' },
  { value: 'planning', label: 'Planning' },
  { value: 'production', label: 'Production' },
  { value: 'qc', label: 'QC' },
  { value: 'dispatch', label: 'Dispatch' }
];

const ACTIVITY_TYPE_OPTIONS = [
  { value: 'all', label: 'All Activities' },
  { value: 'JOB_CREATED', label: 'Job Created' },
  { value: 'JOB_UPDATED', label: 'Job Updated' },
  { value: 'FIELD_UPDATED', label: 'Field Updated' },
  { value: 'JOB_HANDED_OVER', label: 'Job Handed Over' },
  { value: 'JOB_ACCEPTED', label: 'Job Accepted' },
  { value: 'JOB_RETURNED', label: 'Job Returned' },
  { value: 'JOB_COMPLETED', label: 'Job Completed' },
  { value: 'JOB_RELEASED', label: 'Job Released' }
];

const ACTION_TITLE_MAP = {
  JOB_CREATED: 'Job Created',
  JOB_UPDATED: 'Job Updated',
  FIELD_UPDATED: 'Field Updated',
  JOB_HANDED_OVER: 'Job Handed Over',
  JOB_ACCEPTED: 'Job Accepted',
  HANDOVER_ACCEPTED: 'Job Accepted',
  JOB_RETURNED: 'Job Returned',
  CLARIFICATION_REQUESTED: 'Job Returned',
  JOB_COMPLETED: 'Job Completed',
  PLANNING_COMPLETED: 'Job Completed',
  JOB_RELEASED: 'Job Released',
  JOB_RELEASED_TO_NEXT_DEPARTMENT: 'Job Released'
};

function matchesActivityType(rawAction, selectedType) {
  if (selectedType === 'all') return true;
  const act = String(rawAction || '').toUpperCase();
  if (act === selectedType) return true;
  if (selectedType === 'JOB_ACCEPTED' && act.includes('ACCEPT')) return true;
  if (selectedType === 'JOB_RETURNED' && (act.includes('RETURN') || act.includes('CLARIFICATION'))) return true;
  if (selectedType === 'JOB_COMPLETED' && act.includes('COMPLET')) return true;
  if (selectedType === 'JOB_RELEASED' && act.includes('RELEASE')) return true;
  if (selectedType === 'JOB_HANDED_OVER' && act.includes('HAND')) return true;
  if (selectedType === 'JOB_UPDATED' && (act.includes('UPDATE') && act !== 'FIELD_UPDATED')) return true;
  return false;
}

function formatActivityTitle(deptLabel, rawAction) {
  const key = String(rawAction || '').toUpperCase();
  const mapped = ACTION_TITLE_MAP[key] || String(rawAction || 'Activity')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return `${deptLabel} – ${mapped}`;
}

function formatLocalTimestamp(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '—';

  const timePart = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  const datePart = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  return `${datePart} · ${timePart}`;
}

function toLocalDateInputValue(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildActivityDescription(act, deptLabelsMap) {
  const actionKey = String(act.action || '').toUpperCase();
  const nv = act.newValue && typeof act.newValue === 'object' ? act.newValue : {};
  const fromKey = normalizeActivityDept(act.department);
  const fromLabel = deptLabelsMap[fromKey] || String(act.department || 'Planning');

  if (actionKey === 'FIELD_UPDATED' && nv.field) {
    const val = nv.value !== undefined && nv.value !== null && String(nv.value).trim() !== '' ? nv.value : '—';
    return `${nv.field}: ${val}`;
  }

  if (actionKey.includes('HAND') || actionKey.includes('RETURN') || actionKey.includes('ACCEPT')) {
    const senderName = String(nv.senderName || act.performedBy || act.performed_by || act.updated_by || '').trim();
    const receiverName = String(nv.receiverName || nv.responsible_engg || nv.responsibleEngineer || '').trim();
    const toRaw = nv.toDepartment || nv.to_department || act.toDepartment;
    const toKey = toRaw ? normalizeActivityDept(toRaw) : '';
    const toLabel = toKey ? (deptLabelsMap[toKey] || toRaw) : '';
    const fromOptLabel = nv.fromDepartment ? (deptLabelsMap[normalizeActivityDept(nv.fromDepartment)] || nv.fromDepartment) : fromLabel;

    if (actionKey.includes('ACCEPT')) {
      const approver = String(nv.acceptedBy || senderName).trim();
      const handedOverBy = String(nv.handedOverBy || '').trim();
      const leftActor = handedOverBy ? `${handedOverBy} (${fromOptLabel})` : fromOptLabel;
      const rightTarget = receiverName
        ? (toLabel ? `${receiverName} (${toLabel})` : receiverName)
        : toLabel;
      const flowPart = rightTarget ? `Handover: ${leftActor} → ${rightTarget}` : '';
      return [`Approved by ${approver}`, flowPart].filter(Boolean).join(' · ');
    }

    const leftSide = senderName ? `${senderName} (${fromOptLabel})` : fromOptLabel;
    const rightSide = receiverName
      ? (toLabel ? `${receiverName} (${toLabel})` : receiverName)
      : toLabel;
    const arrowLine = rightSide ? `${leftSide} → ${rightSide}` : '';
    const handoverOpt = String(nv.handoverStatus || '').trim();
    const handoverOptBy = String(nv.handoverStatusBy || senderName || '').trim();
    const handoverOptLabel = handoverOpt
      ? (handoverOpt.toLowerCase() === 'approved' && handoverOptBy
          ? `Approved by ${handoverOptBy}`
          : handoverOptBy
            ? `${handoverOpt} by ${handoverOptBy}`
            : handoverOpt)
      : '';
    const note = String(act.notes || nv.remarks || nv.note || '').trim();
    const isGenericNote = note === 'Job successfully handed over to the responsible engineer.';
    return [arrowLine, handoverOptLabel, !isGenericNote ? note : ''].filter(Boolean).join(' · ');
  }

  if (actionKey === 'COMMENT' || actionKey === 'CLARIFICATION_COMMENT') {
    const senderName = String(act.senderName || nv.senderName || act.performedBy || act.updated_by || 'User').trim();
    const receiverName = String(act.receiverName || nv.receiverName || '').trim();
    const vis = String(act.visibility || nv.visibility || 'public').toLowerCase() === 'private' ? 'Private' : 'Public';
    const msg = String(act.notes || nv.message || nv.note || '').trim();
    const routePart = receiverName ? `${senderName} → ${receiverName}` : senderName;
    return `${routePart} [${vis}]${msg ? `: ${msg}` : ''}`;
  }

  return String(act.notes || nv.note || nv.explanation || '').trim();
}

function renderStyledDescription(description) {
  if (!description) return null;
  const parts = String(description).split(' · ');
  return parts.map((seg, idx) => {
    const trimmed = seg.trim();
    let content = seg;
    if (/^approved\s+by\b/i.test(trimmed) || /^approved$/i.test(trimmed)) {
      content = <span className="font-bold text-emerald-700">{seg}</span>;
    } else if (/^submitted\s+by\b/i.test(trimmed) || /^submitted$/i.test(trimmed)) {
      content = <span className="font-bold text-slate-900">{seg}</span>;
    } else if (/^(n\/?a)(\s+by\s+.+)?$/i.test(trimmed)) {
      content = <span className="font-bold text-black">{seg}</span>;
    }
    return (
      <Fragment key={idx}>
        {idx > 0 ? ' · ' : ''}
        {content}
      </Fragment>
    );
  });
}

const getTimelineDotBorder = (deptKey) => {
  if (deptKey === 'marketing') return 'border-[#C8102E]';
  if (deptKey === 'mechanical') return 'border-[#2B4FA8]';
  if (deptKey === 'design') return 'border-[#18A058]';
  return 'border-slate-400';
};

export default function LiveActivityDashboard() {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const [activities, setActivities] = useState([]);
  const [deptLabelsMap, setDeptLabelsMap] = useState(DEPT_LABELS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedDept, setSelectedDept] = useState('all');
  const [selectedType, setSelectedType] = useState('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [sseConnected, setSseConnected] = useState(false);
  const [expandedIds, setExpandedIds] = useState({});
  const [viewMode, setViewMode] = useState('list');
  const effectiveViewMode = isAdmin ? viewMode : 'timeline';
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const fetchData = async () => {
    try {
      setRefreshing(true);
      const [actsRes, deptsRes] = await Promise.allSettled([
        api.get('/jobs/activities/all?limit=500'),
        api.get('/departments')
      ]);
      if (actsRes.status === 'fulfilled') {
        setActivities(actsRes.value.data?.activities || []);
      }
      if (deptsRes.status === 'fulfilled' && Array.isArray(deptsRes.value.data)) {
        const dynamicMap = { ...DEPT_LABELS };
        deptsRes.value.data.forEach((d) => {
          if (d?.key && d?.name) {
            dynamicMap[normalizeActivityDept(d.key)] = d.name;
          }
        });
        setDeptLabelsMap(dynamicMap);
      }
    } catch (err) {
      console.error('Failed to fetch activity logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();

    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onopen = () => setSseConnected(true);
        eventSource.onmessage = () => fetchData();
        eventSource.onerror = () => setSseConnected(false);
      } catch {
        setSseConnected(false);
      }
    }

    const interval = setInterval(fetchData, 15000);
    return () => {
      if (eventSource) eventSource.close();
      clearInterval(interval);
    };
  }, []);

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...activities]
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .filter((act) => {
        const nv = act.newValue && typeof act.newValue === 'object' ? act.newValue : {};
        if (
          selectedDept !== 'all' &&
          normalizeActivityDept(act.department) !== selectedDept &&
          normalizeActivityDept(nv.toDepartment || nv.to_department || act.toDepartment) !== selectedDept
        ) {
          return false;
        }
        if (!matchesActivityType(act.action, selectedType)) {
          return false;
        }
        if (selectedDate && toLocalDateInputValue(act.timestamp) !== selectedDate) {
          return false;
        }
        if (q) {
          const who = String(act.performedBy || act.performed_by || act.updated_by || '').toLowerCase();
          const jobNo = cleanJobNo(act.jobNo || '').toLowerCase();
          const notesStr = String(act.notes || '').toLowerCase();
          const match =
            jobNo.includes(q) ||
            String(act.jobNo || '').toLowerCase().includes(q) ||
            String(act.panelName || '').toLowerCase().includes(q) ||
            String(act.clientName || '').toLowerCase().includes(q) ||
            who.includes(q) ||
            String(act.action || '').toLowerCase().includes(q) ||
            notesStr.includes(q);
          if (!match) return false;
        }
        return true;
      });
  }, [activities, selectedDept, selectedType, selectedDate, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedDept, selectedType, selectedDate, search, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredActivities.length / Math.max(1, pageSize)));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedActivities = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredActivities.slice(start, start + pageSize);
  }, [filteredActivities, safePage, pageSize]);

  const stats = useMemo(() => {
    const activeDepts = new Set();
    const contributors = new Set();

    activities.forEach((a) => {
      if (a.department) activeDepts.add(normalizeActivityDept(a.department));
      const p = String(a.performedBy || a.performed_by || a.updated_by || '').trim();
      if (p && p.toLowerCase() !== 'system') contributors.add(p.toLowerCase());
    });

    return {
      totalEvents: activities.length,
      activeDepartments: activeDepts.size,
      activeContributors: contributors.size
    };
  }, [activities]);

  const toggleExpand = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="w-full space-y-3.5 pb-12 overflow-x-hidden">
      {/* 1. Compact Header */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
        <div className="min-w-0">
          <h1 className="text-base font-bold text-slate-900 tracking-tight">
            Live Activity &amp; Logs
          </h1>
          <p className="text-xs text-slate-500">
            {isAdmin ? 'Department activity monitoring' : 'My project & job activity'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <div
              role="group"
              aria-label="View mode"
              className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('timeline')}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  viewMode === 'timeline'
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-white text-slate-600 hover:text-slate-900'
                }`}
              >
                Timeline
              </button>
            </div>
          )}
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
            <span className={`w-2 h-2 rounded-full ${sseConnected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
            <span>{sseConnected ? 'Live' : 'Syncing'}</span>
          </span>
          <button
            type="button"
            onClick={fetchData}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
            title="Refresh activity logs"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin text-[#C8102E]' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. Three Compact Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Events</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5">{stats.totalEvents}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Active Departments</div>
          <div className="text-xl font-bold text-[#C8102E] mt-0.5">{stats.activeDepartments}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Active Contributors</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5">{stats.activeContributors}</div>
        </div>
      </div>

      {/* 3. Compact Responsive Filter Row */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job #, job name, company, or user..."
            className="w-full pl-8 pr-7 h-8.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-[#C8102E] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 md:flex md:items-center shrink-0">
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            aria-label="Filter by Department"
            className="h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none cursor-pointer"
          >
            {DEPARTMENT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            aria-label="Filter by Activity Type"
            className="h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none cursor-pointer"
          >
            {ACTIVITY_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Filter by Date"
              className="w-full h-8.5 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:bg-white focus:border-[#C8102E] focus:outline-none"
            />
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate('')}
                className="h-8.5 px-2 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 text-xs cursor-pointer"
                title="Clear date filter"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Simple Compact Activity Feed (List or Timeline) + Pagination */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className={effectiveViewMode === 'list' ? 'divide-y divide-slate-100' : 'py-1'}>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading activity logs...</div>
          ) : paginatedActivities.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No activity logs match the selected filters.</div>
          ) : (
            paginatedActivities.map((act, idx) => {
              const rowId = act.id || idx;
              const deptKey = normalizeActivityDept(act.department);
              const deptLabel = deptLabelsMap[deptKey] || String(act.department || 'Planning');
              const title = formatActivityTitle(deptLabel, act.action);
              const timeLabel = formatLocalTimestamp(act.timestamp);
              const jobNoClean = cleanJobNo(act.jobNo || '') || String(act.jobId || '');
              const jobName = act.panelName || 'Untitled Job';
              const company = act.clientName || '';
              const who = act.performedBy || act.performed_by || act.updated_by || 'System';
              const description = buildActivityDescription(act, deptLabelsMap);
              const isLongDesc = description.length > 130;
              const isExpanded = Boolean(expandedIds[rowId]);
              const isFirst = idx === 0;
              const isLast = idx === paginatedActivities.length - 1;

              const eventContent = (
                <>
                  {/* Row 1: Department Badge + Timestamp */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/80 truncate">
                      {deptLabel}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                      {timeLabel}
                    </span>
                  </div>

                  {/* Row 2: Activity Title */}
                  <div className="text-[13px] font-semibold text-slate-900 leading-snug">
                    {title}
                  </div>

                  {/* Row 3: Job Name · Company Name */}
                  <div className="text-xs text-slate-700 truncate">
                    {jobName}{company ? ` · ${company}` : ''}
                  </div>

                  {/* Row 4: Job # · User Name */}
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                    <Link
                      to={isAdmin ? `/admin/jobs/${act.jobId}` : `/jobs/${act.jobId}`}
                      className="font-semibold text-[#C8102E] hover:underline"
                    >
                      Job #{jobNoClean}
                    </Link>
                    <span>·</span>
                    <span className="text-slate-700 font-medium">{who}</span>
                  </div>

                  {/* Row 5: Short Activity Description (only if present) */}
                  {description && (
                    <div className="pt-0.5 text-xs text-slate-600">
                      <p className={isLongDesc && !isExpanded ? 'line-clamp-2' : 'whitespace-pre-wrap break-words'}>
                        {renderStyledDescription(description)}
                      </p>
                      {isLongDesc && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(rowId)}
                          className="text-[11px] font-semibold text-[#C8102E] hover:underline mt-0.5 cursor-pointer"
                        >
                          {isExpanded ? 'Show Less' : 'View Details'}
                        </button>
                      )}
                    </div>
                  )}
                </>
              );

              if (effectiveViewMode === 'timeline') {
                return (
                  <div key={rowId} className="relative pr-4 pl-4 py-3">
                    {!isFirst && (
                      <span
                        aria-hidden="true"
                        className="absolute left-[21px] top-0 h-[21px] w-[2px] bg-slate-200"
                      />
                    )}
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className="absolute left-[21px] top-[21px] bottom-0 w-[2px] bg-slate-200"
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={`absolute left-[16px] top-[15px] w-3 h-3 rounded-full bg-white border-[3px] z-10 ${getTimelineDotBorder(deptKey)}`}
                    />
                    <div className="pl-[34px] space-y-1">
                      {eventContent}
                    </div>
                  </div>
                );
              }

              return (
                <div key={rowId} className="px-4 py-3 hover:bg-slate-50/60 transition-colors space-y-1">
                  {eventContent}
                </div>
              );
            })
          )}
        </div>

        {!loading && filteredActivities.length > 0 && (
          <Pagination
            currentPage={safePage}
            totalItems={filteredActivities.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setCurrentPage(1);
            }}
          />
        )}
      </div>
    </div>
  );
}
