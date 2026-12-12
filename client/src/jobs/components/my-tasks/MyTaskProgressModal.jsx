import React from 'react';
import { cleanJobNo } from '../../../config/marketingFormConfig';

export default function MyTaskProgressModal({
  activeTask,
  onClose,
  onSubmit,
  modalError,
  sessionHoursInput,
  setSessionHoursInput,
  statusInput,
  setStatusInput,
  progressInput,
  setProgressInput,
  blockedReasonInput,
  setBlockedReasonInput,
  remarksInput,
  setRemarksInput,
  modalSubmitting
}) {
  if (!activeTask) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider">
              Update My Task &amp; Log Work Session
            </div>
            <h3 className="text-base font-black text-slate-900 tracking-tight mt-0.5">
              {activeTask.taskName}
            </h3>
            <p className="text-xs text-slate-500">
              Job #{cleanJobNo(activeTask.jobNo)} • {activeTask.clientName || 'General Client'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition-colors"
          >
            ✕
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-6 space-y-4">
          {modalError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold">
              {modalError}
            </div>
          )}

          {/* Effort & Session Time Breakdown */}
          <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/70 text-center">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Estimated</span>
              <span className="text-sm font-black text-slate-800">{activeTask.estimatedEffort || 0}h</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Logged</span>
              <span className="text-sm font-black text-[#C8102E]">{activeTask.actualEffort || 0}h</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Remaining</span>
              <span className="text-sm font-black text-amber-600">
                {Math.max(0, Number(activeTask.estimatedEffort || 0) - Number(activeTask.actualEffort || 0))}h
              </span>
            </div>
          </div>

          {/* Session Hours Worked */}
          <div>
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
              Hours Worked in this Work Session
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              placeholder="e.g. 2.5 (adds to total logged time)"
              value={sessionHoursInput}
              onChange={(e) => setSessionHoursInput(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <span className="text-[11px] text-slate-400 mt-1 block">
              Each session entry is recorded permanently in the work history audit trail.
            </span>
          </div>

          {/* Task Status */}
          <div>
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
              Task Status
            </label>
            <select
              value={statusInput}
              onChange={(e) => {
                const st = e.target.value;
                setStatusInput(st);
                if (st === 'Completed' && progressInput < 100) setProgressInput(100);
              }}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              <option value="In Progress">In Progress</option>
              <option value="Blocked">Blocked / Delay</option>
              <option value="Completed">Completed</option>
            </select>
          </div>

          {/* Blocker Reason (if Blocked) */}
          {statusInput === 'Blocked' && (
            <div className="animate-in fade-in duration-150">
              <label className="text-xs font-bold text-rose-700 uppercase tracking-wider block mb-1">
                Blocker or Delay Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={2}
                value={blockedReasonInput}
                onChange={(e) => setBlockedReasonInput(e.target.value)}
                placeholder="Describe what is blocking this task (e.g. Waiting for client approval, missing drawing input)..."
                className="w-full px-3.5 py-2 bg-rose-50/50 border border-rose-300 rounded-xl text-xs font-medium text-slate-800 resize-none outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
            </div>
          )}

          {/* Work Remarks / Notes */}
          <div>
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block mb-1">
              Work Update Remarks
            </label>
            <textarea
              rows={2}
              value={remarksInput}
              onChange={(e) => setRemarksInput(e.target.value)}
              placeholder="Summary of work completed in this session..."
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 resize-none outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Modal Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={modalSubmitting}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={modalSubmitting}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all disabled:opacity-50"
            >
              {modalSubmitting ? 'Saving...' : 'Save Work Progress'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
