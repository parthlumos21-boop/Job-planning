import React from 'react';
import { Calendar, User, History } from 'lucide-react';

function formatDateShort(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function getStatusPillClass(status = '', category = '') {
  const s = String(status).toLowerCase();
  if (category === 'dispatched' || s.includes('dispatch') || s.includes('completed')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s.includes('progress') || s.includes('active')) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export default function JobHistoryCards({
  jobs = [],
  columns = 2,
  onViewHistory,
  maxHeightClass = ''
}) {
  if (!jobs || jobs.length === 0) {
    return (
      <div className="py-4 px-3.5 text-center text-xs text-slate-500 bg-white rounded-md border border-dashed border-slate-200">
        No jobs recorded yet.
      </div>
    );
  }

  const gridClass =
    columns === 3
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
      : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';

  return (
    <div className={`${maxHeightClass ? `${maxHeightClass} overflow-y-auto pr-0.5` : ''}`}>
      <div className={gridClass}>
        {jobs.map((job) => {
          const isLatest = Boolean(job.isLatest);
          const isDispatched =
            job.category === 'dispatched' || Boolean(job.isDispatched);
          const cardBorder = isLatest
            ? 'border-[#C8102E]/30 bg-rose-50/20'
            : isDispatched
              ? 'border-emerald-200/80 bg-emerald-50/15'
              : 'border-slate-200 bg-white';

          return (
            <div
              key={job.jobNo || job.id}
              className={`rounded-lg border p-3 space-y-1.5 transition-colors hover:border-slate-300 ${cardBorder}`}
            >
              {/* Row 1: Job No + Latest + Status */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-xs font-bold text-slate-900 truncate">
                    #{job.jobNo}
                  </span>
                  {isLatest && (
                    <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-[#C8102E]/10 text-[#C8102E] border border-[#C8102E]/20 shrink-0">
                      Latest
                    </span>
                  )}
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${getStatusPillClass(
                    job.status,
                    job.category
                  )}`}
                >
                  {job.status || 'Active'}
                </span>
              </div>

              {/* Row 2: Panel Name & Qty */}
              <div className="text-xs text-slate-700 flex items-center justify-between gap-2">
                <span className="font-medium truncate" title={job.panelName || '-'}>
                  {job.panelName || '-'}
                </span>
                <span className="text-[11px] text-slate-500 shrink-0">
                  Qty: <strong className="text-slate-800">{job.qty || '1'}</strong>
                </span>
              </div>

              {/* Row 3: Responsible Engineer */}
              <div className="flex items-center gap-1.5 text-[11px] text-slate-600 min-w-0">
                <User size={11} className="text-slate-400 shrink-0" />
                <span className="truncate" title={job.responsibleEnggName || '-'}>
                  {job.responsibleEnggName || '-'}
                </span>
              </div>

              {/* Row 4: Date Added (+ optional View History action) */}
              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
                  <Calendar size={11} className="text-slate-400 shrink-0" />
                  {formatDateShort(job.addedAt)}
                </span>
                {onViewHistory && (
                  <button
                    type="button"
                    onClick={() => onViewHistory(job)}
                    className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#C8102E] hover:text-[#9E0B22] cursor-pointer shrink-0"
                  >
                    <History size={11} />
                    <span>View History</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
