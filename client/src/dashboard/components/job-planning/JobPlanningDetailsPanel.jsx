import React from 'react';
import { Eye, Edit3, ClipboardList } from 'lucide-react';
import { getJobPlanningMeta, getPlanStatusBadgeClass } from './jobPlanningUtils';

export default function JobPlanningDetailsPanel({ job, onViewDetails, onEditPlan }) {
  if (!job) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 flex flex-col items-center justify-center text-center min-h-[320px]">
        <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
          <ClipboardList size={20} />
        </div>
        <p className="text-xs font-medium text-slate-500">
          Select a Job from the Project Structure to view planning details.
        </p>
      </div>
    );
  }

  const meta = getJobPlanningMeta(job);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Job Planning Details
        </h2>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getPlanStatusBadgeClass(meta.status)}`}>
          {meta.status}
        </span>
      </div>

      <div className="p-4 space-y-4">
        {/* Selected Job */}
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Selected Job
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 block">Project Name</span>
              <span className="font-semibold text-slate-900">{meta.projectName}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Job Number</span>
              <span className="font-bold text-[#0000AA] font-mono">{meta.jobNo}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Job Name</span>
              <span className="font-semibold text-slate-900">{meta.jobName}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Job Description</span>
              <span className="text-slate-700">{meta.description}</span>
            </div>
          </div>
        </div>

        {/* Planning Information */}
        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Planning Information
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            <div>
              <span className="text-[11px] text-slate-500 block">Planned Start Date</span>
              <span className="font-semibold text-slate-800">{meta.plannedStartDate}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Planned End Date</span>
              <span className="font-semibold text-slate-800">{meta.plannedEndDate}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Assigned Employee / Dept</span>
              <span className="font-semibold text-slate-800 capitalize">
                {meta.assignedEmployee} ({meta.department})
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Priority</span>
              <span className="font-semibold text-slate-800">{meta.priority}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Estimated Duration</span>
              <span className="font-semibold text-slate-800">{meta.estimatedDuration}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Remarks</span>
              <span className="text-slate-700">{meta.remarks}</span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="pt-2 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onViewDetails(job)}
            className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Eye size={12} />
            <span>View Details</span>
          </button>

          <button
            type="button"
            onClick={() => onEditPlan(job)}
            className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Edit3 size={12} />
            <span>Edit Plan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
