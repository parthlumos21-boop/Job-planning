import React from 'react';

export default function JobResponsibilitySection({ job, readinessCount, totalChecks = 6 }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            1. Submitter
          </span>
          <span className="text-xs font-bold text-slate-800 mt-1 block">Responsible Engineer</span>
          <span className="text-xs text-[#0000AA] font-semibold">
            {job.responsibleEnggName || 'Unassigned'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            2. Verification
          </span>
          <span className="text-xs font-bold text-slate-800 mt-1 block">Verification Gate</span>
          <span className="text-xs text-emerald-700 font-semibold">
            {readinessCount}/{totalChecks} Criteria Ready
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F0F0FF] border border-[#0000AA]/20">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0000AA]/70 block">
            3. Planning Lead
          </span>
          <span className="text-xs font-bold text-slate-900 mt-1 block">Planning Owner</span>
          <span className="text-xs text-[#0000AA] font-semibold">
            {job.planningOwnerName || 'Unassigned'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            4. Forward To
          </span>
          <span className="text-xs font-bold text-slate-800 mt-1 block">Target Department</span>
          <span className="text-xs text-slate-700 font-semibold">
            {job.targetDepartment || '—'}
          </span>
        </div>
      </div>

      {job.planningOwnerName && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
          <h4 className="font-bold text-slate-800">Current Assignment Record</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
            <div>
              <span className="text-slate-400 block">Reason Category:</span>
              <span className="font-semibold text-slate-800">
                {job.assignmentReasonCategory || 'Standard Assignment'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Assigned On:</span>
              <span className="font-semibold text-slate-800">
                {job.stageStartedAt ? new Date(job.stageStartedAt).toLocaleString() : '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Target Due Date:</span>
              <span className="font-semibold text-slate-800">
                {job.stageDueDate ? new Date(job.stageDueDate).toLocaleDateString() : '—'}
              </span>
            </div>
          </div>
          {job.assignmentExplanation && (
            <div className="pt-2 border-t border-slate-200">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">
                Mandatory Explanation:
              </span>
              <p className="italic text-slate-700 mt-0.5">{job.assignmentExplanation}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
