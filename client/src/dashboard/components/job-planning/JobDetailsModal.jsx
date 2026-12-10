import React, { useEffect } from 'react';
import { X, Briefcase, ExternalLink } from 'lucide-react';
import { getJobPlanningMeta, getPlanStatusBadgeClass } from './jobPlanningUtils';

function InfoItem({ label, value }) {
  const display = value !== undefined && value !== null && String(value).trim() !== '' ? String(value) : '-';
  return (
    <div>
      <span className="text-[11px] font-medium text-slate-500 block">{label}</span>
      <span className="text-xs font-semibold text-slate-900 break-words">{display}</span>
    </div>
  );
}

export default function JobDetailsModal({ isOpen, onClose, job = null, onOpenFullPage }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !job) return null;

  const meta = getJobPlanningMeta(job);
  const mkt = job.fields?.marketing || job.allDepartmentsData?.marketing || {};
  const deptEntries = Object.entries(job.allDepartmentsData || job.fields || {}).filter(
    ([deptKey, val]) => deptKey !== 'myTask' && val && typeof val === 'object' && Object.keys(val).length > 0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Job Details: ${meta.jobNo}`}
      onClick={onClose}
      className="fixed inset-0 z-[999] bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase size={16} className="text-[#0000AA] shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Job Details: {meta.jobNo} &mdash; {meta.jobName}
            </h2>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${getPlanStatusBadgeClass(meta.status)}`}>
              {meta.status}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(job)}
                className="h-7 px-3 rounded-md bg-[#0000AA] hover:bg-[#000088] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink size={12} />
                <span>Open Full Page</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <X size={12} />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="p-3.5 sm:p-5 space-y-4 overflow-y-auto">
          {/* Job Information */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Job Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 [&>*]:min-w-0">
              <InfoItem label="Job Number" value={meta.jobNo} />
              <InfoItem label="Panel Name" value={meta.jobName} />
              <InfoItem label="Project Name" value={meta.projectName} />
              <InfoItem label="Quantity" value={job.qty || job.quantity || '1'} />
              <InfoItem label="Industry Type" value={job.typeOfIndustries} />
              <InfoItem label="Customer Name" value={job.clientName} />
              <InfoItem label="Panel Type" value={job.typeOfPanel} />
              <InfoItem label="Current Department" value={meta.department} />
              <InfoItem label="Responsible Engineer" value={meta.assignedEmployee} />
            </div>
          </div>

          {/* Marketing & Department Info */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Marketing &amp; Department Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-2">
              <InfoItem label="PO Number" value={job.poNo} />
              <InfoItem label="PO Date" value={job.poDate} />
              <InfoItem label="Delivery Date" value={job.deliveryDate} />
              <InfoItem label="Transportation" value={mkt['Transportation']} />
              <InfoItem label="Inspection Required" value={mkt['Inspection Call Required']} />
              <InfoItem label="Marketing Remarks" value={mkt['Marketing Remarks']} />
            </div>
            {deptEntries.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                {deptEntries.map(([deptKey, fieldsObj]) => (
                  <div key={deptKey} className="bg-white rounded-md border border-slate-200 p-2.5">
                    <span className="text-[11px] font-bold uppercase text-[#0000AA] block mb-1.5">
                      {deptKey}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {Object.entries(fieldsObj).map(([k, v]) => (
                        <InfoItem key={k} label={k} value={typeof v === 'object' ? JSON.stringify(v) : v} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Job Planning Information */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Job Planning Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <InfoItem label="Planned Start Date" value={meta.plannedStartDate} />
              <InfoItem label="Planned End Date" value={meta.plannedEndDate} />
              <InfoItem label="Priority" value={meta.priority} />
              <InfoItem label="Estimated Duration" value={meta.estimatedDuration} />
              <div className="sm:col-span-2">
                <InfoItem label="Remarks" value={meta.remarks} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
