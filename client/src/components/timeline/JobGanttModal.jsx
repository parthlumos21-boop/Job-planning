import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, X, ArrowLeft } from 'lucide-react';
import api from '../../services/api';
import JobGanttTimeline from './JobGanttTimeline';

export default function JobGanttModal({ ganttJob, isAdmin = false, onBackToCards, onClose }) {
  const [handoverHistory, setHandoverHistory] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [jobMeta, setJobMeta] = useState(null);

  useEffect(() => {
    if (!ganttJob) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ganttJob, onClose]);

  const loadJobContext = useCallback(async () => {
    const jId = ganttJob?.jobId;
    if (!jId) return;
    const [histRes, wfRes] = await Promise.allSettled([
      api.get(`/jobs/${jId}/handover/history`),
      api.get(`/jobs/${jId}/workflow-state`),
    ]);
    if (histRes.status === 'fulfilled') {
      const h = histRes.value.data?.history || (Array.isArray(histRes.value.data) ? histRes.value.data : []);
      setHandoverHistory(h);
    }
    if (wfRes.status === 'fulfilled') {
      setTasks(Array.isArray(wfRes.value.data?.tasks) ? wfRes.value.data.tasks : []);
      if (wfRes.value.data?.job) setJobMeta(wfRes.value.data.job);
    }
  }, [ganttJob?.jobId]);

  useEffect(() => {
    loadJobContext();
  }, [loadJobContext]);

  if (!ganttJob) return null;

  const detailPath = isAdmin ? `/admin/jobs/${ganttJob.jobId}` : `/jobs/${ganttJob.jobId}`;
  const hasSchedules = Array.isArray(ganttJob.schedules) && ganttJob.schedules.length > 0;
  const assignedUser = jobMeta?.assignedUserName || jobMeta?.planningOwnerName || ganttJob.assignedUser || '—';
  const fromDept = jobMeta?.currentDepartment || ganttJob.currentDepartment || 'Marketing';
  const respEngg = jobMeta?.responsibleEnggName || ganttJob.responsibleEngineer || 'Unassigned';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Gantt Timeline for Job #${ganttJob.jobNo}`}
    >
      <div
        className="w-full max-w-6xl max-h-[90vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50/80">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {ganttJob.projectName || 'Unnamed Project'}
            </h3>
            <p className="text-xs font-medium text-slate-500 truncate">
              Job #{ganttJob.jobNo} · {ganttJob.panelName}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onBackToCards && (
              <button
                type="button"
                onClick={onBackToCards}
                className="h-[30px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowLeft size={12} />
                <span>Back to Cards</span>
              </button>
            )}
            <Link
              to={detailPath}
              className="h-[30px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Open Full Audit</span>
              <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gantt Timeline"
              className="h-[30px] w-[30px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* 5-Column Job Information Strip */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-white grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-xs">
          <div>
            <span className="text-[10px] text-slate-400 block">Job Number</span>
            <span className="font-mono font-bold text-[#C8102E]">{ganttJob.jobNo || '—'}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Job Name</span>
            <span className="font-semibold text-slate-900 truncate block" title={ganttJob.panelName}>{ganttJob.panelName || '—'}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Assigned User</span>
            <span className="font-semibold text-slate-800 truncate block">{assignedUser}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">From Department</span>
            <span className="font-semibold text-slate-800 truncate block capitalize">{fromDept}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">Responsible Engineer</span>
            <span className="font-semibold text-slate-800 truncate block">{respEngg}</span>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto">
          {hasSchedules ? (
            <JobGanttTimeline
              schedules={ganttJob.schedules}
              jobTitle={ganttJob.projectName || `Job #${ganttJob.jobNo}`}
              jobNo={ganttJob.jobNo}
              assignedUser={assignedUser}
              handoverHistory={handoverHistory}
              tasks={tasks}
              onDelaySubmitted={loadJobContext}
            />
          ) : (
            <div className="py-10 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              No department timeline schedules found for this job.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
