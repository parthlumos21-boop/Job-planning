/**
 * Centralized role and identity helpers used across routing, navigation, and dashboards.
 */

export function isKevalUser(user) {
  const username = (user?.username || '').trim().toLowerCase();
  const name = (user?.name || '').trim().toLowerCase();
  return (
    username === 'keval v shah' ||
    username === 'keval' ||
    username === 'kevalvshah' ||
    name === 'keval v shah' ||
    name === 'keval' ||
    name === 'kevalvshah'
  );
}

export function isAdminUser(user) {
  const role = (user?.role || '').trim().toLowerCase();
  return (
    role === 'admin' ||
    role === 'executive' ||
    role === 'superadmin' ||
    isKevalUser(user)
  );
}
