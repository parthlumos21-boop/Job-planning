/**
 * Formats an ISO date string (YYYY-MM-DD or full ISO timestamp) as DD-MM-YYYY.
 * Returns fallback ('—') when empty.
 */
export function formatDateDMY(value, fallback = '—') {
  if (!value) return fallback;
  const str = String(value).trim();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, year, month, day] = match;
    return `${day}-${month}-${year}`;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return str || fallback;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}
