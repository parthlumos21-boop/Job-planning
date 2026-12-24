export function normalizeDepartmentKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'marketing';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || s.includes('design')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  return s;
}

export function isAdminRole(user) {
  const role = String(user?.role || '').trim().toLowerCase();
  return role === 'admin' || role === 'superadmin' || role === 'executive';
}

export function getUserPrimaryDepartment(user) {
  const list =
    Array.isArray(user?.departments) && user.departments.length > 0
      ? user.departments
      : [user?.department];
  return normalizeDepartmentKey(list[0]);
}

export function buildJobDetailUrl(jobId, user, explicitDept = '') {
  const admin = isAdminRole(user);
  const dept = admin
    ? normalizeDepartmentKey(explicitDept || getUserPrimaryDepartment(user))
    : getUserPrimaryDepartment(user);
  const encodedDept = encodeURIComponent(dept);
  return admin
    ? `/admin/jobs/${jobId}?department=${encodedDept}`
    : `/jobs/${jobId}?department=${encodedDept}`;
}
