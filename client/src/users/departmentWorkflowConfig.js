export const CORE_DEPT_WORKFLOW = [
  {
    key: 'purchase',
    aliases: ['purchase', 'procurement'],
    label: 'Procurement',
    step: 1,
    tagline: 'Purchase & Material Readiness',
    dailyWork: 'Track pending materials, raise purchase orders, confirm vendor delivery dates, and hand ready stock to Production.',
    mainScreens: ['Material Dashboard', 'Material Master', 'Alerts & Reports', 'Active Tasks'],
    handoffTo: 'Production',
    accent: {
      card: 'bg-blue-50/70 border-blue-200',
      badge: 'bg-blue-600 text-white',
      text: 'text-blue-700',
      ring: 'ring-blue-400',
    },
  },
  {
    key: 'production',
    aliases: ['production', 'assembly'],
    label: 'Production',
    step: 2,
    tagline: 'Assembly & Execution',
    dailyWork: 'Receive materials from Warehouse, assemble switchgear panels, log consumption, and forward completed panels for inspection.',
    mainScreens: ['Production Dashboard', 'Bulk Material Transfer', 'Active Tasks', 'Records History'],
    handoffTo: 'QC',
    accent: {
      card: 'bg-amber-50/70 border-amber-200',
      badge: 'bg-amber-600 text-white',
      text: 'text-amber-800',
      ring: 'ring-amber-400',
    },
  },
  {
    key: 'qc',
    aliases: ['qc', 'quality'],
    label: 'QC',
    step: 3,
    tagline: 'Quality Inspection & Approval',
    dailyWork: 'Inspect finished panels, verify BOM and safety tests, approve reusable/scrap returns, and clear panels for Dispatch.',
    mainScreens: ['Production Dashboard', 'Active Tasks', 'Records History'],
    handoffTo: 'Dispatch',
    accent: {
      card: 'bg-violet-50/70 border-violet-200',
      badge: 'bg-violet-600 text-white',
      text: 'text-violet-700',
      ring: 'ring-violet-400',
    },
  },
  {
    key: 'dispatch',
    aliases: ['dispatch', 'logistics'],
    label: 'Dispatch',
    step: 4,
    tagline: 'Packing, Delivery & Handover',
    dailyWork: 'Confirm QC clearance, prepare packing lists and delivery documents, dispatch panels, and complete customer handover.',
    mainScreens: ['Dashboard', 'Active Tasks', 'Records History', 'Stock Ledger'],
    handoffTo: 'Customer Delivery',
    accent: {
      card: 'bg-emerald-50/70 border-emerald-200',
      badge: 'bg-emerald-600 text-white',
      text: 'text-emerald-700',
      ring: 'ring-emerald-400',
    },
  },
];

export const USER_PERMISSION_ITEMS = [
  { key: 'view_dashboard_tasks', label: 'View Dashboard & Own Tasks', defaults: { user: true, executive: true, admin: true } },
  { key: 'update_workflow_status', label: 'Update Procurement / Production / QC / Dispatch Status', defaults: { user: true, executive: true, admin: true } },
  { key: 'material_master_stock_view', label: 'Material Master & Stock View', defaults: { user: true, executive: true, admin: true } },
  { key: 'approve_imports_transfers', label: 'Approve Excel Imports & Bulk Transfers', defaults: { user: false, executive: true, admin: true } },
  { key: 'release_reservations_delete', label: 'Release Reservations & Bulk Delete', defaults: { user: false, executive: false, admin: true } },
  { key: 'edit_map_locations', label: 'Edit Warehouse & Job Site Map Locations', defaults: { user: false, executive: false, admin: true } },
  { key: 'stock_ledger_reports_exports', label: 'Stock Ledger, Reports & Excel Exports', defaults: { user: false, executive: true, admin: true } },
];

export function resolvePermissionsForUser(role = 'user', accessProfile = {}) {
  const r = String(role || 'user').trim().toLowerCase();
  const roleKey = r === 'admin' || r === 'superadmin' ? 'admin' : r === 'executive' ? 'executive' : 'user';
  const overrides = (accessProfile && typeof accessProfile.permissions === 'object' && accessProfile.permissions) || {};
  const result = {};
  for (const item of USER_PERMISSION_ITEMS) {
    result[item.key] = typeof overrides[item.key] === 'boolean' ? overrides[item.key] : Boolean(item.defaults[roleKey]);
  }
  return result;
}

export const ROLE_PERMISSION_MATRIX = [
  { capability: 'View Dashboard & Own Tasks', user: true, admin: true, executive: true },
  { capability: 'Update Procurement / Production / QC / Dispatch Status', user: true, admin: true, executive: true },
  { capability: 'Material Master & Stock View', user: true, admin: true, executive: true },
  { capability: 'Approve Excel Imports & Bulk Transfers', user: false, admin: true, executive: true },
  { capability: 'Release Reservations & Bulk Delete', user: false, admin: true, executive: false },
  { capability: 'Edit Warehouse & Job Site Map Locations', user: false, admin: true, executive: false },
  { capability: 'Stock Ledger, Reports & Excel Exports', user: false, admin: true, executive: true },
  { capability: 'Manage Users & Per-User Access (Keval Sir)', user: false, admin: true, executive: false },
];

export const ROLE_PLAIN_SCREENS = {
  user: ['Dashboard', 'Active Tasks', 'Records History', 'Warehouse View'],
  executive: ['Dashboard', 'All Departments', 'Material Dashboard', 'Stock Ledger', 'Alerts & Reports'],
  admin: ['Full Access: All Departments', 'Material Dashboard', 'Bulk Material Transfer', 'Approve & Delete Actions', 'User Management'],
};

export function matchDeptWorkflowKey(rawDept = '') {
  const clean = String(rawDept || '').trim().toLowerCase();
  for (const step of CORE_DEPT_WORKFLOW) {
    if (step.aliases.some((a) => clean.includes(a))) return step.key;
  }
  return clean;
}
