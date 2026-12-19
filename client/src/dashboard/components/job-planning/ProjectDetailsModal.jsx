import React, { useState, useEffect } from 'react';
import { X, Folder, Briefcase } from 'lucide-react';
import { getFormattedJobNo, getJobName, deriveJobPlanStatus, getPlanStatusBadgeClass } from './jobPlanningUtils';

function DetailField({ label, value }) {
  const display = value !== undefined && value !== null && String(value).trim() !== '' ? String(value).trim() : '-';
  return (
    <div className="min-w-0 overflow-hidden bg-white rounded-md border border-slate-200/70 px-2.5 py-1.5">
      <span className="text-[10px] font-medium text-slate-500 block leading-tight">{label}</span>
      <span className="text-[11.5px] font-semibold text-slate-900 break-words mt-0.5 block leading-snug">{display}</span>
    </div>
  );
}

export default function ProjectDetailsModal({
  isOpen,
  onClose,
  project = null,
  projectJobs = [],
  priorityInfo = null,
}) {
  const [selectedJobId, setSelectedJobId] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    if (projectJobs.length > 0) {
      setSelectedJobId(projectJobs[0].id);
    } else {
      setSelectedJobId(null);
    }
  }, [isOpen, project?.name, projectJobs]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !project) return null;

  const activeJob =
    projectJobs.find((j) => String(j.id) === String(selectedJobId)) || projectJobs[0] || null;
  const mkt = activeJob?.fields?.marketing || activeJob?.allDepartmentsData?.marketing || {};

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Project Details: ${project.name}`}
      onClick={onClose}
      className="fixed inset-0 z-[999] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#F1F5F9] text-[#C8102E] flex items-center justify-center shrink-0">
              <Folder size={15} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Project Details: {project.name}
              </h2>
              <p className="text-[11px] text-slate-500">
                {projectJobs.length} Associated Job{projectJobs.length === 1 ? '' : 's'} &bull; {project.status || 'Active'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="h-7 px-3 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <X size={12} />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-4 space-y-3 overflow-y-auto overscroll-contain">
          {/* 1. Project Master Summary */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                Project Master Information
              </h3>
              {(priorityInfo?.priorities?.length > 0 || priorityInfo?.basis) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(priorityInfo?.priorities || []).map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded-full bg-red-50 border border-[#C8102E]/30 text-[#C8102E] text-[10px] font-bold"
                    >
                      {p}
                    </span>
                  ))}
                  {priorityInfo?.basis && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
                      {priorityInfo.basis}
                    </span>
                  )}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 [&>*]:min-w-0">
              <DetailField label="Project Name" value={project.name} />
              <DetailField label="Project Status" value={project.status || 'Active'} />
              <DetailField label="Project Start Date" value={project.startDate} />
              <DetailField label="Project End Date" value={project.endDate} />
              <div className="sm:col-span-2 lg:col-span-1">
                <DetailField label="Project Description" value={project.description} />
              </div>
            </div>
          </div>

          {/* 2. Associated Jobs Switcher */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Briefcase size={13} className="text-[#C8102E]" />
                <h3 className="text-xs font-bold text-slate-800">
                  Associated Jobs ({projectJobs.length})
                </h3>
              </div>
            </div>

            {projectJobs.length === 0 ? (
              <div className="p-4 text-center bg-white">
                <p className="text-xs text-slate-500">
                  No jobs added under <strong className="text-slate-800">{project.name}</strong> yet.
                </p>
              </div>
            ) : (
              <div className="p-2.5 bg-slate-50/40 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 [&>*]:min-w-0">
                {projectJobs.map((j) => {
                  const st = deriveJobPlanStatus(j);
                  const isActive = activeJob && String(j.id) === String(activeJob.id);
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => setSelectedJobId(j.id)}
                      className={`w-full lg:w-auto lg:min-w-[210px] lg:max-w-[260px] rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                        isActive
                          ? 'border-[#C8102E] bg-[#F8FAFC] ring-1 ring-[#C8102E]/40'
                          : 'border-slate-200 bg-white hover:border-red-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11.5px] font-bold text-[#C8102E] font-mono truncate">
                          Job #{getFormattedJobNo(j)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold border shrink-0 ${getPlanStatusBadgeClass(st)}`}>
                          {st}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-900 truncate mt-0.5" title={`${getJobName(j)} • ${j.responsibleEnggName || '-'}`}>
                        {getJobName(j)} <span className="font-normal text-slate-500">&bull; {j.responsibleEnggName || '-'}</span>
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Selected Job's Saved Commercial & Marketing Details (Side-by-Side on Desktop) */}
          {activeJob && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3 space-y-2 h-full flex flex-col">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                  Job #{getFormattedJobNo(activeJob)} &mdash; Commercial &amp; Responsibility Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 [&>*]:min-w-0">
                  <DetailField label="Job Number" value={getFormattedJobNo(activeJob)} />
                  <DetailField label="Panel Name (Name of Panel)" value={activeJob.panelName} />
                  <DetailField label="Quantity" value={activeJob.qty || activeJob.quantity} />
                  <DetailField label="Industry Type" value={activeJob.typeOfIndustries} />
                  <DetailField label="Customer Name (Client)" value={activeJob.clientName} />
                  <DetailField label="Panel Type" value={activeJob.typeOfPanel} />
                  <DetailField label="Project Complexity" value={activeJob.complexity} />
                  <DetailField label="Job Priority" value={activeJob.priority} />
                  <DetailField label="Responsible Engineer" value={activeJob.responsibleEnggName} />
                  <DetailField label="Data Given to Design" value={activeJob.dataGivenToDesign} />
                  <DetailField label="Purchase Order Date" value={activeJob.poDate} />
                  <DetailField label="Purchase Order Number" value={activeJob.poNo} />
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 sm:p-3 space-y-2 h-full flex flex-col">
                <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                  Contact, Delivery, Inspection &amp; Remarks
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 [&>*]:min-w-0">
                  <DetailField label="Contact Person" value={activeJob.contactPerson} />
                  <DetailField label="Contact Number" value={mkt['Contact Number'] || activeJob.contactNumber} />
                  <DetailField label="Delivery Period" value={activeJob.deliveryPeriod} />
                  <DetailField label="Delivery Date" value={activeJob.deliveryDate} />
                  <DetailField label="Transportation Details" value={mkt['Transportation']} />
                  <DetailField label="Packing Requirements" value={mkt['Packing']} />
                  <DetailField label="Inspection Call Required" value={mkt['Inspection Call Required']} />
                  <DetailField label="Inspection Call Date" value={mkt['Inspection Call date']} />
                  <DetailField label="Delivery Address" value={activeJob.deliveryAddress} />
                  <div className="sm:col-span-2 xl:col-span-3">
                    <DetailField label="Marketing Remarks" value={mkt['Marketing Remarks']} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
