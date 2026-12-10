import React, { useMemo, useState, useEffect } from 'react';
import { Search, Eye, X, Maximize2 } from 'lucide-react';
import { getJobPlanningMeta, getPlanStatusBadgeClass } from './jobPlanningUtils';

export default function JobPlanningListTable({ jobs = [], onSelectJob, onViewDetails }) {
  const [search, setSearch] = useState('');
  const [showAllModal, setShowAllModal] = useState(false);

  useEffect(() => {
    if (!showAllModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowAllModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAllModal]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs
      .map((job) => ({ job, meta: getJobPlanningMeta(job) }))
      .filter(({ meta }) => {
        if (!q) return true;
        return (
          meta.projectName.toLowerCase().includes(q) ||
          meta.jobName.toLowerCase().includes(q) ||
          meta.jobNo.toLowerCase().includes(q) ||
          meta.assignedEmployee.toLowerCase().includes(q)
        );
      });
  }, [jobs, search]);

  const renderFilterControls = () => (
    <div className="flex items-center">
      <div className="relative w-full sm:w-64">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search project, job, employee..."
          className="h-7 pl-7 pr-2.5 w-full rounded-md border border-slate-200 bg-white text-xs text-slate-800 focus:border-[#0000AA] focus:outline-none"
        />
      </div>
    </div>
  );

  const renderCardsGrid = (closeOnView = false) =>
    rows.length === 0 ? (
      <div className="py-8 text-center text-xs text-slate-400">
        No job plans match your filter.
      </div>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 [&>*]:min-w-0">
        {rows.map(({ job, meta }) => (
          <div
            key={job.id}
            onClick={() => {
              onSelectJob(job);
              if (closeOnView) setShowAllModal(false);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-[#0000AA]/40 p-3.5 flex flex-col justify-between gap-2.5 transition-all cursor-pointer"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-[#EEF4FF] text-[#0000AA] text-[11px] font-bold font-mono truncate">
                  #{meta.jobNo}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border shrink-0 ${getPlanStatusBadgeClass(meta.status)}`}>
                  {meta.status}
                </span>
              </div>

              <p className="text-xs font-bold text-slate-900 truncate" title={meta.jobName}>
                {meta.jobName}
              </p>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-0.5">
                <div className="min-w-0">
                  <span className="text-slate-400 block text-[10px]">Project</span>
                  <span className="font-semibold text-slate-700 truncate block" title={meta.projectName}>
                    {meta.projectName}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block text-[10px]">Assigned</span>
                  <span className="font-semibold text-slate-700 truncate block" title={meta.assignedEmployee}>
                    {meta.assignedEmployee}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
              <div className="text-[11px] text-slate-500 min-w-0 truncate">
                <span className="font-medium text-slate-700">{meta.plannedStartDate}</span>
                <span className="mx-1">&rarr;</span>
                <span className="font-medium text-slate-700">{meta.plannedEndDate}</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (closeOnView) setShowAllModal(false);
                  onViewDetails(job);
                }}
                title="View Job Details"
                className="h-7 px-2.5 rounded-md bg-[#0000AA] hover:bg-[#000088] text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Eye size={12} />
                <span>View</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    );

  return (
    <>
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Job Planning List
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-600">
              {rows.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowAllModal(true)}
            className="h-7 px-2.5 rounded-md border border-[#0000AA]/30 bg-[#F0F0FF] hover:bg-[#E4E4FF] text-[#0000AA] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Maximize2 size={11} />
            <span>View All</span>
          </button>
        </div>

        {/* Responsive Card Grid (All Screen Sizes — View Action Only) */}
        <div className="p-3.5">
          {renderCardsGrid(false)}
        </div>
      </div>

      {/* View All Job Plans Pop-Up Modal */}
      {showAllModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All Job Plans"
          onClick={() => setShowAllModal(false)}
          className="fixed inset-0 z-[995] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-4 lg:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900">Job Planning List</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-slate-200 text-slate-600">
                  {rows.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAllModal(false)}
                aria-label="Close"
                className="h-7 px-3 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <X size={12} />
                <span>Close</span>
              </button>
            </div>
            <div className="px-4 py-2.5 bg-white border-b border-slate-100">
              {renderFilterControls()}
            </div>
            <div className="p-3.5 sm:p-4 overflow-y-auto overscroll-contain">
              {renderCardsGrid(true)}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
