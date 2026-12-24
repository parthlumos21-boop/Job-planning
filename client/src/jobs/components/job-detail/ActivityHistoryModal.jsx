import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import { formatActivityFieldLine } from '../../../utils/formatActivityValue';

export function ActivityEventItem({ evt }) {
  const isHandover =
    evt.type === 'HANDOVER' ||
    evt.action === 'JOB_HANDED_OVER' ||
    evt.action === 'HANDOVER_SUBMITTED';
  const isAccepted = evt.action === 'JOB_ACCEPTED';
  const isComment =
    evt.action === 'comment' ||
    evt.action === 'clarification_comment';
  const actionLabel = isHandover
    ? 'Job Handed Over'
    : isAccepted
    ? 'Handover Approved'
    : isComment
    ? (evt.action === 'clarification_comment' ? 'Clarification' : 'Comment')
    : (evt.action || evt.handover_type || 'Updated').replace(/_/g, ' ');
  const commentVisibility = String(evt.newValue?.visibility || evt.visibility || 'public').toLowerCase();
  const nv = evt.newValue && typeof evt.newValue === 'object' ? evt.newValue : {};
  const formatDeptLabel = (raw) => {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s.includes('purch') || s.includes('proc')) return 'Purchase';
    if (s.includes('mech')) return 'Mechanical';
    if (s.includes('elect') || s.includes('design')) return 'Design';
    if (s.includes('market')) return 'Marketing';
    if (s.includes('prod')) return 'Production';
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const senderName =
    evt.senderName ||
    nv.handedOverBy ||
    nv.fromUser ||
    evt.updated_by ||
    evt.performed_by ||
    evt.performedBy ||
    '';
  const senderDeptRaw =
    evt.senderDepartment ||
    evt.fromDepartment ||
    nv.fromDepartment ||
    nv.senderDepartment ||
    evt.department ||
    '';
  const senderDept = formatDeptLabel(senderDeptRaw);
  const toDeptRaw =
    evt.toDepartment ||
    nv.toDepartment ||
    nv.targetDepartment ||
    '';
  const toDeptLower = String(toDeptRaw).trim().toLowerCase();
  const toDept = formatDeptLabel(toDeptRaw);
  const receiverName =
    evt.assignedToUserName ||
    evt.targetAssignedUserName ||
    nv.assignedToUserName ||
    nv.targetAssignedUserName ||
    nv.responsibleEngineer ||
    (isAccepted ? nv.acceptedBy : '') ||
    (toDeptLower === 'marketing' ? (evt.receiverName || evt.responsibleEnggName) : evt.receiverName) ||
    '';
  const approverName = String(
    nv.acceptedBy ||
      evt.acceptedBy ||
      evt.senderName ||
      evt.performed_by ||
      evt.performedBy ||
      ''
  ).trim();
  const transferLine = isAccepted && approverName
    ? `${approverName} accepted the job · Approved by ${approverName}`
    : isHandover && senderName
      ? `${senderName}${senderDept ? ` (${senderDept})` : ''}${
          receiverName || toDept
            ? ` → ${receiverName || toDept || 'Not Assigned'}${receiverName && toDept ? ` (${toDept})` : ''}`
            : ''
        }`
      : '';
  let sanitizedNotes = '';
  if (typeof evt.notes === 'string' && evt.notes.trim()) {
    const trimmedNotes = evt.notes.trim();
    const fieldPrefixMatch = trimmedNotes.match(/^([a-zA-Z0-9_ -]+):\s*(\[[\s\S]*|\{[\s\S]*)$/);
    if (fieldPrefixMatch) {
      sanitizedNotes = formatActivityFieldLine(fieldPrefixMatch[1].trim(), fieldPrefixMatch[2].trim());
    } else if (/^excelpanelschedule\s*:/i.test(trimmedNotes)) {
      sanitizedNotes = formatActivityFieldLine(
        'excelPanelSchedule',
        trimmedNotes.replace(/^excelpanelschedule\s*:\s*/i, '')
      );
    } else {
      sanitizedNotes = trimmedNotes;
    }
  }
  const detailText =
    (evt.newValue?.field ? formatActivityFieldLine(evt.newValue.field, evt.newValue.value) : '') ||
    sanitizedNotes ||
    (evt.toDepartment ? `To ${evt.toDepartment}` : '') ||
    evt.reason ||
    '';
  const ts = evt.timestamp || evt.created_at;

  return (
    <li className="pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0 space-y-1 text-[11px]">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <span className="text-slate-900 font-bold break-words">
            • {actionLabel}
          </span>
          {(isHandover || isAccepted) && evt.status && (
            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 shrink-0">
              {evt.status}
            </span>
          )}
          {isComment && (
            <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${
              commentVisibility === 'private'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-[#F1F5F9] text-[#C8102E] border-[#C8102E]/20'
            }`}>
              {commentVisibility === 'private' ? 'Private' : 'Public'}
            </span>
          )}
        </div>
        <span className="text-slate-400 shrink-0 sm:whitespace-nowrap text-[10px] pl-2.5 sm:pl-0">
          {ts
            ? new Date(ts).toLocaleString('en-GB', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
              })
            : '—'}
        </span>
      </div>
      {transferLine && (
        <p className="text-[11px] font-semibold text-slate-800 pl-2.5 break-words">
          {transferLine}
        </p>
      )}
      {detailText && (
        <p className="text-slate-600 pl-2.5 break-words">{detailText}</p>
      )}
      {!isHandover && !isAccepted && senderName && (
        <p className="text-[10px] text-slate-400 pl-2.5">
          {isComment
            ? `From ${senderName}${receiverName ? ` → To ${receiverName}` : ''}`
            : `By ${senderName}`}
        </p>
      )}
    </li>
  );
}

export default function ActivityHistoryModal({ isOpen, onClose, events = [], jobNo }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const displayJobNo = String(jobNo || '').replace(/^#+/, '').trim();

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[88dvh] sm:max-h-[82dvh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
              <History size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                  Activity &amp; Updates History
                </h3>
                {displayJobNo && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 shrink-0">
                    Job #{displayJobNo}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {events.length} chronological record{events.length === 1 ? '' : 's'} (newest first)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
            aria-label="Close activity history"
          >
            <X size={17} />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0">
          {events.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-8">No activity recorded yet.</p>
          ) : (
            <ul className="space-y-3">
              {events.map((evt, idx) => (
                <ActivityEventItem key={`${evt.type || 'evt'}-${evt.id || idx}`} evt={evt} />
              ))}
            </ul>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
