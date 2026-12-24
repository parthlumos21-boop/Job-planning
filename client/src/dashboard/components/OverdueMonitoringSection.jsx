import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  ExternalLink,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import api from '../../services/api';
import JobGanttTimeline from '../../components/timeline/JobGanttTimeline';
import JobGanttModal from '../../components/timeline/JobGanttModal';
import DelayEventModal from '../../components/timeline/DelayEventModal';
import Pagination from '../../components/common/Pagination';
import { formatDateDMY } from '../../utils/dateFormat';

const STATUS_BADGE = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Completed Late': 'bg-red-50 text-[#C8102E] border-red-200',
  'On Time': 'bg-blue-50 text-[#2B4FA8] border-blue-200',
  'Due Today': 'bg-amber-50 text-amber-700 border-amber-200',
  Overdue: 'bg-red-50 text-[#C8102E] border-red-200',
  'Pending Deadline': 'bg-slate-100 text-slate-600 border-slate-200',
};

const DEPT_OPTIONS = [
  { value: '', label: 'All Departments' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'design', label: 'Electrical Design' },
  { value: 'mechanical', label: 'Mechanical Design' },
  { value: 'purchase', label: 'Procurement' },
  { value: 'production', label: 'Production & QC & Dispatch' },
  { value: 'qc', label: 'QC' },
  { value: 'dispatch', label: 'Dispatch' },
];

export default function OverdueMonitoringSection({
  isAdmin = false,
  currentUser = null,
  previewMode = false,
  previewLimit = 5,
  viewAllPath = '/admin/overdue-monitoring',
  defaultPageSize = 5,
  pageSizeOptions = [5, 10, 20, 50],
  initialViewMode = 'list',
  initialFilters = null,
  hideHeader = false,
}) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState(initialViewMode === 'gantt' ? 'gantt' : 'list'); // 'list' | 'gantt'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(previewMode ? previewLimit : defaultPageSize);
  const [filters, setFilters] = useState(() => ({
    department: initialFilters?.department || '',
    startDate: initialFilters?.startDate || '',
    endDate: initialFilters?.endDate || '',
  }));
  const [searchQuery, setSearchQuery] = useState(
    initialFilters?.search || initialFilters?.project || initialFilters?.job || initialFilters?.engineer || ''
  );
  const [selectedGanttJob, setSelectedGanttJob] = useState(null);
  const [delayModalItem, setDelayModalItem] = useState(null);
  const [delayReasons, setDelayReasons] = useState([]);
  const [submittingDelay, setSubmittingDelay] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v && String(v).trim()) params[k] = String(v).trim();
      });
      const res = await api.get('/analytics/overdue-summary', { params });
      setData(res.data || null);
    } catch (err) {
      console.error('Failed to load overdue monitoring summary:', err);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filters, searchQuery, viewMode]);

  const openDelayModal = async (item) => {
    try {
      if (!delayReasons.length) {
        const res = await api.get('/planning/delay-reasons');
        setDelayReasons(res.data || []);
      }
    } catch {
      // fallback handled inside DelayEventModal
    }
    setDelayModalItem({
      id: item.scheduleId,
      job_id: item.jobId,
      department: item.department,
      original_target_date: item.originalEndDate,
      overdue_days: item.overdueDays,
    });
  };

  const handleSubmitDelay = async ({
    scheduleId,
    delayReasonId,
    delayReasonCode,
    delayReasonLabel,
    customReason,
    delayDays,
    delayRemarks,
    revisedEndDate,
    correctiveAction,
    responsiblePerson,
  }) => {
    try {
      setSubmittingDelay(true);
      await api.post(`/planning/schedules/${scheduleId}/delay-events`, {
        delay_reason_id: delayReasonId || null,
        delay_reason_code: delayReasonCode || '',
        delay_reason_label: delayReasonLabel || '',
        custom_reason: customReason || '',
        delay_days: delayDays,
        remarks: delayRemarks,
        revised_end_date: revisedEndDate || null,
        corrective_action: correctiveAction || '',
        responsible_person: responsiblePerson,
      });
      setDelayModalItem(null);
      await loadSummary();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to submit delay reason');
    } finally {
      setSubmittingDelay(false);
    }
  };

  const items = useMemo(() => data?.items || [], [data]);
  const ganttJobs = useMemo(() => data?.ganttJobs || [], [data]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    const qNoHash = q.startsWith('#') ? q.slice(1).trim() : q;
    return items.filter((item) => {
      const haystack = [
        item.projectName,
        item.jobNo,
        item.panelName,
        item.department,
        item.departmentLabel,
        item.responsibleEngineer,
        item.originalEndDate,
        formatDateDMY(item.originalEndDate, ''),
        item.revisedEndDate,
        formatDateDMY(item.revisedEndDate, ''),
        item.actualCompletionDate,
        formatDateDMY(item.actualCompletionDate, ''),
        item.overdueStatus,
        item.overdueDays > 0 ? `${item.overdueStatus} (${item.overdueDays}d)` : '',
        item.latestDelayReason,
        item.pendingReason ? 'pending reason' : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q) || (qNoHash && haystack.includes(qNoHash));
    });
  }, [items, searchQuery]);

  const filteredGanttJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ganttJobs;
    const qNoHash = q.startsWith('#') ? q.slice(1).trim() : q;
    return ganttJobs.filter((gj) => {
      const jobFields = [gj.projectName, gj.jobNo, gj.panelName];
      const schedFields = (gj.schedules || []).flatMap((s) => [
        s.department,
        s.responsible_engineer,
        s.responsibleEngineer,
        s.overdue_status,
        s.overdueStatus,
        s.planned_start_date,
        formatDateDMY(s.planned_start_date, ''),
        s.original_target_date,
        formatDateDMY(s.original_target_date, ''),
        s.revised_end_date,
        formatDateDMY(s.revised_end_date, ''),
        s.actual_completion_date,
        formatDateDMY(s.actual_completion_date, ''),
        s.latest_delay_reason,
        s.latestDelayReason,
        s.pending_reason || s.pendingReason ? 'pending reason' : '',
      ]);
      const haystack = [...jobFields, ...schedFields].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(q) || (qNoHash && haystack.includes(qNoHash));
    });
  }, [ganttJobs, searchQuery]);

  const ganttByJobId = useMemo(() => {
    const map = new Map();
    ganttJobs.forEach((gj) => map.set(gj.jobId, gj));
    return map;
  }, [ganttJobs]);

  const openGanttForItem = (item) => {
    const existing = ganttByJobId.get(item.jobId);
    setSelectedGanttJob(
      existing || {
        jobId: item.jobId,
        jobNo: item.jobNo,
        panelName: item.panelName,
        projectName: item.projectName,
        schedules: [],
      }
    );
  };

  const getJobDetailPath = (jobId) => (isAdmin ? `/admin/jobs/${jobId}` : `/jobs/${jobId}`);
  const effectiveViewMode = previewMode ? 'list' : viewMode;
  const activeTotal = effectiveViewMode === 'gantt' ? filteredGanttJobs.length : filteredItems.length;
  const effectivePageSize = previewMode ? previewLimit : pageSize;
  const startIndex = previewMode ? 0 : (currentPage - 1) * effectivePageSize;
  const paginatedItems = filteredItems.slice(startIndex, startIndex + effectivePageSize);
  const paginatedGanttJobs = filteredGanttJobs.slice(startIndex, startIndex + effectivePageSize);

  const handleViewAll = () => {
    const params = new URLSearchParams();
    params.set('view', effectiveViewMode);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    Object.entries(filters).forEach(([k, v]) => {
      if (v && String(v).trim()) params.set(k, String(v).trim());
    });
    const qs = params.toString();
    navigate(qs ? `${viewAllPath}?${qs}` : viewAllPath);
  };

  return (
    <section
      className={`bg-white rounded-xl border border-slate-200 shadow-2xs ${
        previewMode ? 'p-3.5 space-y-3' : 'p-4 space-y-4'
      }`}
    >
      {/* Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 ${
          previewMode ? 'pb-2.5' : 'pb-3'
        }`}
      >
        {!hideHeader ? (
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isAdmin ? 'Overdue Monitoring & Department Timelines' : 'My Deadlines & Overdue Tracking'}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isAdmin
                ? 'Cross-department overdue tracking, revised deadlines, and delay reasons.'
                : 'Track your department deadlines, overdue days, and submit delay reasons.'}
            </p>
          </div>
        ) : (
          <div className="text-xs font-semibold text-slate-500">
            Showing {activeTotal} matching {effectiveViewMode === 'gantt' ? 'job timelines' : 'records'}
          </div>
        )}

        <div className="flex items-center gap-2">
          {!previewMode && (
            <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                  viewMode === 'list' ? 'bg-[#C8102E] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Overdue List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('gantt')}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer transition-colors ${
                  viewMode === 'gantt' ? 'bg-[#C8102E] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gantt Timeline
              </button>
            </div>
          )}

          {previewMode && (
            <>
              {!loading && activeTotal > 0 && (
                <span className="text-[11px] font-medium text-slate-500">
                  Showing {Math.min(previewLimit, activeTotal)} of {activeTotal}
                </span>
              )}
              <button
                type="button"
                onClick={handleViewAll}
                className="h-[30px] px-3 rounded-full border border-[#C8102E]/30 bg-[#C8102E]/5 hover:bg-[#C8102E] text-[#C8102E] hover:text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>View All{!loading ? ` (${activeTotal})` : ''}</span>
                <ArrowRight size={13} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div
        className={`flex flex-wrap items-center gap-2 bg-slate-50/70 rounded-lg border border-slate-200 ${
          previewMode ? 'p-2' : 'p-2.5'
        }`}
      >
        <div className="relative w-full sm:w-[260px] md:w-[280px]">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search project, job #, engineer..."
            className="w-full h-[32px] pl-8 pr-7 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#C8102E]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
        {isAdmin && (
          <select
            value={filters.department}
            onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
            className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
          >
            {DEPT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
          title="From End Date"
          className="h-[32px] px-2 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#C8102E]"
        />
        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
          title="To End Date"
          className="h-[32px] px-2 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#C8102E]"
        />
        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setFilters({ department: '', startDate: '', endDate: '' });
          }}
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
        >
          Reset
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">Loading overdue tracking...</div>
      ) : effectiveViewMode === 'gantt' ? (
        <div className="space-y-4">
          {paginatedGanttJobs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No timeline records match the selected filters.</div>
          ) : (
            paginatedGanttJobs.map((gj) => (
              <div key={gj.jobId} className="space-y-1.5">
                <div className="flex items-start justify-between gap-3 px-2.5 py-2 rounded-lg bg-slate-50/80 border border-slate-200/80">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 truncate">
                      {gj.projectName || 'Unnamed Project'}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      Job #{gj.jobNo} · {gj.panelName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(getJobDetailPath(gj.jobId))}
                    className="shrink-0 mt-0.5 text-[11px] font-semibold text-[#C8102E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Open Full Audit</span>
                    <ExternalLink size={11} />
                  </button>
                </div>
                <JobGanttTimeline
                  schedules={gj.schedules}
                  onSelectSchedule={() => navigate(getJobDetailPath(gj.jobId))}
                />
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600 font-bold">
              <tr>
                <th className="py-2.5 px-3">Project Name</th>
                <th className="py-2.5 px-3">Job No</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Engineer</th>
                <th className="py-2.5 px-3">Original End</th>
                <th className="py-2.5 px-3">Revised End</th>
                <th className="py-2.5 px-3">Actual</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Delay Reason</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-slate-400">
                    No schedules match the current filters.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((item) => {
                  const badgeCls = STATUS_BADGE[item.overdueStatus] || STATUS_BADGE['On Time'];
                  return (
                    <tr
                      key={`${item.scheduleId}-${item.department}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => openGanttForItem(item)}
                          className="text-left cursor-pointer group font-bold text-slate-900 hover:text-[#C8102E]"
                        >
                          {item.projectName || '—'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => openGanttForItem(item)}
                          className="text-left cursor-pointer group"
                        >
                          <div className="font-mono font-bold text-slate-900 group-hover:text-[#C8102E]">
                            #{item.jobNo}
                          </div>
                          {item.panelName && (
                            <div className="text-[11px] text-slate-500">{item.panelName}</div>
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{item.departmentLabel}</td>
                      <td className="py-2.5 px-3 text-slate-600">{item.responsibleEngineer}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {formatDateDMY(item.originalEndDate)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#9E0B22] whitespace-nowrap">
                        {formatDateDMY(item.revisedEndDate)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {formatDateDMY(item.actualCompletionDate)}
                      </td>
                      <td className="py-2.5 px-3">
                        {(() => {
                          const targetRaw = item.revisedEndDate || item.originalEndDate || '';
                          let dynamicDelayDays = 0;
                          if (targetRaw && !String(item.overdueStatus || '').toLowerCase().includes('completed')) {
                            const targetDate = new Date(targetRaw);
                            if (!Number.isNaN(targetDate.getTime())) {
                              const todayStart = new Date();
                              todayStart.setHours(0, 0, 0, 0);
                              targetDate.setHours(0, 0, 0, 0);
                              const diff = Math.floor((todayStart.getTime() - targetDate.getTime()) / 86400000);
                              if (diff > 0) dynamicDelayDays = diff;
                            }
                          }
                          return (
                            <span className={`inline-block px-2 py-0.5 rounded-[3px] border text-[10px] font-bold ${badgeCls}`}>
                              {item.overdueStatus}
                              {dynamicDelayDays > 0 ? ` (${dynamicDelayDays}d)` : ''}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3">
                        {item.pendingReason ? (
                          <span className="inline-block px-2 py-0.5 rounded-[3px] bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                            Pending Reason
                          </span>
                        ) : item.latestDelayReason ? (
                          <span className="text-[11px] text-slate-700 font-medium">{item.latestDelayReason}</span>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDelayModal(item)}
                            className="h-[26px] px-2.5 rounded-[4px] bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquarePlus size={11} />
                            <span>{item.delayEventsCount > 0 ? 'Update' : 'Reason'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openGanttForItem(item)}
                            className={`h-[26px] px-2.5 rounded-[4px] border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                              selectedGanttJob?.jobId === item.jobId
                                ? 'border-[#C8102E] bg-[#C8102E]/10 text-[#C8102E]'
                                : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <CalendarRange size={11} />
                            <span>Gantt Timeline</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination on full page only (preview uses header View All button) */}
      {!loading && activeTotal > 0 && !previewMode && (
        <Pagination
          currentPage={currentPage}
          totalItems={activeTotal}
          pageSize={pageSize}
          pageSizeOptions={pageSizeOptions}
          onPageChange={(page) => setCurrentPage(page)}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setCurrentPage(1);
          }}
        />
      )}

      {/* Per-job Gantt Timeline Modal */}
      <JobGanttModal
        ganttJob={selectedGanttJob}
        isAdmin={isAdmin}
        onClose={() => setSelectedGanttJob(null)}
      />

      {/* Delay Reason Modal */}
      <DelayEventModal
        activeDelayModal={delayModalItem}
        delayReasons={delayReasons}
        jobId={delayModalItem?.job_id}
        currentUser={currentUser}
        onClose={() => setDelayModalItem(null)}
        onSubmit={handleSubmitDelay}
        submitting={submittingDelay}
      />
    </section>
  );
}
