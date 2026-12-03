import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import {
  Inbox, RefreshCw, CheckCircle2, FileText, Download, ExternalLink, AlertCircle
} from 'lucide-react';
import { cleanJobNo } from '../config/marketingFormConfig';

export default function IncomingJobsPage() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [incomingJobs, setIncomingJobs] = useState([]);
  const [error, setError] = useState('');

  // Return modal state
  const [returnModalJob, setReturnModalJob] = useState(null);
  const [returnReason, setReturnReason] = useState('Missing Technical Information');
  const [returnRemarks, setReturnRemarks] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchIncoming = async () => {
    try {
      setRefreshing(true);
      setError('');
      const res = await api.get('/jobs/incoming/list');
      setIncomingJobs(res.data?.incomingJobs || []);
    } catch (err) {
      console.error('Failed to load incoming jobs:', err);
      setError(err.response?.data?.detail || 'Failed to load incoming jobs.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchIncoming();
  }, []);

  const handleAccept = async (job) => {
    try {
      setActionLoading(true);
      await api.post(`/jobs/${job.jobId}/incoming/accept`, {});
      await fetchIncoming();
    } catch (err) {
      alert('Failed to accept job: ' + (err.response?.data?.detail || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!returnModalJob) return;
    if (!returnRemarks.trim()) {
      alert('Please provide clarification remarks detailing what needs correction.');
      return;
    }
    try {
      setActionLoading(true);
      await api.post(`/jobs/${returnModalJob.jobId}/incoming/return`, {
        reasonCategory: returnReason,
        remarks: returnRemarks.trim()
      });
      setReturnModalJob(null);
      setReturnRemarks('');
      await fetchIncoming();
    } catch (err) {
      alert('Failed to return job: ' + (err.response?.data?.detail || err.message));
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-12">
      {/* Compact Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-4 py-3.5 rounded-xl border border-slate-200/90 shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-blue-50 text-blue-600 shrink-0">
              <Inbox size={15} />
            </span>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
              Incoming Jobs &amp; Tasks
            </h1>
            {!loading && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                {incomingJobs.length} Pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Review transferred jobs for your department. Accept to start work or return for clarification.
          </p>
        </div>

        <button
          onClick={fetchIncoming}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-slate-400">
          <RefreshCw size={24} className="animate-spin mx-auto mb-2.5 text-blue-600" />
          <p className="text-xs font-semibold">Loading incoming jobs...</p>
        </div>
      ) : incomingJobs.length === 0 ? (
        <div className="p-10 sm:p-12 text-center bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-2.5">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
            <Inbox size={22} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">No Incoming Jobs Pending Acceptance</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Your department queue is clear. Transferred jobs from other departments will appear here.
          </p>
          <button
            onClick={() => navigate('/my-tasks')}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0000AA] hover:bg-[#000088] text-white rounded-lg text-xs font-bold transition-colors mt-1 cursor-pointer"
          >
            Go to Active Tasks
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {incomingJobs.map((job) => {
            const handover = job.handover || {};
            const docs = job.documents || [];
            const tasks = job.tasks || [];
            const jobUrl = job.toDepartment
              ? `/jobs/${job.jobId}?department=${encodeURIComponent(job.toDepartment)}`
              : `/jobs/${job.jobId}`;
            const transferDate = handover.handedOverAt
              ? new Date(handover.handedOverAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
              : 'Today';

            return (
              <div
                key={job.jobId}
                className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden transition-colors hover:border-slate-300 flex flex-col"
              >
                {/* 1. Compact Card Header */}
                <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-[#0000AA]">
                        Job {cleanJobNo(job.jobNo)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-200">
                        Pending
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 mt-1 truncate" title={job.panelName || 'Standard Panel'}>
                      {job.panelName || 'Standard Panel'}
                    </h3>
                    <p className="text-xs text-slate-500 truncate mt-0.5" title={`${job.clientName || 'General Client'} • ${job.projectName || '—'}`}>
                      <span className="font-semibold text-slate-700">{job.clientName || 'General Client'}</span>
                      {job.projectName ? ` • ${job.projectName}` : ''}
                    </p>
                  </div>

                  <Link
                    to={jobUrl}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-[#0000AA] bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1.5 rounded-lg transition-colors shrink-0"
                  >
                    <span>View Job</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>

                <div className="p-4 space-y-3">
                  {/* 2. Compact 3-Column Summary Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 px-3 py-2 bg-slate-50 rounded-lg border border-slate-200/70 text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        From
                      </span>
                      <span className="font-semibold text-slate-800 truncate block" title={`${handover.sentBy || 'Marketing'} (${String(handover.fromDepartment || 'marketing').toUpperCase()})`}>
                        {handover.sentBy || 'Marketing'} ({String(handover.fromDepartment || 'marketing').toUpperCase()})
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Engineer
                      </span>
                      <span className="font-semibold text-indigo-700 truncate block" title={job.responsibleEngineer || handover.responsibleEngineer || 'Unassigned'}>
                        {job.responsibleEngineer || handover.responsibleEngineer || 'Unassigned'}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Transfer Date
                      </span>
                      <span className="font-semibold text-slate-800 block">
                        {transferDate}
                      </span>
                    </div>
                  </div>

                  {/* 3. Task Summary */}
                  {tasks.length > 0 ? (
                    <div className="space-y-2">
                      {tasks.map((t, idx) => (
                        <div key={t.id || idx} className="px-3 py-2.5 bg-blue-50/40 rounded-lg border border-blue-100 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-slate-900">
                              {t.taskName}
                            </span>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                              <span>To: <strong className="text-slate-800">{t.assignedUser || 'Team'}</strong></span>
                              <span>•</span>
                              <span>Target: <strong className="text-slate-800">{t.targetDate || '5 Days'}</strong></span>
                              <span>•</span>
                              <span className="font-bold text-blue-700">{t.estimatedEffort || 8}h</span>
                            </div>
                          </div>
                          {t.instructions && (
                            <p className="text-[11px] text-slate-600 line-clamp-2" title={t.instructions}>
                              <strong className="text-slate-700">Note: </strong>
                              {t.instructions}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="px-3 py-2 bg-slate-50 rounded-lg border border-slate-200/70 text-[11px] text-slate-500">
                      Standard departmental task will be created on acceptance.
                    </div>
                  )}

                  {/* Attached Documents (only shown if files exist) */}
                  {docs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {docs.map((doc) => (
                        <a
                          key={doc.id}
                          href={doc.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 transition-colors max-w-full"
                          title={`${doc.originalName} (${doc.fileSizeKb} KB)`}
                        >
                          <FileText size={12} className="text-blue-600 shrink-0" />
                          <span className="truncate max-w-[160px]">{doc.originalName}</span>
                          <Download size={11} className="text-slate-400 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Handover Note (only shown if note exists) */}
                  {handover.note && (
                    <div className="px-3 py-2 bg-amber-50/70 border border-amber-200/70 rounded-lg text-[11px] text-amber-950">
                      <span className="font-bold text-amber-900">Handover Note: </span>
                      <span>"{handover.note}"</span>
                    </div>
                  )}

                  {/* 4. Footer Actions */}
                  <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100 flex-wrap">
                    <button
                      onClick={() => setReturnModalJob(job)}
                      disabled={actionLoading}
                      className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                    >
                      Return
                    </button>

                    <button
                      onClick={() => handleAccept(job)}
                      disabled={actionLoading}
                      className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg shadow-xs transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 size={14} />
                      <span>Accept &amp; Start</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Return for Clarification Modal */}
      {returnModalJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">
                Return Job #{cleanJobNo(returnModalJob.jobNo)} for Clarification
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Explain what information or drawing is missing. The existing task will be preserved as Blocked.
              </p>
            </div>

            <form onSubmit={handleReturnSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Reason Category</label>
                <select
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                >
                  <option value="Missing Customer Drawing">Missing Customer Drawing</option>
                  <option value="Missing Technical Information">Missing Technical Information</option>
                  <option value="Drawing Discrepancy">Drawing Discrepancy</option>
                  <option value="Commercial Conflict">Commercial Conflict</option>
                  <option value="Infeasible Delivery Date">Infeasible Delivery Date</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Clarification Remarks *</label>
                <textarea
                  rows={3}
                  value={returnRemarks}
                  onChange={(e) => setReturnRemarks(e.target.value)}
                  placeholder="Detail exact missing drawings, specifications, or clarifications needed..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 resize-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnModalJob(null)}
                  className="px-4 py-2 border border-slate-200 text-xs font-bold text-slate-600 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all"
                >
                  Confirm Return
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
