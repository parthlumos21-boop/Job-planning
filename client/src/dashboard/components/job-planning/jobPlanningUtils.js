import { cleanJobNo } from '../../../config/marketingFormConfig';

export function getProjectName(job) {
  return (job?.projectName || '').trim() || (job?.clientName || '').trim() || 'General Project';
}

export function getJobName(job) {
  return (job?.panelName || '').trim() || 'Standard Job';
}

export function getFormattedJobNo(job) {
  const cleaned = cleanJobNo(job?.jobNo || job?.id);
  return cleaned || `JOB-${job?.id || '001'}`;
}

export function deriveJobPlanStatus(job) {
  const lc = String(job?.lifecycleStatus || '').toLowerCase();
  const ds = job?.departmentStatus || {};
  const curDept = String(job?.currentDepartment || job?.targetDepartment || 'marketing').toLowerCase();
  const curState = String(ds[curDept] || '').toLowerCase();
  const hStatus = String(job?.handoverStatus || '').toLowerCase();

  if (lc === 'completed' || ds.dispatch === 'completed' || curState === 'completed' && curDept === 'production') {
    return 'Completed';
  }
  if (curState === 'blocked' || curState === 'returned' || lc === 'on_hold' || hStatus.includes('hold') || hStatus.includes('returned')) {
    return 'On Hold';
  }
  if (
    lc === 'in_progress' ||
    curState === 'in_progress' ||
    Number(job?.progressPercentage || 0) > 0 ||
    job?.actualStartAt
  ) {
    return 'In Progress';
  }
  return 'Planned';
}

export function getPlanStatusBadgeClass(status) {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'In Progress':
      return 'bg-blue-50 text-[#0000AA] border-blue-200';
    case 'On Hold':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function getJobPlanningMeta(job) {
  const fields = job?.fields || {};
  const curDept = String(job?.currentDepartment || job?.targetDepartment || 'marketing').toLowerCase();
  const deptFields = fields[curDept] || {};
  const myTask = fields.myTask || {};

  const plannedStart =
    deptFields.plannedStartDate ||
    myTask.taskStartDate ||
    job?.poDate ||
    job?.dataGivenToDesign ||
    '';
  const plannedEnd =
    deptFields.plannedEndDate ||
    myTask.taskTargetCompletionDate ||
    job?.expectedDeliveryDate ||
    '';

  let duration = deptFields.estimatedDuration || '';
  if (!duration && plannedStart && plannedEnd && /^\d{4}-\d{2}-\d{2}/.test(plannedStart) && /^\d{4}-\d{2}-\d{2}/.test(plannedEnd)) {
    const d1 = new Date(plannedStart);
    const d2 = new Date(plannedEnd);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (!Number.isNaN(diff) && diff >= 0) {
      duration = `${diff} day${diff === 1 ? '' : 's'}`;
    }
  }

  return {
    projectName: getProjectName(job),
    jobName: getJobName(job),
    jobNo: getFormattedJobNo(job),
    description:
      deptFields.jobDescription ||
      [job?.clientName, job?.voltageRating || job?.kvRating, job?.sector]
        .filter(Boolean)
        .join(' · ') ||
      '—',
    plannedStartDate: plannedStart ? String(plannedStart).slice(0, 10) : '—',
    plannedEndDate: plannedEnd ? (String(plannedEnd).startsWith('Week') ? String(plannedEnd) : String(plannedEnd).slice(0, 10)) : '—',
    assignedEmployee: job?.responsibleEnggName || 'Not Assigned',
    department: job?.currentDepartment || job?.targetDepartment || 'marketing',
    priority: job?.priority || 'Normal',
    estimatedDuration: duration || (myTask.estimatedEffortHours ? `${myTask.estimatedEffortHours} hrs` : '—'),
    remarks: deptFields.remarks || job?.remarks || job?.marketingRemarks || '—',
    status: deriveJobPlanStatus(job)
  };
}
