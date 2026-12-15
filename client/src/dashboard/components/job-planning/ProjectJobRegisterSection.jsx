import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus, History, Loader2, Briefcase, CheckCircle2,
  Clock, Layers, Sparkles
} from 'lucide-react';
import api from '../../../services/api';
import JobHistoryCards from './JobHistoryCards';

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function getStatusPillClass(status = '', category = '') {
  const s = String(status).toLowerCase();
  if (category === 'dispatched' || s.includes('dispatch') || s.includes('completed')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (category === 'new') {
    return 'bg-rose-50 text-[#C8102E] border-rose-200';
  }
  if (s.includes('progress') || s.includes('active')) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export default function ProjectJobRegisterSection({
  projectName = '',
  refreshKey = 0,
  onAddJob,
  onViewJobHistory
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    if (!projectName) {
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const encoded = encodeURIComponent(projectName.trim());
      const res = await api.get(`/jobs/projects/${encoded}/history`);
      setData(res.data || null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load Project Job Register.');
    } finally {
      setLoading(false);
    }
  }, [projectName]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshKey]);

  if (!projectName) return null;

  const project = data?.project || { name: projectName, clientName: '', status: 'Active' };
  const stats = data?.stats || {
    totalJobs: 0,
    activeJobs: 0,
    dispatchedJobs: 0,
    latestJobNo: null,
    latestAddedAt: null
  };
  const registerJobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const additionHistory = Array.isArray(data?.additionHistory) ? data.additionHistory : [];

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Project Header */}
      <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#C8102E]/10 text-[#C8102E] flex items-center justify-center shrink-0">
            <Briefcase size={16} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Project Job Register
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold border bg-white text-slate-700 border-slate-200">
                {project.status || 'Active'}
              </span>
            </div>
            <p className="text-xs text-slate-600 truncate">
              <span className="font-semibold text-slate-800">{project.name}</span>
              {project.clientName ? ` • ${project.clientName}` : ''}
            </p>
          </div>
        </div>

        {onAddJob && (
          <button
            type="button"
            onClick={() => onAddJob(project.name || projectName)}
            className="h-8 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <Plus size={14} />
            <span>Add Job</span>
          </button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {/* Compact KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Total Jobs</span>
              <Layers size={13} className="text-slate-400" />
            </div>
            <p className="mt-1 text-lg font-bold text-slate-900 leading-none">
              {stats.totalJobs}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>In Progress</span>
              <Clock size={13} className="text-sky-600" />
            </div>
            <p className="mt-1 text-lg font-bold text-slate-900 leading-none">
              {stats.activeJobs}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
              <span>Dispatched / Completed</span>
              <CheckCircle2 size={13} className="text-emerald-600" />
            </div>
            <p className="mt-1 text-lg font-bold text-slate-900 leading-none">
              {stats.dispatchedJobs}
            </p>
          </div>

          <div className="rounded-lg border border-rose-200/70 bg-rose-50/40 px-3 py-2.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#C8102E]">
              <span>Latest Added Job</span>
              <Sparkles size={13} className="text-[#C8102E]" />
            </div>
            <p className="mt-1 text-sm sm:text-base font-bold text-[#C8102E] font-mono truncate leading-tight">
              {stats.latestJobNo ? `#${stats.latestJobNo}` : '-'}
            </p>
            {stats.latestAddedAt && (
              <p className="text-[10.5px] text-slate-500 truncate mt-0.5">
                {formatDateTime(stats.latestAddedAt)}
              </p>
            )}
          </div>
        </div>

        {loading && (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 size={15} className="animate-spin text-[#C8102E]" />
            <span>Loading project job register...</span>
          </div>
        )}

        {!loading && error && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {!loading && !error && (
          <>
            {/* Register Table */}
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  All Jobs in Project ({registerJobs.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Newest additions first • Dispatched jobs remain preserved
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[760px]">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="px-3 py-2">Job Number</th>
                      <th className="px-3 py-2">Panel Name</th>
                      <th className="px-3 py-2 text-center">Qty</th>
                      <th className="px-3 py-2">Responsible Engineer</th>
                      <th className="px-3 py-2">Added By / Date</th>
                      <th className="px-3 py-2">Current Status</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {registerJobs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                          No jobs recorded for this project yet.
                        </td>
                      </tr>
                    ) : (
                      registerJobs.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                            <span>#{row.jobNo}</span>
                            {row.isLatest && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-sans font-bold bg-[#C8102E]/10 text-[#C8102E] border border-[#C8102E]/20">
                                Latest
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-slate-800 font-medium max-w-[220px] truncate" title={row.panelName}>
                            {row.panelName || '-'}
                          </td>
                          <td className="px-3 py-2.5 text-center text-slate-700 font-semibold">
                            {row.qty || '1'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            {row.responsibleEnggName || '-'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <div className="font-medium text-slate-800">{row.addedBy || '-'}</div>
                            <div className="text-[10.5px] text-slate-500 font-mono">
                              {formatDateTime(row.addedAt)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${getStatusPillClass(
                                row.status,
                                row.category
                              )}`}
                            >
                              {row.status}
                            </span>
                            {row.isDispatched && row.dispatchedAt && (
                              <div className="text-[10px] text-slate-500 mt-0.5 font-mono">
                                {formatDateTime(row.dispatchedAt)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onViewJobHistory && onViewJobHistory(row)}
                              className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <History size={12} />
                              <span>View History</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Job History Cards (shared layout with Add Job modal) */}
            {additionHistory.length > 0 && (
              <div className="rounded-lg bg-slate-50/70 border border-slate-200/90 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <History size={12} className="text-[#C8102E]" />
                    <span>Job History</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Total: {additionHistory.length} Job{additionHistory.length === 1 ? '' : 's'}
                  </span>
                </div>
                <JobHistoryCards
                  jobs={additionHistory}
                  columns={3}
                  onViewHistory={onViewJobHistory}
                />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
