export const STAGE_CONFIG = {
  INCOMING: {
    label: 'Incoming',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    color: 'border-slate-400 text-slate-700',
    description: 'Submitted from marketing/previous dept; awaiting initial verification'
  },
  VERIFICATION: {
    label: 'Verification',
    badge: 'bg-amber-50 text-amber-700 border-amber-300',
    color: 'border-amber-400 text-amber-700',
    description: 'Checklist requirements and drawings actively being reviewed'
  },
  PLANNING_READY: {
    label: 'Planning Ready',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-300',
    color: 'border-indigo-400 text-indigo-700',
    description: 'All mandatory requirements verified; ready for owner assignment'
  },
  PLANNING_ASSIGNED: {
    label: 'Planning Assigned',
    badge: 'bg-blue-50 text-blue-700 border-blue-300',
    color: 'border-blue-400 text-blue-700',
    description: 'Planning owner assigned; awaiting execution start'
  },
  PLANNING_ACTIVE: {
    label: 'Planning Active',
    badge: 'bg-purple-50 text-purple-700 border-purple-300',
    color: 'border-purple-400 text-purple-700',
    description: 'Planning lead actively preparing drawings and engineering documentation'
  },
  NEEDS_CLARIFICATION: {
    label: 'Needs Clarification',
    badge: 'bg-rose-50 text-rose-700 border-rose-300',
    color: 'border-rose-400 text-rose-700',
    description: 'Missing inputs, scope mismatch or customer clarifications needed'
  },
  RELEASED: {
    label: 'Released',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    color: 'border-emerald-400 text-emerald-700',
    description: 'Planning complete; forwarded to next execution department'
  }
};

export const STAGES = [
  'INCOMING', 'VERIFICATION', 'PLANNING_READY', 'PLANNING_ASSIGNED',
  'PLANNING_ACTIVE', 'NEEDS_CLARIFICATION', 'RELEASED'
];

