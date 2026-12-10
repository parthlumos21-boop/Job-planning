import React, { useState, useEffect } from 'react';
import { X, Folder, Briefcase } from 'lucide-react';
import { getFormattedJobNo, getJobName, deriveJobPlanStatus, getPlanStatusBadgeClass } from './jobPlanningUtils';

function DetailField({ label, value }) {
  const display = value !== undefined && value !== null && String(value).trim() !== '' ? String(value) : '-';
  return (
    <div className="min-w-0 overflow-hidden bg-white rounded-md border border-slate-200/70 px-2.5 py-2">
      <span className="text-[10.5px] font-medium text-slate-500 block">{label}</span>
      <span className="text-xs font-semibold text-slate-900 break-words mt-0.5 block">{display}</span>
    </div>
  );
}

export default function ProjectDetailsModal({
  isOpen,
  onClose,
  project = null,
  projectJobs = []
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
      className="fixed inset-0 z-[999] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 lg:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl lg:max-w-5xl max-h-[90vh] sm:max-h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#EEF4FF] text-[#0000AA] flex items-center justify-center shrink-0">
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

        <div className="p-3.5 sm:p-5 space-y-4 overflow-y-auto overscroll-contain">
          {/* 1. Project Master Summary */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Project Master Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 [&>*]:min-w-0">
              <DetailField label="Project Name" value={project.name} />
              <DetailField label="Project Status" value={project.status || 'Active'} />
              <DetailField label="Project Start Date" value={project.startDate} />
              <DetailField label="Project End Date" value={project.endDate} />
              <div className="sm:col-span-2 lg:col-span-4">
                <DetailField label="Project Description" value={project.description} />
              </div>
            </div>
          </div>

          {/* 2. Associated Jobs Switcher */}
          <div className="rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Briefcase size={14} className="text-[#0000AA]" />
                <h3 className="text-xs font-bold text-slate-800">
                  Associated Jobs ({projectJobs.length})
                </h3>
              </div>
            </div>

            {projectJobs.length === 0 ? (
              <div className="p-6 text-center bg-white">
                <p className="text-xs text-slate-500">
                  No jobs added under <strong className="text-slate-800">{project.name}</strong> yet.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-slate-50/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 [&>*]:min-w-0">
                {projectJobs.map((j) => {
                  const st = deriveJobPlanStatus(j);
                  const isActive = activeJob && String(j.id) === String(activeJob.id);
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => setSelectedJobId(j.id)}
                      className={`w-full rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                        isActive
                          ? 'border-[#0000AA] bg-[#F0F0FF] ring-1 ring-[#0000AA]/40'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#0000AA] font-mono truncate">
                          Job #{getFormattedJobNo(j)}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${getPlanStatusBadgeClass(st)}`}>
                          {st}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 truncate mt-1" title={getJobName(j)}>
                        {getJobName(j)}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {j.responsibleEnggName || '-'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Selected Job's Saved Commercial & Marketing Details */}
          {activeJob && (
            <>
              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Job #{getFormattedJobNo(activeJob)} &mdash; Commercial &amp; Responsibility Details
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 [&>*]:min-w-0">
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

              <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Contact, Delivery, Inspection &amp; Remarks
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 [&>*]:min-w-0">
                  <DetailField label="Contact Person" value={activeJob.contactPerson} />
                  <DetailField label="Contact Number" value={mkt['Contact Number'] || activeJob.contactNumber} />
                  <DetailField label="Delivery Period" value={activeJob.deliveryPeriod} />
                  <DetailField label="Delivery Date" value={activeJob.deliveryDate} />
                  <DetailField label="Transportation Details" value={mkt['Transportation']} />
                  <DetailField label="Packing Requirements" value={mkt['Packing']} />
                  <DetailField label="Inspection Call Required" value={mkt['Inspection Call Required']} />
                  <DetailField label="Inspection Call Date" value={mkt['Inspection Call date']} />
                  <div className="sm:col-span-2 lg:col-span-2">
                    <DetailField label="Delivery Address" value={activeJob.deliveryAddress} />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-2">
                    <DetailField label="Marketing Remarks" value={mkt['Marketing Remarks']} />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
