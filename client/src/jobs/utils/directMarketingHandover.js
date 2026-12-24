import api from '../../services/api';

let cachedRohit = null;

/**
 * Dynamically resolves Rohit (Electrical Design) from /users with session caching.
 * Never hardcodes a database user ID so it works identically on local and VPS.
 */
export async function resolveRohitDesignUser() {
  if (cachedRohit) return cachedRohit;
  try {
    const res = await api.get('/users');
    const list = Array.isArray(res.data?.users)
      ? res.data.users
      : Array.isArray(res.data)
        ? res.data
        : [];
    const match =
      list.find((u) => {
        const name = String(u?.name || '').toLowerCase();
        const uname = String(u?.username || '').toLowerCase();
        const depts = (Array.isArray(u?.departments) ? u.departments : []).map((d) =>
          String(d || '').toLowerCase()
        );
        const isDesign = depts.some((d) => d === 'design' || d.includes('elect'));
        return isDesign && (name.includes('rohit') || uname.includes('rohit'));
      }) ||
      list.find((u) => {
        const name = String(u?.name || '').toLowerCase();
        const uname = String(u?.username || '').toLowerCase();
        return name.includes('rohit') || uname.includes('rohit');
      });

    if (match) {
      cachedRohit = {
        id: match.id ?? match._id,
        name: String(match.name || match.username || 'Rohit').trim(),
      };
      return cachedRohit;
    }
  } catch {
    // fallback gracefully to name-based routing
  }
  return { id: null, name: 'Rohit' };
}

/**
 * Returns true if the user belongs to Marketing (or is handing over from Marketing).
 */
export function isMarketingHandoverSource(user, fromDepartment = '') {
  const src = String(fromDepartment || '').trim().toLowerCase();
  if (src.includes('market')) return true;
  const depts = (Array.isArray(user?.departments) ? user.departments : []).map((d) =>
    String(d || '').trim().toLowerCase()
  );
  return depts.some((d) => d.includes('market'));
}

/**
 * Submits a direct handover from Marketing to Rohit (Electrical Design) without opening a popup.
 */
export async function submitDirectMarketingToRohitHandover(job, notesOverride = '', extra = {}) {
  const targetId = job?.id ?? job?.externalId;
  if (!targetId) {
    throw new Error('Job ID is missing.');
  }
  const rohit = await resolveRohitDesignUser();
  const payload = {
    targetDepartment: 'design',
    fromDepartment: 'marketing',
    responsibleEngineer: rohit.name,
    targetAssignedUserName: rohit.name,
    ...(rohit.id ? { targetAssignedUserId: rohit.id } : {}),
    ...(Array.isArray(extra.handedOverRows) && extra.handedOverRows.length > 0
      ? { handedOverRows: extra.handedOverRows }
      : {}),
    ...(Array.isArray(extra.selectedJobNos) && extra.selectedJobNos.length > 0
      ? { selectedJobNos: extra.selectedJobNos }
      : {}),
    checklist: {
      coreVerified: true,
      poVerified: true,
    },
    notes: notesOverride || `Direct handover from Marketing to ${rohit.name} (Electrical Design)`,
  };
  const res = await api.post(`/jobs/${targetId}/handover/submit`, payload);
  return {
    data: res.data,
    rohitName: rohit.name,
  };
}
