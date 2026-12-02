import React from 'react';
import {
  ArrowLeft, User, ShieldCheck, Clock, Eye, UserCheck,
  RefreshCw, Play, CheckCircle2, AlertCircle, Send,
  FileSpreadsheet, FileText
} from 'lucide-react';
import { cleanJobNo } from '../../../config/marketingFormConfig';

export default function JobHeaderBar({
  job,
  currentStage,
  isClarification,
  isAdmin,
  onBack,
  onSwitchToUserView,
  onOpenModal,
  onStartPlanning,
  onDownloadExcel,
  onDownloadPDF
}) {
  return (
    <div className="bg-white px-4 py-3.5 sm:px-5 rounded-xl border border-slate-200 shadow-2xs space-y-3">
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3">
        {/* Left: Back + Identity */}
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-600 hover:text-slate-900 shrink-0 mt-0.5 cursor-pointer border border-slate-200/80"
            title="Return to Planning Control Center"
          >
            <ArrowLeft size={16} />
          </button>

          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Job {cleanJobNo(job.jobNo) || 'Draft Job'}
              </h1>
              {job.panelName && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-xs sm:text-sm font-semibold text-slate-700 break-words" title={job.panelName}>
                    {job.panelName}
                  </span>
                </>
              )}
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F0F0FF] text-[#0000AA] border border-[#0000AA]/20">
                {currentStage.replace('_', ' ')}
              </span>
              {job.priority && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                    job.priority === 'Urgent'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : job.priority === 'High'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {job.priority}
                </span>
              )}
            </div>

            {/* Metadata Strip: Customer, Project, Qty, Industry, Engineer, Owner */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>
                Customer: <strong className="text-slate-800">{job.clientName || 'General Client'}</strong>
              </span>
              {job.projectName && (
                <span>
                  Project: <strong className="text-slate-800">{job.projectName}</strong>
                </span>
              )}
              <span>
                Qty: <strong className="text-slate-800">{job.qty || '1'}</strong>
              </span>
              {job.typeOfIndustries && (
                <span>
                  Industry: <strong className="text-slate-800">{job.typeOfIndustries}</strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                <User size={11} className="text-slate-400" />
                Resp. Engg: <strong>{job.responsibleEnggName || 'Unassigned'}</strong>
              </span>
              {job.planningOwnerName ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F0F0FF] text-[#0000AA] border border-[#0000AA]/20 text-[11px] font-medium">
                  <ShieldCheck size={11} className="text-[#0000AA]" />
                  Planning Owner: <strong>{job.planningOwnerName}</strong>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-medium">
                  <Clock size={11} className="text-amber-600" />
                  Planning Owner: <em>Unassigned</em>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Compact Actions */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={onSwitchToUserView}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F0F0FF] hover:bg-blue-100 text-[#0000AA] font-semibold text-xs rounded-lg border border-[#0000AA]/20 transition-colors cursor-pointer"
            >
              <Eye size={13} />
              <span>My Job View</span>
            </button>
          )}

          {!job.planningOwnerName ? (
            <button
              type="button"
              onClick={() => onOpenModal('assignOpen')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0000AA] hover:bg-[#000088] text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <UserCheck size={13} />
              <span>Assign Owner</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenModal('reassignOpen')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw size={12} />
              <span>Reassign</span>
            </button>
          )}

          {currentStage === 'PLANNING_ASSIGNED' && (
            <button
              type="button"
              onClick={onStartPlanning}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0000AA] hover:bg-[#000088] text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <Play size={12} />
              <span>Start Planning</span>
            </button>
          )}

          {isClarification ? (
            <button
              type="button"
              onClick={() => onOpenModal('correctionOpen')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <CheckCircle2 size={13} />
              <span>Submit Correction</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenModal('clarificationOpen')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-rose-50 border border-slate-200 text-slate-600 hover:text-rose-700 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <AlertCircle size={13} />
              <span>Clarification</span>
            </button>
          )}

          {currentStage === 'PLANNING_ACTIVE' && (
            <button
              type="button"
              onClick={() => onOpenModal('releaseOpen')}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              <Send size={12} />
              <span>Release</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDownloadExcel}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold text-xs rounded-lg border border-emerald-200 transition-colors cursor-pointer"
            title="Export XLS"
          >
            <FileSpreadsheet size={13} />
            <span>XLS</span>
          </button>
          <button
            type="button"
            onClick={onDownloadPDF}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold text-xs rounded-lg border border-rose-200 transition-colors cursor-pointer"
            title="Export PDF"
          >
            <FileText size={13} />
            <span>PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
