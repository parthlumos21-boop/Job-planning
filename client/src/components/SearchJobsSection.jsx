import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, X, RefreshCw, Clock, AlertTriangle, CheckCircle2,
  ArrowRightLeft, ChevronLeft, ChevronRight, Filter, Building2, Eye, Trash2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { cleanJobNo, isMarketingUser } from '../config/marketingFormConfig';
import { TRACKED_DEPARTMENTS, buildJobDetailPath } from '../config/workflowConfig';
import { isAdminUser, isKevalUser } from '../config/authUtils';

const ITEMS_PER_PAGE = 10;

const DEPARTMENT_OPTIONS = [
  { value: 'all', label: 'All Departments' },
  ...TRACKED_DEPARTMENTS.map((d) => ({ value: d.key, label: d.label }))
];

const getUserHandoverEntry = (job, user) => {
  const summary = job?.handoverSummary;
  if (!summary?.hasHandover) return null;

  const userDepts = (user?.departments || []).map((d) => String(d || '').toLowerCase().trim()).filter(Boolean);
  const byDept = summary.completedByDepartment || {};
  for (const d of userDepts) {
    if (byDept[d]) return byDept[d];
  }

  const userName = (user?.name || '').trim().toLowerCase();
  const userUname = (user?.username || '').trim().toLowerCase();
  const latest = summary.latestHandover;
  if (latest) {
    const by = (latest.handedOverBy || '').trim().toLowerCase();
    if (by && (by === userName || by === userUname)) {
      return latest;
    }
    if (userDepts.length === 0) {
      return latest;
    }
  }
  return null;
};

export const computeNextAction = (job, user = null) => {
  const isCompleted =
    (job.lifecycleStatus || '').toLowerCase() === 'completed' ||
    job.actualEndAt !== null ||
    (job.departmentStatus || {}).dispatch === 'completed';
  if (isCompleted) {
    return { label: 'View', badge: 'bg-slate-100 text-slate-600 border-slate-200' };
  }

  const hStatus = (job.handoverStatus || '').toLowerCase();
  const isReturned = hStatus.includes('returned') || Boolean(job.handoverReturnReason);
  if (isReturned) {
    return { label: 'Resolve Clarification', badge: 'bg-rose-50 text-rose-700 border-rose-200' };
  }

  const userHandover = getUserHandoverEntry(job, user);
  if (userHandover) {
    return { label: 'Handover Completed', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }

  const isHandedOver = hStatus.includes('submitted') || hStatus.includes('pending');
  if (isHandedOver) {
    return { label: 'In Review', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  }

  if (job.dataGivenToDesign === 'No' || !job.dataGivenToDesign) {
    const visDepts = (job.visibleToDepartments || []).map(d => String(d).toLowerCase());
    if (visDepts.includes('marketing')) {
      return { label: 'Complete Readiness Check', badge: 'bg-amber-50 text-amber-700 border-amber-200' };
    }
  }

  if (job.hasOpenTask) {
    return { label: 'Complete My Task', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  }

  return { label: 'Handover to Next Department', badge: 'bg-teal-50 text-teal-700 border-teal-200' };
};

const getJobRowMeta = (job, user = null) => {
  const isCompleted =
    (job.lifecycleStatus || '').toLowerCase() === 'completed' ||
    job.actualEndAt !== null ||
    (job.departmentStatus || {}).dispatch === 'completed';

  const hStatus = (job.handoverStatus || '').toLowerCase();
  const isHandedOver = hStatus.includes('submitted') || hStatus.includes('pending');
  const isReturned = hStatus.includes('returned') || Boolean(job.handoverReturnReason);
  const userHandover = getUserHandoverEntry(job, user);

  const expDate = job.stageDueDate || job.plannedEndAt || job.deliveryDate;
  let isOverdue = false;
  if (!isCompleted && !userHandover && expDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(expDate);
    if (!isNaN(d.getTime()) && d < today) isOverdue = true;
  }

  const formattedExpDate = job.deliveryDate || (job.stageDueDate ? job.stageDueDate.slice(0, 10) : '') || job.plannedEndAt || '—';
  const designEngs = Array.isArray(job.engineers?.design)
    ? job.engineers.design.filter(Boolean).join(', ')
    : (typeof job.engineers?.design === 'string' ? job.engineers.design : '');
  const latestToDept = String(job.handoverSummary?.latestHandover?.toDepartment || job.currentDepartment || '').toLowerCase();
  const designEnggName =
    designEngs ||
    (latestToDept === 'design'
      ? (job.handoverSummary?.latestHandover?.responsibleEngineer || job.targetAssignedUserName || '')
      : '');
  const isDesignTarget =
    latestToDept === 'design' ||
    hStatus.includes('design') ||
    Boolean(designEngs) ||
    Boolean((job.departmentStatus || {}).design && (job.departmentStatus || {}).design !== 'pending' && (job.departmentStatus || {}).design !== 'not_started');
  const isPendingAcceptance =
    String(job.currentWorkflowStatus || '').toLowerCase() === 'pending acceptance' ||
    (isHandedOver && !hStatus.includes('accepted'));
  const isDesignApproved =
    isDesignTarget &&
    !isPendingAcceptance &&
    (hStatus.includes('accepted') ||
      ['in_progress', 'completed', 'done'].includes(String((job.departmentStatus || {}).design || '').toLowerCase()) ||
      String(job.currentWorkflowStatus || '').toLowerCase() === 'in progress');

  const handoverToName =
    designEnggName ||
    job.handoverSummary?.latestHandover?.responsibleEngineer ||
    job.targetAssignedUserName ||
    '';

  const statusPill = isCompleted
    ? { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 }
    : isReturned
    ? { label: 'Returned', cls: 'bg-amber-100 text-amber-800', Icon: AlertTriangle }
    : handoverToName && (isDesignTarget || isHandedOver || userHandover)
    ? {
        label: `Handover to ${handoverToName}`,
        cls: isDesignApproved || userHandover
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-amber-100 text-amber-800',
        Icon: isDesignApproved || userHandover ? CheckCircle2 : ArrowRightLeft,
      }
    : userHandover
    ? { label: 'Handover Completed', cls: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 }
    : isOverdue
    ? { label: 'Overdue', cls: 'bg-rose-100 text-rose-800', Icon: AlertTriangle }
    : isHandedOver
    ? { label: 'In Review', cls: 'bg-indigo-100 text-indigo-800', Icon: ArrowRightLeft }
    : { label: 'In Progress', cls: 'bg-red-100 text-red-800', Icon: Clock };

  const designApprovedBy = isDesignApproved
    ? (job.handoverSummary?.latestHandover?.acceptedBy || designEnggName || '')
    : '';
  const latestFromDept = String(job.handoverSummary?.latestHandover?.fromDepartment || '').toLowerCase();
  const handoverStatusOption = String(
    job.clientStatus ||
    (latestFromDept && job.fields?.[latestFromDept]?.handoverStatus) ||
    job.fields?.marketing?.handoverStatus ||
    job.allDepartmentsData?.marketing?.handoverStatus ||
    ''
  ).trim();
  const handoverStatusBy = String(
    (latestFromDept && job.fields?.[latestFromDept]?.handoverStatusBy) ||
    job.fields?.marketing?.handoverStatusBy ||
    job.allDepartmentsData?.marketing?.handoverStatusBy ||
    (handoverStatusOption.toLowerCase() === 'approved' ? designApprovedBy : '') ||
    userHandover?.handedOverBy ||
    ''
  ).trim();
  const handoverStatusActorLabel = handoverStatusOption
    ? (handoverStatusBy ? `${handoverStatusOption} by ${handoverStatusBy}` : handoverStatusOption)
    : '';

  return {
    formattedExpDate,
    statusPill,
    userHandover,
    designEnggName,
    designApprovedBy,
    isDesignTarget,
    isPendingAcceptance,
    handoverStatusOption,
    handoverStatusActorLabel
  };
};

export default function SearchJobsSection({
  jobs = [],
  loading = false,
  onRefresh,
  isAdmin = false,
  selectedDept = 'all',
  onDeptChange,
  userDeptName = '',
  searchQuery = '',
  onSearchChange
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canDeleteJobs = isKevalUser(user);
  const canUseAdminRoute = isAdminUser(user);
  const isStrictMarketing = isMarketingUser(user) && !canUseAdminRoute;
  const userDeptsLower = (user?.departments || []).map((d) => String(d || '').toLowerCase().trim());
  const userIdentityTokens = [user?.name, user?.username]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);

  const canUserApproveJob = (job, isPendingAcceptance) => {
    if (!isPendingAcceptance) return false;
    if (canUseAdminRoute) return true;
    const curDept = String(job.currentDepartment || '').toLowerCase().trim();
    const fromDept = String(job.handoverSummary?.latestHandover?.fromDepartment || '').toLowerCase().trim();
    if ((curDept && userDeptsLower.includes(curDept)) || (fromDept && userDeptsLower.includes(fromDept))) {
      return true;
    }
    const targetNames = [
      ...(Array.isArray(job.engineers?.[curDept]) ? job.engineers[curDept] : []),
      job.handoverSummary?.latestHandover?.responsibleEngineer,
      job.handoverSummary?.latestHandover?.handedOverBy,
      job.targetAssignedUserName,
      job.responsibleEnggName,
    ]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
    return targetNames.some((n) => userIdentityTokens.includes(n));
  };

  const [approvingJobId, setApprovingJobId] = useState(null);
  const handleApproveHandover = async (e, job) => {
    e.stopPropagation();
    const targetId = job?.id ?? job?.externalId;
    if (!targetId) return;
    setApprovingJobId(targetId);
    try {
      await api.post(`/jobs/${targetId}/incoming/accept`, {});
      if (onRefresh) {
        await onRefresh();
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to approve handover.');
    } finally {
      setApprovingJobId(null);
    }
  };

  const openJob = (e, job) => {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const targetId = job?.id ?? job?.externalId;
    if (!targetId) return;
    navigate(buildJobDetailPath(job, { isAdmin: canUseAdminRoute, preferredDept: isStrictMarketing ? 'marketing' : selectedDept }));
  };
  const [deletingJobId, setDeletingJobId] = useState(null);

  const handleDeleteJob = async (e, job) => {
    e.stopPropagation();
    const label = cleanJobNo(job.jobNo || job.id);
    if (!window.confirm(`Delete Job ${label}? This will permanently remove the job and its records from the database.`)) {
      return;
    }
    setDeletingJobId(job.id);
    try {
      await api.delete(`/jobs/${job.id}`);
      if (onRefresh) {
        await onRefresh();
      } else {
        window.location.reload();
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete job.');
    } finally {
      setDeletingJobId(null);
    }
  };

  const [inputVal, setInputVal] = useState(searchQuery || '');
  const [currentPage, setCurrentPage] = useState(1);

  // Debounced search sync to parent
  useEffect(() => {
    const timer = setTimeout(() => {
      if (onSearchChange) {
        onSearchChange(inputVal);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [inputVal, onSearchChange]);

  // Keep local input in sync if parent resets search
  useEffect(() => {
    setInputVal(searchQuery || '');
  }, [searchQuery]);

  // Reset to page 1 whenever input or dept changes
  useEffect(() => {
    setCurrentPage(1);
  }, [inputVal, selectedDept]);

  // Pagination (Strictly 10 records per page)
  const totalPages = Math.max(1, Math.ceil(jobs.length / ITEMS_PER_PAGE));
  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return jobs.slice(start, start + ITEMS_PER_PAGE);
  }, [jobs, currentPage]);

  const handleClear = () => {
    setInputVal('');
    if (onSearchChange) {
      onSearchChange('');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-3.5">
      
      {/* 1. TOP HEADER & SEARCH BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold text-slate-900 tracking-tight">
            Jobs Register
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/15">
            {jobs.length}
          </span>
        </div>

        {/* Search Input & Compact Department Filter */}
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-[#F8FAFC] border border-[#C8102E]/20 rounded-full text-[11.5px] font-medium text-slate-800 shrink-0">
              <Filter size={12} className="text-[#C8102E] shrink-0" />
              <select
                value={selectedDept}
                onChange={(e) => onDeptChange && onDeptChange(e.target.value)}
                className="bg-transparent text-[11.5px] font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
              >
                {DEPARTMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-white text-slate-800">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            userDeptName && (
              <div className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-[#F8FAFC] text-[#C8102E] rounded-full text-[11.5px] font-semibold border border-[#C8102E]/20 shrink-0">
                <Building2 size={12} />
                <span>{userDeptName}</span>
              </div>
            )
          )}

          {/* Compact Global Search Input */}
          <div className="relative flex-1 sm:flex-initial w-full sm:w-56">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search jobs, customer..."
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              className="w-full pl-8 pr-7 h-8 bg-slate-50 border border-slate-200/90 rounded-full text-[11.5px] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] transition-all font-medium text-slate-800 placeholder-slate-400"
            />
            {inputVal && (
              <button
                onClick={handleClear}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                title="Clear Search"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {inputVal && (
        <div className="flex items-center justify-between pb-1">
          <span className="text-xs text-slate-500 font-medium">
            Showing results matching: <strong className="text-[#C8102E] font-bold">"{inputVal}"</strong>
          </span>
          <span className="text-xs text-slate-400">
            Found <strong>{jobs.length}</strong> matching records
          </span>
        </div>
      )}

      {/* 2. STRICTLY READ-ONLY RESULTS TABLE (EXACT 9 COLUMNS) */}
      <div className="border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-slate-400 text-sm">
            <RefreshCw size={26} className="animate-spin mx-auto mb-2 text-[#C8102E]" />
            Loading job records...
          </div>
        ) : jobs.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#C8102E]/5 text-[#C8102E] flex items-center justify-center mx-auto mb-3">
              <Search size={22} />
            </div>
            <p className="text-sm font-bold text-slate-800">
              No jobs found. Try searching by Job Number, Project Name, Customer, Panel Name or Engineer.
            </p>
            {inputVal && (
              <button
                onClick={handleClear}
                className="mt-4 px-4 py-2 bg-[#C8102E]/5 text-[#C8102E] hover:bg-[#C8102E]/15 rounded-[7px] text-xs font-bold transition-all cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Phone & Tablet Card View (< lg) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 lg:hidden">
              {paginatedJobs.map((job) => {
                const { formattedExpDate, statusPill, userHandover, designEnggName, designApprovedBy, isDesignTarget, isPendingAcceptance, handoverStatusActorLabel } = getJobRowMeta(job, user);
                const StatusIcon = statusPill.Icon;

                return (
                  <div
                    key={job.id}
                    onClick={(e) => openJob(e, job)}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 hover:border-[#C8102E]/50 shadow-2xs transition-all cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-sm font-black text-[#C8102E]">
                          {cleanJobNo(job.jobNo)}
                        </span>
                        <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={job.projectName}>
                          {job.projectName || '—'}
                        </p>
                      </div>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${statusPill.cls}`}>
                        <StatusIcon size={10} /> {statusPill.label}
                      </span>
                    </div>
                    {userHandover && (
                      <p className="text-[10.5px] font-medium text-emerald-700 truncate">
                        By {userHandover.handedOverBy} ({userHandover.fromDepartment} &rarr; {userHandover.toDepartment})
                      </p>
                    )}

                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-slate-100 text-[11px]">
                      <div className="min-w-0">
                        <span className="text-slate-400 block">Customer</span>
                        <span className="font-semibold text-slate-800 truncate block">{job.clientName || 'General Client'}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-slate-400 block">Panel</span>
                        <span className="font-semibold text-slate-800 truncate block">{job.panelName || 'Standard Panel'}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-slate-400 block">Engineer</span>
                        <span className="font-medium text-slate-700 truncate block">
                          {job.createdBy || job.creator || job.responsibleEnggName || 'Not Assigned'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-slate-400 block">Expected Date</span>
                        <span className="font-semibold text-slate-800 truncate block">{formattedExpDate}</span>
                      </div>
                      <div className="min-w-0 col-span-2">
                        <span className="text-slate-400 block">Electrical Design</span>
                        <span className="font-semibold text-slate-800 truncate block">
                          {designEnggName || designApprovedBy || '—'}
                        </span>
                      </div>
                      <div className="min-w-0 col-span-2">
                        <span className="text-slate-400 block">Client Status</span>
                        <span className="font-semibold text-indigo-700 truncate block">
                          {handoverStatusActorLabel || '—'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => openJob(e, job)}
                          className="px-2.5 py-1 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye size={11} />
                          <span>View</span>
                        </button>
                        {canDeleteJobs && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteJob(e, job)}
                            disabled={deletingJobId === job.id}
                            className="p-1.5 rounded-md bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-all cursor-pointer disabled:opacity-50"
                            title="Delete Job"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (lg+) */}
            <div className="hidden lg:block overflow-x-hidden">
              <table className="w-full table-fixed text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 px-2 w-[8%]">Job No</th>
                    <th className="py-2.5 px-2 w-[11%]">Project Name</th>
                    <th className="py-2.5 px-2 w-[11%]">Customer</th>
                    <th className="py-2.5 px-2 w-[12%]">Panel Name</th>
                    <th className="py-2.5 px-2 w-[11%]">Engineer</th>
                    <th className="py-2.5 px-2 w-[8%]">Exp. Date</th>
                    <th className="py-2.5 px-2 w-[10%]">Electrical Design</th>
                    <th className="py-2.5 px-2 w-[9%]">Client Status</th>
                    <th className="py-2.5 px-2 w-[10%]">Handover Status</th>
                    <th className="py-2.5 px-2 text-right w-[10%]">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedJobs.map((job) => {
                    const { formattedExpDate, statusPill, userHandover, designEnggName, designApprovedBy, isPendingAcceptance, handoverStatusActorLabel } = getJobRowMeta(job, user);
                    const StatusIcon = statusPill.Icon;
                    const canApprove = canUserApproveJob(job, isPendingAcceptance);

                    return (
                      <tr
                        key={job.id}
                        onClick={(e) => openJob(e, job)}
                        className="hover:bg-red-50/40 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-2 font-black text-[#C8102E] hover:text-[#9E0B22] text-xs truncate overflow-hidden" title={cleanJobNo(job.jobNo)}>
                          {cleanJobNo(job.jobNo)}
                        </td>
                        <td className="py-2.5 px-2 text-slate-700 truncate overflow-hidden" title={job.projectName}>
                          {job.projectName || '—'}
                        </td>
                        <td className="py-2.5 px-2 font-bold text-slate-900 truncate overflow-hidden" title={job.clientName}>
                          {job.clientName || 'General Client'}
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-slate-800 truncate overflow-hidden" title={job.panelName}>
                          {job.panelName || 'Standard Panel'}
                        </td>
                        <td className="py-2.5 px-2 text-slate-700 font-medium truncate overflow-hidden" title={job.createdBy || job.creator || job.responsibleEnggName || 'Not Assigned'}>
                          {job.createdBy || job.creator || job.responsibleEnggName ? (
                            <span className="inline-flex items-center gap-1 max-w-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C8102E] shrink-0"></span>
                              <span className="truncate">{job.createdBy || job.creator || job.responsibleEnggName}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Not Assigned</span>
                          )}
                          {(job.createdBy || job.creator) &&
                            job.responsibleEnggName &&
                            String(job.responsibleEnggName).trim().toLowerCase() !== String(job.createdBy || job.creator).trim().toLowerCase() && (
                              <span className="block text-[9.5px] font-medium text-slate-500 truncate mt-0.5" title={`Resp: ${job.responsibleEnggName}`}>
                                Resp: {job.responsibleEnggName}
                              </span>
                            )}
                        </td>
                        <td className="py-2.5 px-2 text-slate-900 font-bold truncate overflow-hidden" title={formattedExpDate}>
                          {formattedExpDate}
                        </td>
                        <td className="py-2.5 px-2 text-slate-700 font-medium truncate overflow-hidden" title={designEnggName || designApprovedBy || '—'}>
                          {designEnggName || designApprovedBy ? (
                            <span className="block font-semibold text-slate-800 truncate">
                              {designEnggName || designApprovedBy}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 overflow-hidden">
                          {handoverStatusActorLabel ? (
                            <span className="inline-block max-w-full truncate px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200" title={handoverStatusActorLabel}>
                              {handoverStatusActorLabel}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 overflow-hidden">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black max-w-full truncate ${statusPill.cls}`}>
                            <StatusIcon size={11} className="shrink-0" />
                            <span className="truncate">{statusPill.label}</span>
                          </span>
                          {designApprovedBy && (
                            <span className="block text-[9.5px] font-semibold text-emerald-700 truncate mt-0.5" title={`Design Approved by ${designApprovedBy}`}>
                              Approved by {designApprovedBy}
                            </span>
                          )}
                          {userHandover && (
                            <span className="block text-[9.5px] font-medium text-slate-500 truncate mt-0.5" title={`Handover by ${userHandover.handedOverBy} (${userHandover.fromDepartment} → ${userHandover.toDepartment})`}>
                              By {userHandover.handedOverBy}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap relative z-10">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canApprove && (
                              <button
                                type="button"
                                onClick={(e) => handleApproveHandover(e, job)}
                                disabled={approvingJobId === (job.id ?? job.externalId)}
                                className="px-2 py-1 rounded-[7px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-all text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                title="Approve / Accept Handover"
                              >
                                <CheckCircle2 size={11} />
                                <span>Approve</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => openJob(e, job)}
                              className="px-3 py-1 rounded-[7px] bg-[#C8102E] hover:bg-[#9E0B22] text-white font-bold transition-all text-xs shadow-2xs hover:shadow-xs inline-flex items-center gap-1 cursor-pointer"
                              title="View Full Job Detail"
                            >
                              <Eye size={12} />
                              <span>View</span>
                            </button>
                            {canDeleteJobs && (
                              <button
                                type="button"
                                onClick={(e) => handleDeleteJob(e, job)}
                                disabled={deletingJobId === job.id}
                                className="p-1.5 rounded-[7px] bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-all cursor-pointer disabled:opacity-50"
                                title="Delete Job"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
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

      {/* 3. STRICT 10-RECORD PAGINATION CONTROLS */}
      {jobs.length > 0 && (
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-slate-500 font-medium">
            Showing <span className="font-bold text-slate-800">{(currentPage - 1) * ITEMS_PER_PAGE + 1}</span> to{' '}
            <span className="font-bold text-slate-800">{Math.min(currentPage * ITEMS_PER_PAGE, jobs.length)}</span> of{' '}
            <span className="font-bold text-slate-800">{jobs.length}</span> entries (Page {currentPage} of {totalPages})
          </div>

          <div className="flex items-center gap-1 self-center sm:self-auto">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold flex items-center gap-1 transition-all cursor-pointer"
            >
              <ChevronLeft size={14} />
              Previous
            </button>

            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => {
                  if (totalPages <= 7) return true;
                  if (p === 1 || p === totalPages) return true;
                  if (Math.abs(p - currentPage) <= 1) return true;
                  return false;
                })
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showEllipsis = prev && p - prev > 1;
                  return (
                    <React.Fragment key={p}>
                      {showEllipsis && (
                        <span className="px-1 text-slate-400 font-bold">...</span>
                      )}
                      <button
                        onClick={() => setCurrentPage(p)}
                        className={`w-7 h-7 rounded-[7px] font-black transition-all cursor-pointer ${
                          currentPage === p
                            ? 'bg-[#C8102E] text-white shadow-xs'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {p}
                      </button>
                    </React.Fragment>
                  );
                })}
            </div>

            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-2.5 py-1.5 rounded-[7px] border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-bold flex items-center gap-1 transition-all cursor-pointer"
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
