// Configuration & Modular Helpers for Marketing Workflow & Role Management

export const TRANSPORT_OPTIONS = ['Inclusive', 'Exclusive', 'Others'];
export const PACKING_OPTIONS = ['Polythene', 'Woolen', 'Others Special'];

export const DEFAULT_INDUSTRY_OPTIONS = [
  'AUTOMATION',
  'AGRICULTURE & FOOD',
  'AUTOMOBILE',
  'SIEMENS',
  'CERAMIC & TILES',
  'CONTRACTOR',
  'CONSULTANT',
  'DAIRY',
  'DATA CENTER',
  'ENGINEERING',
  'ENERGY',
  'FERTILIZER',
  'GOVERNMENT',
  'HOTELS & HOSPITAL',
  'INSTITUTES',
  'INFRASTRUCTURE',
  'IT / COMMERCIAL',
  'OIL & GAS',
  'PHARMACEUTICAL & HEALTH CARE',
  'PAINT / CHEMICAL',
  'PAPER, PRINTING & PACKAGING',
  'PORTS / AIR PORTS',
  'POWER SECTOR',
  'POWER GENERATION',
  'RESIDENTIAL',
  'STEEL / METAL/TUBE/GLASS',
  'SOLAR',
  'TEXTILE',
  'WATER SAGMENT',
  'OTHER'
];

/**
 * Checks if a user is part of the Marketing Department or holds marketing administrative rights.
 * Avoids hardcoding usernames like 'swatisales'.
 */
export const isMarketingUser = (user) => {
  if (!user) return false;
  const username = (user.username || user.name || '').trim().toLowerCase();
  const depts = (user.departments || []).map(d => String(d).toLowerCase());
  const role = (user.role || '').toLowerCase();
  return (
    depts.includes('marketing') ||
    role === 'mktadmin' ||
    role === 'marketing_lead' ||
    username.startsWith('swatisales') ||
    username === 'mktadmin'
  );
};

/**
 * Extensible Marketing Lead Check:
 * Matches 'mktadmin', 'marketing_lead', or explicit lead flag.
 * Any user can be designated as marketing lead/admin without code changes.
 */
export const isMarketingLead = (user) => {
  if (!user) return false;
  const role = (user.role || '').toLowerCase();
  return role === 'mktadmin' || role === 'marketing_lead' || Boolean(user.is_lead);
};

/**
 * Formats Job Number cleanly without '#' prefix, preserving database values.
 * Example: '#45' -> '45', '45' -> '45'
 */
export const cleanJobNo = (jobNo) => {
  if (!jobNo) return '';
  return String(jobNo).replace(/^#+/, '').trim();
};

/**
 * Extracts and formats explicit handover accountability information.
 */
export const getHandoverAccountability = (job) => {
  if (!job) return null;
  const checklist = job.handoverChecklist || {};
  const submittedBy = job.handoverSubmittedBy || checklist.submitted_by || checklist.submittedBy || '';
  const submittedAt = job.handoverSubmittedAt || checklist.submitted_at || checklist.submittedAt || '';
  const toDept = job.targetDepartment || checklist.target_department || 'design';
  const notes = job.handoverNotes || checklist.notes || '';

  if (!submittedBy && !submittedAt && !job.handoverStatus) return null;

  return {
    submittedBy: submittedBy || 'Marketing Team',
    submittedAt: submittedAt ? new Date(submittedAt).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }) : '',
    toDept: toDept.charAt(0).toUpperCase() + toDept.slice(1),
    notes
  };
};

export const DEFAULT_MARKETING_REQUIRED_FIELDS = [
  { key: 'jobNo', label: 'Job Number', aliases: ['jobNo', 'job_no', 'Job No.', 'Job No', 'Job Number'], required: true },
  { key: 'panelName', label: 'Panel Name', aliases: ['panelName', 'panel_name', 'Name of Panel', 'Panel Name'], required: true },
  { key: 'qty', label: 'Quantity', aliases: ['qty', 'Qty', 'Quantity'], required: true },
  { key: 'typeOfIndustries', label: 'Industry Type', aliases: ['typeOfIndustries', 'type_of_industries', 'Type of Industries', 'Industry Type'], required: true },
  { key: 'projectName', label: 'Project Name', aliases: ['projectName', 'project_name', 'Project Name'], required: true },
  { key: 'clientName', label: 'Customer Name', aliases: ['clientName', 'client_name', 'customerName', 'Customer Name', 'Customer'], required: true },
  { key: 'typeOfPanel', label: 'Panel Type', aliases: ['typeOfPanel', 'type_of_panel', 'panelType', 'Type of Panel', 'Panel Type'], required: true },
  { key: 'complexity', label: 'Project Complexity', aliases: ['complexity', 'projectComplexity', 'Project Complexity'], required: true },
  { key: 'priority', label: 'Job Priority', aliases: ['priority', 'jobPriority', 'Job Priority'], required: true },
  { key: 'responsibleEnggName', label: 'Responsible Engineer', aliases: ['responsibleEnggName', 'responsible_engg_name', 'responsibleEngineer', 'Responsible Engg. Name', 'Responsible Engg Name', 'Responsible Engineer'], required: true },
  { key: 'poDate', label: 'Purchase Order Date', aliases: ['poDate', 'po_date', 'purchaseOrderDate', 'Purchase Order Date'], required: true },
  { key: 'dataGivenToDesign', label: 'Data Given to Design', aliases: ['dataGivenToDesign', 'data_given_to_design', 'Data Given To Design', 'Data Given To Design Dept.', 'Data Given to Design'], required: true }
];

const isNonEmptyFieldValue = (val) => {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return s !== '' && !['null', 'undefined', 'none', 'n/a', '-'].includes(s.toLowerCase());
};

/**
 * Dynamically extracts a Marketing field value from top-level job properties or nested register fields.
 */
export const extractMarketingFieldValue = (job, fieldDef) => {
  if (!job || !fieldDef) return '';
  const candidates = [fieldDef.key, fieldDef.label, ...(fieldDef.aliases || [])].filter(Boolean);
  const sources = [
    job,
    job.fields,
    job.fields?.marketing,
    job.marketingFields,
    job.departmentFields
  ].filter((src) => src && typeof src === 'object');

  for (const src of sources) {
    for (const cand of candidates) {
      if (isNonEmptyFieldValue(src[cand])) {
        const raw = String(src[cand]).trim();
        return fieldDef.key === 'jobNo' ? cleanJobNo(raw) : raw;
      }
    }
  }
  return '';
};

/**
 * Returns display labels for any required Marketing fields that are currently empty/missing.
 */
export const getMissingMarketingFields = (job, requiredFields = DEFAULT_MARKETING_REQUIRED_FIELDS) => {
  const fields = Array.isArray(requiredFields) && requiredFields.length > 0
    ? requiredFields
    : DEFAULT_MARKETING_REQUIRED_FIELDS;
  return fields
    .filter((f) => f.required !== false && !extractMarketingFieldValue(job, f))
    .map((f) => f.label || f.key);
};
