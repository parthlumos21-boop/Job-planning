/**
 * Centralized Workflow & Permissions Policy
 * Fully configurable and changeable without rewriting component code or backend endpoints.
 */
export const WORKFLOW_CONFIG = {
  // Department & Job Permissions
  allowAllCreateJob: true,              // All departments (Marketing, Design, Planning, Procurement, Production, QC) can create jobs
  allowAllAssignResponsibleEngg: true,  // All departments can assign or change the Responsible Engineer
  allowAllSubmitHandover: true,         // All departments can submit handovers across stages
  allowAllAcceptReturnHandover: true,   // All departments can review, accept, or return handovers
  allowAllAssignPlanningOwner: true,    // All departments can assign or reassign the Planning Owner
  allowAllCompletePlanningStage: true,  // All departments can finalize planning milestones and forward to Design

  // Quality & Audit Guardrails
  requireReturnReason: true,            // Mandatory reason (minimum 5 characters) when returning handovers
  minReturnReasonLength: 5,

  // Department Display Colors & Labels
  departments: {
    marketing: { label: 'Marketing', color: 'bg-emerald-500/10 text-emerald-700 border-emerald-300' },
    planning: { label: 'Planning', color: 'bg-[#C8102E]/10 text-[#9E0B22] border-red-300' },
    design: { label: 'Design- Electrical', color: 'bg-indigo-500/10 text-indigo-700 border-indigo-300' },
    mechanical: { label: 'Design- Mechanical', color: 'bg-purple-500/10 text-purple-700 border-purple-300' },
    purchase: { label: 'Procurement', color: 'bg-amber-500/10 text-amber-700 border-amber-300' },
    production: { label: 'Production', color: 'bg-rose-500/10 text-rose-700 border-rose-300' },
    dispatch: { label: 'Dispatch', color: 'bg-teal-500/10 text-teal-700 border-teal-300' }
  },

  // Handover Status Badge Colors
  statusBadges: {
    'Draft': 'bg-slate-100 text-slate-700 border-slate-300',
    'Submitted for Planning': 'bg-red-50 text-[#9E0B22] border-red-300 animate-pulse',
    'Pending Planning Review': 'bg-amber-50 text-amber-700 border-amber-300',
    'Accepted': 'bg-emerald-50 text-emerald-700 border-emerald-300',
    'Returned for Correction': 'bg-rose-50 text-rose-700 border-rose-300',
    'Planning In Progress': 'bg-indigo-50 text-indigo-700 border-indigo-300',
    'Planning Completed': 'bg-teal-50 text-teal-700 border border-teal-300',
    'Forwarded to Design': 'bg-violet-50 text-violet-700 border border-violet-300',
  }
};

export const TRACKED_DEPARTMENTS = [
  { key: 'marketing', label: 'Marketing', pipelineLabel: 'Marketing', iconName: 'Megaphone' },
  { key: 'design', label: 'Electrical Design', pipelineLabel: 'Design - Electrical', iconName: 'Zap' },
  { key: 'mechanical', label: 'Mechanical Design', pipelineLabel: 'Design - Mechanical', iconName: 'Cog' },
  { key: 'purchase', label: 'Procurement', pipelineLabel: 'Procurement', iconName: 'ShoppingCart' },
  { key: 'production', label: 'Production & QC & Dispatch', pipelineLabel: 'Production & QC & Dispatch', iconName: 'Factory' }
];

export function getHandoverBadge(status) {
  const map = {
    'submitted': { label: 'Submitted to Planning', color: 'bg-amber-50 text-amber-700 border border-amber-300', dot: 'bg-amber-500' },
    'accepted': { label: 'Planning Accepted', color: 'bg-emerald-50 text-emerald-700 border border-emerald-300', dot: 'bg-emerald-500' },
    'returned': { label: 'Returned for Correction', color: 'bg-rose-50 text-rose-700 border border-rose-300', dot: 'bg-rose-500' },
    'in_progress': { label: 'Planning In Progress', color: 'bg-red-50 text-[#9E0B22] border border-red-300', dot: 'bg-[#C8102E]' },
    'completed': { label: 'Planning Completed', color: 'bg-teal-50 text-teal-700 border border-teal-300', dot: 'bg-teal-500' },
    'forwarded_design': { label: 'Forwarded to Design', color: 'bg-violet-50 text-violet-700 border border-violet-300', dot: 'bg-violet-500' },
    'draft': { label: 'Draft', color: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' }
  };
  return map[status] || { label: status || 'Draft', color: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' };
}

export function normalizeDepartmentKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === 'all') return s || 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || s === 'design' || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  if (s.includes('market')) return 'marketing';
  return s;
}

const NEXT_TARGET_LABEL_MAP = {
  marketing: 'Target Completion for Electrical Design',
  design: 'Target Completion for Mechanical Design',
  mechanical: 'Target Completion for Procurement',
  purchase: 'Target Completion for Production, QC & Dispatch',
  production: 'Target Completion for Production, QC & Dispatch'
};

export function getNextTargetCompletionLabel(deptKey) {
  const norm = normalizeDepartmentKey(deptKey);
  return NEXT_TARGET_LABEL_MAP[norm] || 'Target Completion for Electrical Design';
}

export function buildJobDetailPath(job, { isAdmin = false, preferredDept = '' } = {}) {
  const targetId = typeof job === 'object' && job !== null
    ? (job.id ?? job._id ?? job.externalId)
    : job;
  if (!targetId) return isAdmin ? '/admin/jobs' : '/jobs';
  const base = isAdmin ? `/admin/jobs/${targetId}` : `/jobs/${targetId}`;
  const rawDept = (preferredDept && preferredDept !== 'all')
    ? preferredDept
    : (typeof job === 'object' && job !== null ? (job.currentDepartment || job.targetDepartment || '') : '');
  const trimmed = String(rawDept || '').trim();
  if (!trimmed) return base;
  const canonical = normalizeDepartmentKey(trimmed);
  return `${base}?department=${encodeURIComponent(canonical)}`;
}

