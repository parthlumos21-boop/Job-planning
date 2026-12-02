import React from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase, Layers, User, Calendar, ArrowRight, AlertCircle
} from 'lucide-react';
import { cleanJobNo } from '../../../config/marketingFormConfig';
import { DEPT_LABELS, DEPT_ACCENT_BORDERS } from './myTasksConstants';

export default function MyTaskCard({ task, todayStr, onOpenUpdateModal }) {
  const isCompleted =
    (task.status || '').toLowerCase() === 'completed' || Number(task.progress || 0) >= 100;
  const isOverdue = !isCompleted && task.targetDate && task.targetDate < todayStr;
  const remainingEffort = Math.max(
    0,
    Math.round((Number(task.estimatedEffort || 0) - Number(task.actualEffort || 0)) * 10) / 10
  );
  const progressPct = Math.min(100, Math.max(0, Number(task.progress || 0)));
  const accentBorder = DEPT_ACCENT_BORDERS[task.department] || 'border-l-[#0000AA]';

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 p-4 hover:border-[#0000AA]/60 hover:shadow-sm transition-all flex flex-col justify-between border-l-4 ${accentBorder}`}
    >
      <div className="space-y-2">
        {/* Card Header: Job No, Task Name & Status */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              to={`/jobs/${task.jobId}`}
              className="font-mono text-sm font-black text-blue-700 hover:text-blue-900 hover:underline"
              title="Open Job Details"
            >
              {cleanJobNo(task.jobNo)}
            </Link>
            <p className="text-xs font-bold text-slate-800 line-clamp-1 mt-0.5" title={task.taskName}>
              {task.taskName}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                isCompleted
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : task.status === 'Blocked'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              {task.status}
            </span>
            {isOverdue && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-600">
                <AlertCircle size={10} />
                Overdue
              </span>
            )}
          </div>
        </div>

        {/* Client, Panel & Assignment Details (Matched to /search-jobs) */}
        <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600 truncate">
            <Briefcase size={12} className="text-slate-400 shrink-0" />
            <span className="font-semibold text-slate-900 truncate" title={task.clientName}>
              {task.clientName || 'General Client'}
            </span>
            {task.projectName && (
              <span className="text-slate-400 truncate">• {task.projectName}</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-slate-600 truncate">
            <Layers size={12} className="text-slate-400 shrink-0" />
            <span className="truncate" title={task.panelName}>
              {task.panelName || 'Standard Panel'}
            </span>
            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded shrink-0 ml-auto">
              {DEPT_LABELS[task.department] || task.department}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-600 truncate">
            <User size={12} className="text-blue-600 shrink-0" />
            <span className="truncate">{task.assignedUser || 'Unassigned'}</span>
            {task.sentBy && (
              <span className="text-[10px] text-indigo-600 font-semibold truncate ml-auto">
                From: {task.sentBy}
              </span>
            )}
          </div>
        </div>

        {/* Compact Effort & Progress Strip */}
        <div className="pt-2 border-t border-slate-100 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
            <span>
              Est: <strong className="text-slate-800">{task.estimatedEffort || 0}h</strong>
              <span className="text-slate-300 mx-1">•</span>
              Act: <strong className="text-blue-700">{task.actualEffort || 0}h</strong>
            </span>
            <span className="text-amber-700 font-bold">Rem: {remainingEffort}h</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isCompleted ? 'bg-emerald-500' : 'bg-[#0000AA]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card Footer: Target Date & Actions */}
      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
          <Calendar size={11} className="shrink-0 text-slate-400" />
          <span>{task.targetDate || '—'}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {!isCompleted ? (
            <>
              <button
                type="button"
                onClick={() => onOpenUpdateModal(task, false)}
                className="px-2 py-1 rounded-lg border border-blue-200 hover:bg-blue-50 text-[11px] font-bold text-[#0000AA] transition-all cursor-pointer"
              >
                Update
              </button>
              <button
                type="button"
                onClick={() => onOpenUpdateModal(task, true)}
                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-bold text-white transition-all cursor-pointer"
              >
                Complete
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onOpenUpdateModal(task, false)}
              className="px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-600 transition-all cursor-pointer"
            >
              Edit Log
            </button>
          )}

          <Link
            to={`/jobs/${task.jobId}`}
            className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900 ml-1"
            title="Open Job Details"
          >
            <span>View</span>
            <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );
}
