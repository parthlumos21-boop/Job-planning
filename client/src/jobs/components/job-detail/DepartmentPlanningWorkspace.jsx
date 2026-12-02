import { useState } from 'react';
import {
  Calendar, ShieldCheck, CheckSquare, UserCheck,
  History, Paperclip, FileText
} from 'lucide-react';
import { CHECKLIST_ITEMS } from './jobDetailConfig';
import JobReadinessSection from './JobReadinessSection';
import JobChecklistSection from './JobChecklistSection';
import JobDocumentsSection from './JobDocumentsSection';
import JobResponsibilitySection from './JobResponsibilitySection';

const SUMMARY_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'readiness', label: 'Readiness' },
  { key: 'checklist', label: 'Checklist' },
  { key: 'documents', label: 'Documents' },
  { key: 'history', label: 'History' }
];

function formatDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function DepartmentPlanningWorkspace({
  job,
  readinessChecks = [],
  readinessCount = 0,
  checklistVerifiedCount = 0,
  timelineEvents = [],
  uploadingFile = false,
  onToggleChecklist,
  onFileUpload,
  onPreviewFile
}) {
  const [activeTab, setActiveTab] = useState('overview');

  const readinessPercent = readinessChecks.length > 0
    ? Math.round((readinessCount / readinessChecks.length) * 100)
    : 0;
  const docCount = job?.attachments?.length || 0;

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={15} className="text-[#0000AA] shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 truncate">
            Job Planning Summary
          </h3>
        </div>

        <div className="flex items-center gap-4 overflow-x-auto">
          {SUMMARY_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`pb-1.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0000AA] text-[#0000AA]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Overview: 6-Item Summary Strip */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Calendar size={11} className="text-slate-400" /> Planned Date
            </span>
            <span className="font-bold text-slate-900 mt-1 block">
              {formatDate(job?.plannedEndAt || job?.stageDueDate)}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <ShieldCheck size={11} className="text-emerald-600" /> Planning Readiness
            </span>
            <span className="font-bold text-slate-900 mt-1 block">
              {readinessCount} / {readinessChecks.length}
            </span>
            <div className="w-full h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
              <div className="h-full bg-[#0000AA] rounded-full" style={{ width: `${readinessPercent}%` }} />
            </div>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <CheckSquare size={11} className="text-[#0000AA]" /> Checklist
            </span>
            <span className="font-bold text-slate-900 mt-1 block">
              {checklistVerifiedCount} / {CHECKLIST_ITEMS.length}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <UserCheck size={11} className="text-[#0000AA]" /> Responsibility Chain
            </span>
            <span className="font-bold text-slate-900 mt-1 block truncate">
              {job?.planningOwnerName || job?.responsibleEnggName || '—'}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <History size={11} className="text-[#0000AA]" /> Activity &amp; Audit
            </span>
            <span className="font-bold text-slate-900 mt-1 block">
              {timelineEvents.length} event{timelineEvents.length !== 1 ? 's' : ''}
            </span>
          </div>

          <div>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Paperclip size={11} className="text-[#0000AA]" /> Documents
            </span>
            <span className="font-bold text-slate-900 mt-1 block">
              {docCount}
            </span>
          </div>
        </div>
      )}

      {activeTab === 'readiness' && (
        <div className="space-y-4">
          <JobReadinessSection readinessChecks={readinessChecks} readinessCount={readinessCount} />
          <JobResponsibilitySection
            job={job}
            readinessCount={readinessCount}
            totalChecks={readinessChecks.length}
          />
        </div>
      )}

      {activeTab === 'checklist' && (
        <JobChecklistSection job={job} onToggleChecklist={onToggleChecklist} />
      )}

      {activeTab === 'documents' && (
        <JobDocumentsSection
          job={job}
          uploadingFile={uploadingFile}
          onFileUpload={onFileUpload}
          onPreviewFile={onPreviewFile}
        />
      )}

      {activeTab === 'history' && (
        <div className="space-y-2">
          {timelineEvents.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No activity events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {timelineEvents.slice(0, 12).map((evt, idx) => (
                <li key={evt.id || idx} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800 block">
                      {(evt.action || evt.handover_type || 'Updated').replace(/_/g, ' ')}
                    </span>
                    <span className="text-[11px] text-slate-500 block truncate">
                      By {evt.performedBy || evt.performed_by || evt.updated_by || 'System'}
                      {evt.reason ? ` — ${evt.reason}` : ''}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
                    {(evt.timestamp || evt.created_at)
                      ? new Date(evt.timestamp || evt.created_at).toLocaleString()
                      : '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
