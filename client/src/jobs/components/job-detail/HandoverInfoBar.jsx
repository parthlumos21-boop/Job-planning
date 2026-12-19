import { ArrowRight, Calendar, UserCheck, Send } from 'lucide-react';

function formatHandoverDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDeptName(dept) {
  const s = String(dept || '').trim();
  return s ? s.toUpperCase() : '';
}

export default function HandoverInfoBar({ job, activeDepartment = '' }) {
  if (!job) return null;

  const normDept = String(activeDepartment || '').trim().toLowerCase();
  const history = Array.isArray(job.handoverHistory) ? job.handoverHistory : [];
  const deptHandover = normDept
    ? history.find((h) => String(h.senderDepartment || '').trim().toLowerCase() === normDept) ||
      history.find((h) => String(h.toDepartment || '').trim().toLowerCase() === normDept)
    : null;

  const activeHandover = deptHandover || job.latestHandover || history[0] || null;
  const latestSummary = job.handoverSummary?.latestHandover || null;
  const senderName = (
    activeHandover?.senderName ||
    activeHandover?.handedOverBy ||
    latestSummary?.handedOverBy ||
    job.handoverSubmittedBy ||
    ''
  ).trim();
  const senderDept = formatDeptName(activeHandover?.senderDepartment || (senderName ? 'marketing' : ''));
  const targetDeptKey = String(activeHandover?.toDepartment || latestSummary?.toDepartment || job.targetDepartment || '').trim().toLowerCase();
  const targetDeptDisplay = formatDeptName(targetDeptKey);
  const targetEngs = targetDeptKey ? job.engineers?.[targetDeptKey] : null;
  const fallbackTargetEng = Array.isArray(targetEngs) ? targetEngs.filter(Boolean).join(', ') : (targetEngs || '');
  const receiverName = (
    activeHandover?.receiverName ||
    activeHandover?.targetAssignedUserName ||
    activeHandover?.responsibleEngineer ||
    activeHandover?.acceptedBy ||
    latestSummary?.responsibleEngineer ||
    latestSummary?.acceptedBy ||
    job.targetAssignedUserName ||
    fallbackTargetEng ||
    ''
  ).trim();
  const handoverDate = activeHandover?.handoverDate || latestSummary?.timestamp || job.handoverSubmittedAt || job.lastHandoverAt || null;

  if (!senderName && !handoverDate) return null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 sm:p-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        {/* 1. HANDED OVER BY */}
        <div className="flex items-start gap-2.5 min-w-0 pt-0">
          <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
            <Send size={14} />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Handed Over By
            </span>
            <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={`${senderName}${senderDept ? ` (${senderDept})` : ''}`}>
              {senderName || '—'}
              {senderDept && (
                <span className="ml-1 text-[11px] font-semibold text-[#C8102E]">
                  ({senderDept})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 2. HANDED OVER TO */}
        <div className="flex items-start gap-2.5 min-w-0 pt-2.5 sm:pt-0 sm:pl-4">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <UserCheck size={14} />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Handed Over To
            </span>
            <p className="text-xs font-bold text-slate-900 truncate mt-0.5 flex items-center gap-1" title={`${receiverName}${targetDeptDisplay ? ` (${targetDeptDisplay})` : ''}`}>
              <ArrowRight size={12} className="text-emerald-600 shrink-0 hidden sm:inline" />
              <span className="truncate">
                {receiverName || 'Unassigned'}
                {targetDeptDisplay && (
                  <span className="ml-1 text-[11px] font-semibold text-emerald-700">
                    ({targetDeptDisplay})
                  </span>
                )}
              </span>
            </p>
          </div>
        </div>

        {/* 3. HANDOVER DATE */}
        <div className="flex items-start gap-2.5 min-w-0 pt-2.5 sm:pt-0 sm:pl-4">
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <Calendar size={14} />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Handover Date
            </span>
            <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
              {formatHandoverDate(handoverDate)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
