import { ArrowRight, Calendar, UserCheck, Send } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';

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
  const { user } = useAuth();
  if (!job) return null;

  const normDept = String(activeDepartment || '').trim().toLowerCase();
  const history = Array.isArray(job.handoverHistory) ? job.handoverHistory : [];
  const deptHandover = normDept
    ? history.find((h) => String(h.toDepartment || '').trim().toLowerCase() === normDept) ||
      history.find((h) => String(h.senderDepartment || '').trim().toLowerCase() === normDept)
    : null;

  const activeHandover = deptHandover || job.latestHandover || history[0] || null;
  const latestSummary = job.handoverSummary?.latestHandover || null;
  const senderName = (
    activeHandover?.senderName ||
    activeHandover?.handedOverBy ||
    (normDept && String(latestSummary?.toDepartment || '').toLowerCase() === normDept ? latestSummary?.handedOverBy : '') ||
    ''
  ).trim();
  const senderDept = formatDeptName(activeHandover?.senderDepartment || (senderName ? 'marketing' : ''));
  const targetDeptKey = String(activeHandover?.toDepartment || normDept || job.targetDepartment || '').trim().toLowerCase();
  const targetDeptDisplay = formatDeptName(targetDeptKey);
  const marketingRespLower = String(job.responsibleEnggName || job.responsible_engg_name || '').trim().toLowerCase();

  const targetEngs = targetDeptKey ? job.engineers?.[targetDeptKey] : null;
  const cleanDeptEngs = (Array.isArray(targetEngs) ? targetEngs : [targetEngs])
    .map((x) => String(x || '').trim())
    .filter((x) => Boolean(x) && (targetDeptKey === 'marketing' || !marketingRespLower || x.toLowerCase() !== marketingRespLower));
  const fallbackTargetEng = cleanDeptEngs.join(', ');

  const isMechTarget = targetDeptKey === 'mechanical' || normDept === 'mechanical';
  const latestMatchesTarget =
    String(latestSummary?.toDepartment || '').trim().toLowerCase() === targetDeptKey;
  const designDelivMap =
    job.fields?.design?.designDeliverableHandovers ||
    job.allDepartmentsData?.design?.designDeliverableHandovers ||
    {};
  const userDepts = (Array.isArray(user?.departments) && user.departments.length > 0
    ? user.departments
    : [user?.department]
  ).map((d) => String(d || '').trim().toLowerCase());
  const loggedInName = String(user?.name || user?.username || '').trim();
  const loggedInMatchesTarget =
    Boolean(loggedInName) &&
    targetDeptKey &&
    userDepts.some((d) => (targetDeptKey === 'mechanical' ? d.includes('mech') : d.includes(targetDeptKey)));

  const rawAssignedCandidates = [
    activeHandover?.assignedToUserName,
    activeHandover?.targetAssignedUserName,
    activeHandover?.receiverName,
    activeHandover?.responsibleEngineer,
    isMechTarget ? designDelivMap?.ga?.handedOverToName : '',
    isMechTarget ? designDelivMap?.sld?.handedOverToName : '',
    targetDeptKey === 'purchase' ? designDelivMap?.boq?.handedOverToName : '',
    isMechTarget ? job.fields?.mechanical?.['Drawign Prepare'] : '',
    isMechTarget ? job.allDepartmentsData?.mechanical?.['Drawign Prepare'] : '',
    fallbackTargetEng,
    activeHandover?.acceptedBy,
    latestMatchesTarget ? latestSummary?.acceptedBy : '',
    loggedInMatchesTarget ? loggedInName : '',
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  const receiverName =
    targetDeptKey === 'marketing'
      ? (rawAssignedCandidates[0] || '')
      : (rawAssignedCandidates.find((name) => !marketingRespLower || name.toLowerCase() !== marketingRespLower) || '');

  const handoverDate = activeHandover?.handoverDate || null;

  if (!senderName && !handoverDate) return null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 sm:p-4">
      <div className={`grid grid-cols-1 ${handoverDate ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 sm:gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100`}>
        {/* 1. HANDED FROM */}
        <div className="flex items-start gap-2.5 min-w-0 pt-0">
          <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
            <Send size={14} />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Handed From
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

        {/* 2. HANDED TO */}
        <div className="flex items-start gap-2.5 min-w-0 pt-2.5 sm:pt-0 sm:pl-4">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <UserCheck size={14} />
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Handed To
            </span>
            <p className="text-xs font-bold text-slate-900 truncate mt-0.5 flex items-center gap-1" title={`${receiverName || 'Not Assigned'}${targetDeptDisplay ? ` (${targetDeptDisplay})` : ''}`}>
              <ArrowRight size={12} className="text-emerald-600 shrink-0 hidden sm:inline" />
              <span className="truncate">
                {receiverName || 'Not Assigned'}
                {targetDeptDisplay && (
                  <span className="ml-1 text-[11px] font-semibold text-emerald-700">
                    ({targetDeptDisplay})
                  </span>
                )}
              </span>
            </p>
          </div>
        </div>

        {/* 3. HANDOVER DATE (hidden when unset) */}
        {handoverDate && (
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
        )}
      </div>
    </div>
  );
}
