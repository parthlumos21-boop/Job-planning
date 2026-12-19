/**
 * Safely parses a JSON or Python-repr list/dict string (e.g. "[{'qty': 1, ...}]").
 */
function tryParseScheduleArray(rawValue) {
  if (Array.isArray(rawValue)) return rawValue;
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed.startsWith('[')) return null;

  // Try standard JSON first
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Fallback: regex extraction for Python repr strings containing single quotes
  }

  const jobNoMatches = trimmed.match(/'jobNo'\s*:\s*'[^']*'/g) || [];
  const qtyMatches = trimmed.match(/'qty'\s*:\s*(\d+(?:\.\d+)?)/g) || [];
  const handoverMatches = trimmed.match(/'handedOverTo'\s*:\s*'([^']+)'/g) || [];

  if (jobNoMatches.length > 0 || qtyMatches.length > 0) {
    const totalQty = qtyMatches.reduce((sum, m) => {
      const num = Number(m.split(':')[1]?.trim());
      return sum + (Number.isFinite(num) ? num : 0);
    }, 0);
    const recipients = Array.from(
      new Set(
        handoverMatches
          .map((m) => {
            const match = m.match(/'handedOverTo'\s*:\s*'([^']+)'/);
            return match ? match[1].trim() : '';
          })
          .filter(Boolean)
      )
    );
    return {
      __parsedSummary: true,
      rowCount: Math.max(jobNoMatches.length, qtyMatches.length),
      totalQty,
      handedOverCount: handoverMatches.length,
      recipients,
    };
  }
  return null;
}

/**
 * Formats a FIELD_UPDATED activity line cleanly without ever dumping raw JSON arrays/objects.
 */
export function formatActivityFieldLine(fieldName, rawValue) {
  const field = String(fieldName || '').trim();
  const fieldLower = field.toLowerCase();

  // Special clean summary for excelPanelSchedule / Marketing Details
  if (fieldLower === 'excelpanelschedule' || fieldLower === 'marketingdetails') {
    const parsed = tryParseScheduleArray(rawValue);
    if (parsed && parsed.__parsedSummary) {
      const parts = [
        `${parsed.rowCount} row${parsed.rowCount === 1 ? '' : 's'}`,
        `Total Qty: ${parsed.totalQty}`,
      ];
      if (parsed.handedOverCount > 0) {
        const who = parsed.recipients.length > 0 ? ` to ${parsed.recipients.join(', ')}` : '';
        parts.push(`${parsed.handedOverCount} handed over${who}`);
      }
      return `Marketing Details updated — ${parts.join(' · ')}`;
    }
    if (Array.isArray(parsed)) {
      const rowCount = parsed.length;
      const totalQty = parsed.reduce((sum, r) => sum + (Number(r?.qty) || 0), 0);
      const handedOverRows = parsed.filter((r) => Boolean(r?.handedOverTo || r?.handoverStatus));
      const recipients = Array.from(
        new Set(handedOverRows.map((r) => String(r?.handedOverTo || '').trim()).filter(Boolean))
      );
      const parts = [
        `${rowCount} row${rowCount === 1 ? '' : 's'}`,
        `Total Qty: ${totalQty}`,
      ];
      if (handedOverRows.length > 0) {
        const who = recipients.length > 0 ? ` to ${recipients.join(', ')}` : '';
        parts.push(`${handedOverRows.length} handed over${who}`);
      }
      return `Marketing Details updated — ${parts.join(' · ')}`;
    }
    return 'Marketing Details updated';
  }

  // Generic array safety
  if (Array.isArray(rawValue)) {
    return `${field}: ${rawValue.length} item${rawValue.length === 1 ? '' : 's'} updated`;
  }

  // Generic object safety
  if (rawValue && typeof rawValue === 'object') {
    const keys = Object.keys(rawValue);
    return `${field}: ${keys.length} field${keys.length === 1 ? '' : 's'} updated`;
  }

  const str = rawValue !== undefined && rawValue !== null ? String(rawValue).trim() : '';
  if (!str) return `${field}: —`;

  // Guard against raw serialized Python/JSON array blobs leaking into timeline text
  if ((str.startsWith('[{') || str.startsWith('{"')) && str.length > 100) {
    return `${field} updated`;
  }
  if (str.length > 140) {
    return `${field}: ${str.slice(0, 140)}…`;
  }
  return `${field}: ${str}`;
}
