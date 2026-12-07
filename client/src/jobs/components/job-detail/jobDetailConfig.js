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
  },
  {
    key: 'remarks',
    title: 'Remarks',
    fieldKeys: ['Marketing Remarks']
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

export function getDeptFieldValue(job, deptKey, field) {
  if (!job) return '';
  let val = '';
  if (deptKey === 'marketing') {
    val =
      job[field] ??
      job.fields?.marketing?.[field] ??
      job.marketingFields?.[field];
    if ((val === undefined || val === null || val === '') && (field === 'Project Complexity' || field === 'complexity')) {
      val = job.fields?.complexity ?? job.complexity ?? '';
    }
  } else if (job.allDepartmentsData?.[deptKey]?.[field] !== undefined) {
    val = job.allDepartmentsData[deptKey][field];
  } else if (job.fields?.[deptKey]?.[field] !== undefined) {
    val = job.fields[deptKey][field];
  }
  return val === undefined || val === null ? '' : val;
}
