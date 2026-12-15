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

const KNOWN_DISPLAY_NAMES = {
  kevalvshah: 'Keval V Shah',
  keval: 'Keval V Shah',
  'keval v shah': 'Keval V Shah'
};

export function formatUserDisplayName(user) {
  const rawName = String(user?.name || '').trim();
  const rawUsername = String(user?.username || '').trim();
  const lookup = (rawName || rawUsername).toLowerCase();
  if (KNOWN_DISPLAY_NAMES[lookup]) {
    return KNOWN_DISPLAY_NAMES[lookup];
  }
  return rawName || rawUsername || 'User';
}
