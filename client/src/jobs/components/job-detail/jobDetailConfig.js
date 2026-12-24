import { DEPARTMENT_PROGRESS } from '../../jobProgress';

export const STAGE_STEPS = [
  { key: 'INCOMING', label: 'Incoming' },
  { key: 'VERIFICATION', label: 'Verification' },
  { key: 'PLANNING_READY', label: 'Planning Ready' },
  { key: 'PLANNING_ASSIGNED', label: 'Assigned' },
  { key: 'PLANNING_ACTIVE', label: 'Planning Active' },
  { key: 'RELEASED', label: 'Released' }
];

export const CHECKLIST_ITEMS = [
  { key: 'jobNumberVerified', label: 'Job Number & Scope Verified', mandatory: true },
  { key: 'poDateVerified', label: 'PO Date & Commercial Terms Confirmed', mandatory: true },
  { key: 'panelSpecsConfirmed', label: 'Panel Specifications & Quantity Confirmed', mandatory: true },
  { key: 'engineerAssigned', label: 'Responsible Engineer Formally Assigned', mandatory: true },
  { key: 'designDrawingsAttached', label: 'Design SLD / Technical Specs Attached', mandatory: true },
  { key: 'deliveryDateFeasible', label: 'Customer Delivery Date Feasible & Agreed', mandatory: false }
];

export const CORE_SPEC_GROUPS = [
  {
    key: 'job_info',
    title: 'Job Information',
    fieldKeys: [
      'jobNo',
      'panelName',
      'clientName',
      'qty',
      'typeOfIndustries',
      'projectName',
      'incomerRating',
      'typeOfPanel',
      'Project Complexity',
      'responsibleEnggName'
    ]
  },
  {
    key: 'po_delivery',
    title: 'Purchase Order & Delivery',
    fieldKeys: [
      'poNo',
      'poDate',
      'deliveryPeriod',
      'deliveryDate',
      'dataGivenToDesign'
    ]
  },
  {
    key: 'customer_logistics',
    title: 'Customer & Logistics',
    fieldKeys: [
      'deliveryAddress',
      'contactPerson',
      'Contact Number',
      'Transportation',
      'Packing',
      'Inspection Call Required',
      'Inspection Call date'
    ]
  }
];

export const WORKSPACE_DEPARTMENT_LABELS = {
  design: 'Design – Electrical',
  mechanical: 'Design – Mechanical',
  purchase: 'Purchase',
  production: 'Production',
  dispatch: 'Dispatch'
};

const DEFAULT_REGISTER_BY_DEPT = {
  mechanical: 'Shop Floor & Assembly Register',
  production: 'Production & Quality Register',
  dispatch: 'Packing & Dispatch Register'
};

/**
 * Dynamically extracts registers and their fields from DEPARTMENT_PROGRESS
 * without inventing or dropping any fields.
 */
export function getDepartmentRegisters(deptKey) {
  const dept = DEPARTMENT_PROGRESS.find(d => d.key === deptKey);
  if (!dept) return [];

  const registerMap = new Map();
  dept.fields.forEach(f => {
    const registerName = f[2] || DEFAULT_REGISTER_BY_DEPT[deptKey] || `${dept.name} Register`;
    if (!registerMap.has(registerName)) {
      registerMap.set(registerName, []);
    }
    registerMap.get(registerName).push({
      field: f[0],
      label: f[1] || f[0],
      registerName
    });
  });

  return Array.from(registerMap.entries()).map(([name, fields]) => ({
    key: `${deptKey}::${name}`,
    name,
    department: deptKey,
    fields
  }));
}

function lookupCaseInsensitive(obj, field) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (obj[field] !== undefined) return obj[field];
  const needle = String(field || '').trim().toLowerCase();
  const matchedKey = Object.keys(obj).find((k) => String(k || '').trim().toLowerCase() === needle);
  return matchedKey !== undefined ? obj[matchedKey] : undefined;
}

export function getDeptFieldValue(job, deptKey, field) {
  if (!job) return '';
  let val = '';
  if (deptKey === 'marketing') {
    val =
      job[field] ??
      lookupCaseInsensitive(job.fields?.marketing, field) ??
      lookupCaseInsensitive(job.marketingFields, field);
    if ((val === undefined || val === null || val === '') && (field === 'Project Complexity' || field === 'complexity')) {
      val = job.fields?.complexity ?? job.complexity ?? '';
    }
  } else {
    const fromAll = lookupCaseInsensitive(job.allDepartmentsData?.[deptKey], field);
    const fromFields = lookupCaseInsensitive(job.fields?.[deptKey], field);
    if (fromAll !== undefined && fromAll !== null && String(fromAll).trim() !== '') {
      val = fromAll;
    } else if (fromFields !== undefined) {
      val = fromFields;
    } else if (fromAll !== undefined) {
      val = fromAll;
    }
  }
  return val === undefined || val === null ? '' : val;
}
