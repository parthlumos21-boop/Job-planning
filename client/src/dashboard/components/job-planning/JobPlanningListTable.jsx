import React, { useMemo, useState } from 'react';
import { Search, Eye, Edit3 } from 'lucide-react';
import { getJobPlanningMeta, getPlanStatusBadgeClass } from './jobPlanningUtils';

const STATUS_FILTERS = ['All', 'Planned', 'In Progress', 'On Hold', 'Completed'];

export default function JobPlanningListTable({ jobs = [], onSelectJob, onViewDetails, onEditPlan }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .map((job) => ({ job, meta: getJobPlanningMeta(job) }))
      .filter(({ meta }) => {
        if (statusFilter !== 'All' && meta.status !== statusFilter) return false;
        if (!q) return true;
        return (
          meta.projectName.toLowerCase().includes(q) ||
          meta.jobName.toLowerCase().includes(q) ||
          meta.jobNo.toLowerCase().includes(q) ||
          meta.assignedEmployee.toLowerCase().includes(q)
        );
      });
  }, [jobs, search, statusFilter]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Job Planning List
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-600">
            {rows.length}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search project, job, employee..."
              className="h-7 pl-7 pr-2.5 w-full sm:w-56 rounded-md border border-slate-200 bg-white text-xs text-slate-800 focus:border-[#0000AA] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#0000AA] text-white border-[#0000AA]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {rows.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">No job plans match your filter.</div>
        ) : (
          rows.map(({ job, meta }) => (
            <div
              key={job.id}
              onClick={() => onSelectJob(job)}
              className="p-3 space-y-1.5 hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0000AA] font-mono">{meta.jobNo}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getPlanStatusBadgeClass(meta.status)}`}>
                  {meta.status}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900">{meta.jobName}</p>
              <p className="text-[11px] text-slate-500">{meta.projectName} · {meta.assignedEmployee}</p>
              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                <span>{meta.plannedStartDate} → {meta.plannedEndDate}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditPlan(job);
                    }}
                    className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-700 font-semibold"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onViewDetails(job);
                    }}
                    className="px-2 py-0.5 rounded bg-[#0000AA] text-white font-semibold"
                  >
                    View
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-hidden">
        <table className="w-full table-fixed text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10.5px]">
              <th className="py-2.5 px-3 w-[16%]">Project Name</th>
              <th className="py-2.5 px-3 w-[17%]">Job Name</th>
              <th className="py-2.5 px-3 w-[10%]">Job No</th>
              <th className="py-2.5 px-3 w-[11%]">Planned Start</th>
              <th className="py-2.5 px-3 w-[13%]">Planned End</th>
              <th className="py-2.5 px-3 w-[13%]">Assigned</th>
              <th className="py-2.5 px-3 w-[10%]">Status</th>
              <th className="py-2.5 px-3 text-right w-[10%]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-xs text-slate-400">
                  No job plans match your filter.
                </td>
              </tr>
            ) : (
              rows.map(({ job, meta }) => (
                <tr
                  key={job.id}
                  onClick={() => onSelectJob(job)}
                  className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <td className="py-2.5 px-3 font-medium text-slate-800 truncate" title={meta.projectName}>
                    {meta.projectName}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900 truncate" title={meta.jobName}>
                    {meta.jobName}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-[#0000AA] font-mono truncate" title={meta.jobNo}>
                    {meta.jobNo}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 truncate">{meta.plannedStartDate}</td>
                  <td className="py-2.5 px-3 text-slate-600 truncate" title={meta.plannedEndDate}>
                    {meta.plannedEndDate}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 truncate" title={meta.assignedEmployee}>
                    {meta.assignedEmployee}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${getPlanStatusBadgeClass(meta.status)}`}>
                      {meta.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditPlan(job);
                        }}
                        title="Edit Plan"
                        className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onViewDetails(job);
                        }}
                        title="View Details"
                        className="p-1 rounded bg-[#0000AA] hover:bg-[#000088] text-white cursor-pointer"
                      >
                        <Eye size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
