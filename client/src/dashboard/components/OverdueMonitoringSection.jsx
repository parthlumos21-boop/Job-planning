import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  ExternalLink,
  MessageSquarePlus,
} from 'lucide-react';
import api from '../../services/api';
import JobGanttTimeline from '../../components/timeline/JobGanttTimeline';
import ActiveJobTimelineDrawer from '../../components/timeline/ActiveJobTimelineDrawer';
import DelayEventModal from '../../components/timeline/DelayEventModal';
import Pagination from '../../components/common/Pagination';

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
  { value: 'production', label: 'Production' },
  { value: 'qc', label: 'QC' },
  { value: 'dispatch', label: 'Dispatch' },
];

export default function OverdueMonitoringSection({ isAdmin = false, currentUser = null }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'gantt'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [filters, setFilters] = useState({
    project: '',
    job: '',
    department: '',
    engineer: '',
    startDate: '',
    endDate: '',
  });
  const [drawerJobId, setDrawerJobId] = useState(null);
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
  }, [filters, viewMode]);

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

  const kpis = data?.kpis || {
    totalJobs: 0,
    onTimeJobs: 0,
    dueTodayJobs: 0,
    overdueJobs: 0,
    pendingDelayReasons: 0,
  };
  const items = data?.items || [];
  const ganttJobs = data?.ganttJobs || [];
  const activeTotal = viewMode === 'gantt' ? ganttJobs.length : items.length;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedItems = items.slice(startIndex, startIndex + pageSize);
  const paginatedGanttJobs = ganttJobs.slice(startIndex, startIndex + pageSize);

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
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
      </div>

      {/* 4 Compact Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">
              {isAdmin ? 'Total Jobs' : 'My Active Jobs'}
            </p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">{kpis.totalJobs}</p>
          </div>
          <Clock size={18} className="text-[#2B4FA8]" />
        </div>

        <div className="p-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">
              {isAdmin ? 'On Time Jobs' : 'Due Today'}
            </p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">
              {isAdmin ? kpis.onTimeJobs : kpis.dueTodayJobs}
            </p>
          </div>
          <CheckCircle2 size={18} className="text-[#18A058]" />
        </div>

        <div className="p-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Overdue Jobs</p>
            <p className="text-lg font-bold text-[#C8102E] mt-0.5">{kpis.overdueJobs}</p>
          </div>
          <AlertTriangle size={18} className="text-[#C8102E]" />
        </div>

        <div className="p-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-slate-500">Pending Delay Reasons</p>
            <p className="text-lg font-bold text-amber-600 mt-0.5">{kpis.pendingDelayReasons}</p>
          </div>
          <FileWarning size={18} className="text-amber-500" />
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center bg-slate-50/70 p-2.5 rounded-lg border border-slate-200">
        <input
          type="text"
          value={filters.project}
          onChange={(e) => setFilters((f) => ({ ...f, project: e.target.value }))}
          placeholder="Filter Project..."
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
        />
        <input
          type="text"
          value={filters.job}
          onChange={(e) => setFilters((f) => ({ ...f, job: e.target.value }))}
          placeholder="Filter Job # / Panel..."
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
        />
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
          type="text"
          value={filters.engineer}
          onChange={(e) => setFilters((f) => ({ ...f, engineer: e.target.value }))}
          placeholder="Filter Engineer..."
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
        />
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
          title="From End Date"
          className="h-[32px] px-2 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#C8102E]"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={filters.endDate}
            onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
            title="To End Date"
            className="flex-1 h-[32px] px-2 rounded-[5px] border border-slate-300 bg-white text-xs text-slate-700 focus:outline-none focus:border-[#C8102E]"
          />
          <button
            type="button"
            onClick={() =>
              setFilters({ project: '', job: '', department: '', engineer: '', startDate: '', endDate: '' })
            }
            className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-600 cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-400">Loading overdue tracking...</div>
      ) : viewMode === 'gantt' ? (
        <div className="space-y-3">
          {paginatedGanttJobs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No timeline records match the selected filters.</div>
          ) : (
            paginatedGanttJobs.map((gj) => (
              <div key={gj.jobId} className="space-y-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-slate-800">
                    #{gj.jobNo} · {gj.panelName} ({gj.projectName})
                  </span>
                  <button
                    type="button"
                    onClick={() => setDrawerJobId(gj.jobId)}
                    className="text-[11px] font-semibold text-[#C8102E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Open Full Audit</span>
                    <ExternalLink size={11} />
                  </button>
                </div>
                <JobGanttTimeline
                  schedules={gj.schedules}
                  onSelectSchedule={() => setDrawerJobId(gj.jobId)}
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
                <th className="py-2.5 px-3">Job / Project</th>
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
                  <td colSpan="9" className="py-8 text-center text-slate-400">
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
                          onClick={() => setDrawerJobId(item.jobId)}
                          className="text-left cursor-pointer group"
                        >
                          <div className="font-bold text-slate-900 group-hover:text-[#C8102E]">
                            #{item.jobNo} · {item.panelName}
                          </div>
                          <div className="text-[11px] text-slate-500">{item.projectName}</div>
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-800">{item.departmentLabel}</td>
                      <td className="py-2.5 px-3 text-slate-600">{item.responsibleEngineer}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">{item.originalEndDate || '—'}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-[#9E0B22]">
                        {item.revisedEndDate || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                        {item.actualCompletionDate || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-block px-2 py-0.5 rounded-[3px] border text-[10px] font-bold ${badgeCls}`}>
                          {item.overdueStatus}
                          {item.overdueDays > 0 ? ` (${item.overdueDays}d)` : ''}
                        </span>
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
                            onClick={() => setDrawerJobId(item.jobId)}
                            className="h-[26px] px-2 rounded-[4px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Timeline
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

      {/* Pagination (5 records per page by default) */}
      {!loading && activeTotal > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={activeTotal}
          pageSize={pageSize}
          pageSizeOptions={[5, 10, 20, 50]}
          onPageChange={(page) => setCurrentPage(page)}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setCurrentPage(1);
          }}
        />
      )}

      {/* Drawer for full job timeline & audit trail */}
      <ActiveJobTimelineDrawer
        jobId={drawerJobId}
        isOpen={Boolean(drawerJobId)}
        onClose={() => setDrawerJobId(null)}
        isAdmin={isAdmin}
        onTimelineUpdated={loadSummary}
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
