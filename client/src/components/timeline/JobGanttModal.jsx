import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import JobGanttTimeline from './JobGanttTimeline';

export default function JobGanttModal({ ganttJob, isAdmin = false, onClose }) {
  useEffect(() => {
    if (!ganttJob) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ganttJob, onClose]);

  if (!ganttJob) return null;

  const detailPath = isAdmin ? `/admin/jobs/${ganttJob.jobId}` : `/jobs/${ganttJob.jobId}`;
  const hasSchedules = Array.isArray(ganttJob.schedules) && ganttJob.schedules.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Gantt Timeline for Job #${ganttJob.jobNo}`}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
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

        {/* Body */}
        <div className="p-4 overflow-y-auto">
          {hasSchedules ? (
            <JobGanttTimeline
              schedules={ganttJob.schedules}
              jobTitle={ganttJob.projectName || `Job #${ganttJob.jobNo}`}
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
