import {
  DEFAULT_MARKETING_REQUIRED_FIELDS,
  extractMarketingFieldValue
} from './marketingFormConfig';

export const DEFAULT_DEPARTMENT_REQUIRED_FIELDS = {
  marketing: DEFAULT_MARKETING_REQUIRED_FIELDS,
  design: [
    { key: 'Design Planned Date', label: 'Planned Date', aliases: ['Design Planned Date', 'Planned Date.'], required: true },
    { key: 'Drawing Submission Date', label: 'Drawing Submission Date', aliases: ['Drawing Submission Date'], required: true },
    { key: 'Drawing Submission Engineer Name', label: 'Drawing Submission Engineer Name', aliases: ['Drawing Submission Engineer Name'], required: true },
    { key: 'Final Approved Drawings Received Date', label: 'Final Approved Drawings Received Date', aliases: ['Final Approved Drawings Received Date'], required: true },
    { key: 'BOM Released To Purchase', label: 'BOM Released To Purchase', aliases: ['BOM Released To Purchase', 'BOM Released To ERP System'], required: true },
    { key: 'BOM Prepare Engnieer Name', label: 'BOM Prepare Engineer Name', aliases: ['BOM Prepare Engnieer Name', 'BOM Prepare Engineer Name'], required: true }
  ],
  mechanical: [
    { key: 'Drawing start Date', label: 'Drawing start Date', aliases: ['Drawing start Date'], required: true },
    { key: 'Drawing Complete Date', label: 'Drawing Complete Date', aliases: ['Drawing Complete Date', 'Drawing Complete Date and Release to Programme'], required: true },
    { key: 'Drawign Prepare', label: 'Drawing Prepare', aliases: ['Drawign Prepare', 'Drawign Prepare Enigneer Name'], required: true },
    { key: 'Name of Fabricator', label: 'Name of Fabricator', aliases: ['Name of Fabricator'], required: true },
    { key: 'Name of Fabrication Engineer', label: 'Name of Fabrication Engineer', aliases: ['Name of Fabrication Engineer'], required: true },
    { key: 'Painting and Asembley Responsible Job engg. Name', label: 'Painting and Asembley', aliases: ['Painting and Asembley Responsible Job engg. Name', 'Painting and Asembley'], required: true }
  ],
  purchase: [
    { key: 'Switchgear PO Number', label: 'Switchgear PO Number', aliases: ['Switchgear PO Number', 'Switchgears PO No.'], required: true },
    { key: 'Switchgear Date', label: 'Switchgear Date', aliases: ['Switchgear Date'], required: true },
    { key: 'Misc PO Number', label: 'Misc PO Number', aliases: ['Misc PO Number', 'Misc PO No.'], required: true },
    { key: 'Misc Date', label: 'Misc Date', aliases: ['Misc Date'], required: true }
  ],
  production: [
    { key: 'Responsible Job Engineer', label: 'Responsible Job engg. Name', aliases: ['Responsible Job Engineer', 'Responsible Job engg. Name'], required: true },
    { key: 'Responsible Fitter', label: 'Name of responsible Fiter', aliases: ['Responsible Fitter', 'Name of responsible Fiter'], required: true },
    { key: 'Responsible Wireman', label: 'Name of ressponsible wireman', aliases: ['Responsible Wireman', 'Name of ressponsible wireman'], required: true },
    { key: 'Testing Done By Engineer', label: 'Testing done by engg.', aliases: ['Testing Done By Engineer', 'Testing done by engg.'], required: true },
    { key: 'Actual Inspection Date', label: 'Actual Inspection date', aliases: ['Actual Inspection Date', 'Actual Inspection date'], required: true },
    { key: 'Compliance / Dispatch Clearance Date', label: 'Compliance / Dispatch clearance Date', aliases: ['Compliance / Dispatch Clearance Date', 'Compliance/ Dispatch clearence Date'], required: true },
    { key: 'Dispatch Date', label: 'Dispatch date', aliases: ['Dispatch Date', 'Dispatch date'], required: true }
  ]
};

const isNonEmptyValue = (val) => {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  return s !== '' && !['null', 'undefined', 'none', 'n/a', '-'].includes(s.toLowerCase());
};

/**
 * Extracts a department field value from nested department maps with legacy-bucket fallbacks.
 */
export const extractDepartmentFieldValue = (job, deptKey, fieldDef) => {
  if (!job || !fieldDef) return '';
  if (deptKey === 'marketing') {
    const direct = extractMarketingFieldValue(job, fieldDef);
    if (isNonEmptyValue(direct)) return String(direct).trim();

    const keyOrLabel = String(fieldDef.key || fieldDef.label || '').toLowerCase();
    const firstExcelRow =
      (Array.isArray(job.excelPanelRows) && job.excelPanelRows[0]) ||
      (Array.isArray(job.fields?.marketing?.excelPanelRows) && job.fields.marketing.excelPanelRows[0]) ||
      (Array.isArray(job.allDepartmentsData?.marketing?.excelPanelRows) && job.allDepartmentsData.marketing.excelPanelRows[0]) ||
      null;

    if (keyOrLabel.includes('panel name') || keyOrLabel.includes('name of panel') || keyOrLabel === 'panelname') {
      const fallbacks = [
        job.panelName,
        job.panel_name,
        job.fields?.marketing?.['Name of Panel'],
        job.fields?.marketing?.['Panel Name'],
        job.allDepartmentsData?.marketing?.['Name of Panel'],
        job.allDepartmentsData?.marketing?.['Panel Name'],
        firstExcelRow?.panelName,
        firstExcelRow?.['Name of Panel'],
        firstExcelRow?.['Panel Name'],
      ];
      const hit = fallbacks.find((v) => isNonEmptyValue(v));
      if (hit !== undefined) return String(hit).trim();
    }

    if (keyOrLabel.includes('panel type') || keyOrLabel.includes('type of panel') || keyOrLabel === 'paneltype') {
      const fallbacks = [
        job.panelType,
        job.panel_type,
        job.fields?.marketing?.['Type of Panel'],
        job.fields?.marketing?.['Panel Type'],
        job.allDepartmentsData?.marketing?.['Type of Panel'],
        job.allDepartmentsData?.marketing?.['Panel Type'],
        firstExcelRow?.panelType,
        firstExcelRow?.['Type of Panel'],
        firstExcelRow?.['Panel Type'],
      ];
      const hit = fallbacks.find((v) => isNonEmptyValue(v));
      if (hit !== undefined) return String(hit).trim();
    }

    return direct;
  }

  const candidates = [fieldDef.key, fieldDef.label, ...(fieldDef.aliases || [])].filter(Boolean);
  const bucketsToCheck = [deptKey];
  if (deptKey === 'design') bucketsToCheck.push('mechanical');
  if (deptKey === 'production') bucketsToCheck.push('dispatch', 'qc');

  const sources = [];
  bucketsToCheck.forEach((b) => {
    if (job.fields?.[b]) sources.push(job.fields[b]);
    if (job.allDepartmentsData?.[b]) sources.push(job.allDepartmentsData[b]);
  });
  sources.push(job);

  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const cand of candidates) {
      if (isNonEmptyValue(src[cand])) {
        return String(src[cand]).trim();
      }
    }
  }
  return '';
};

/**
 * Returns display labels of required fields missing for the given department.
 */
export const getMissingDepartmentFields = (job, deptKey, requiredFields) => {
  if (!job) return [];
  const defs = (requiredFields && requiredFields.length > 0)
    ? requiredFields
    : (DEFAULT_DEPARTMENT_REQUIRED_FIELDS[deptKey] || []);
  return defs
    .filter((def) => def.required !== false && !isNonEmptyValue(extractDepartmentFieldValue(job, deptKey, def)))
    .map((def) => def.label || def.key);
};

/**
 * Checks whether a given field key or label is marked required in the active department's required-fields list.
 */
export const isDepartmentFieldRequired = (fieldName, requiredFields = []) => {
  if (!fieldName || !Array.isArray(requiredFields) || requiredFields.length === 0) return false;
  const target = String(fieldName).trim().toLowerCase();
  return requiredFields.some((def) => {
    if (def.required === false) return false;
    const candidates = [def.key, def.label, ...(def.aliases || [])].filter(Boolean);
    return candidates.some((c) => String(c).trim().toLowerCase() === target);
  });
};
