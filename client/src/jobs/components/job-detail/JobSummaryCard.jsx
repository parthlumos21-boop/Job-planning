import { cleanJobNo } from '../../../config/marketingFormConfig';
import { formatDateDMY } from '../../../utils/dateFormat';

function isImageAttachment(file) {
  const name = String(file?.name || file?.originalName || file?.url || '').toLowerCase();
  return /\.(png|jpe?g|webp|gif)$/.test(name) && Boolean(file?.url);
}

export default function JobSummaryCard({ job, currentStage = 'INCOMING', activeDeptLabel = '', onViewAll }) {
  const jobNo = cleanJobNo(job?.jobNo) || job?.id || '—';
  const panelName = job?.panelName || 'Untitled Panel';
  const pct = Math.min(100, Math.max(0, Math.round(Number(job?.progressPercentage ?? job?.progress ?? 0))));
  const dueDate = formatDateDMY(job?.deliveryDate || job?.plannedEndAt, '—');
  const stageLabel = String(currentStage || 'INCOMING').replace(/_/g, ' ');
  const imageAttachment = (Array.isArray(job?.attachments) ? job.attachments : []).find(isImageAttachment);

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white truncate">Job Summary</h3>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer shrink-0"
          >
            View All →
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3">
        {/* Horizontal Photo (Only When Real Image Exists) + Core Summary */}
        <div className="flex items-start gap-3">
          {imageAttachment && (
            <div className="w-20 h-20 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
              <img
                src={imageAttachment.url}
                alt={panelName}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="font-mono text-xs font-bold text-slate-900">
                Job #{jobNo}
              </span>
              <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 whitespace-nowrap">
                {stageLabel}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-800 line-clamp-2 leading-tight" title={panelName}>
              {panelName}
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-600">Progress</span>
            <span className="font-bold text-slate-900 tabular-nums">{pct}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Due Date & Dept */}
        <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Due Date</span>
            <span className="font-semibold text-slate-800 tabular-nums">{dueDate}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">Department</span>
            <span className="font-semibold text-slate-800 truncate capitalize" title={activeDeptLabel}>
              {activeDeptLabel || job?.currentDepartment || '—'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
