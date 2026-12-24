import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Activity, Clock, RefreshCw, Search, X } from 'lucide-react';
import api from '../../services/api';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { normalizeDepartment } from '../LiveActivityDashboard';

export function formatActivityTimestamp(ts, includeSeconds = false) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: includeSeconds ? 'numeric' : undefined
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: includeSeconds ? '2-digit' : undefined,
    hour12: true
  });
  return `${datePart}, ${timePart}`;
}

export function formatRelativeTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatLoggedDuration(act) {
  const hrs = act?.sessionHours ?? act?.loggedHours ?? act?.hours;
  if (hrs !== undefined && hrs !== null && Number(hrs) > 0) {
    return `${Number(hrs)}h`;
  }
  const mins = act?.durationMinutes ?? act?.duration_minutes;
  if (mins !== undefined && mins !== null && Number(mins) > 0) {
    return `${Number(mins)}m`;
  }
  return '';
}

export function matchesDepartmentActivity(act, deptKey) {
  if (!act || !deptKey) return false;
  if (normalizeDepartment(act.department) === deptKey) return true;
  const nv = act.newValue && typeof act.newValue === 'object' ? act.newValue : {};
  const toRaw = nv.toDepartment || nv.to_department || act.toDepartment;
  return Boolean(toRaw && normalizeDepartment(toRaw) === deptKey);
}

import { formatActivityFieldLine } from '../../utils/formatActivityValue';

export function formatActivitySummary(act) {
  if (!act) return '';
  const actionKey = String(act.action || '').toUpperCase();
  const nv = act.newValue && typeof act.newValue === 'object' ? act.newValue : {};
  const performer = String(nv.senderName || act.performedBy || act.performed_by || act.updated_by || 'System').trim();

  if (actionKey === 'FIELD_UPDATED' && nv.field) {
    return `${performer} — ${formatActivityFieldLine(nv.field, nv.value)}`;
  }

  if (actionKey === 'DELAY_REPORTED') {
    const dDays = Number(nv.delayDays || 0);
    const reason = String(nv.reason || '').trim();
    const remarks = String(nv.remarks || '').trim();
    const detail = [reason, remarks].filter(Boolean).join(' — ');
    return `Overdue reason${dDays > 0 ? ` (${dDays}d)` : ''}${detail ? `: ${detail}` : ''}`;
  }

  if (actionKey.includes('HAND') || actionKey.includes('RETURN') || actionKey.includes('ACCEPT')) {
    const toRaw = nv.toDepartment || nv.to_department || act.toDepartment || '';
    const receiver = String(
      nv.receiverName ||
      nv.responsible_engg ||
      nv.responsibleEngineer ||
      nv.targetAssignedUserName ||
      toRaw ||
      ''
    ).trim();
    const isReturn = actionKey.includes('RETURN');
    const isAccept = actionKey.includes('ACCEPT');
    const isHandover = actionKey.includes('HAND');
    const approver = String(nv.acceptedBy || performer).trim();

    if (isAccept) {
      return `${approver} accepted the Job`;
    }
    if (isHandover) {
      const target = receiver || toRaw;
      return target
        ? `${performer} completed & handed over to ${target}`
        : `${performer} completed & handed over this job`;
    }

    const whoFlow = isReturn
      ? (receiver ? `${performer} returned job to ${receiver}` : `${performer} returned this job`)
      : (receiver ? `${performer} → ${receiver}` : performer);
    const deptFlow = toRaw ? `${nv.fromDepartment || act.department || ''} → ${toRaw}` : '';
    const handoverOpt = String(nv.handoverStatus || '').trim();
    const handoverOptBy = String(nv.handoverStatusBy || approver || performer || '').trim();
    const handoverOptLabel = handoverOpt
      ? (handoverOptBy ? `${handoverOpt} by ${handoverOptBy}` : handoverOpt)
      : '';
    const note = String(act.notes || nv.remarks || nv.note || '').trim();
    const isGenericNote = note === 'Job successfully handed over to the responsible engineer.' || note.startsWith('Approved by ');
    return [whoFlow, deptFlow, handoverOptLabel, !isGenericNote ? note : ''].filter(Boolean).join(' · ');
  }

  if (actionKey.includes('COMPLET')) {
    const dept = act.department ? ` · ${act.department}` : '';
    const note = String(act.notes || nv.note || nv.explanation || '').trim();
    return note ? `${performer} completed this job${dept} — ${note}` : `${performer} completed this job${dept}`;
  }

  const note = String(act.notes || nv.note || nv.explanation || '').trim();
  return note ? `${performer} — ${note}` : performer;
}

export default function DepartmentActivityModal({
  isOpen,
  onClose,
  deptKey,
  deptName,
  initialActivities = []
}) {
  const navigate = useNavigate();
  const [items, setItems] = useState(initialActivities);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  const loadFullLog = async () => {
    try {
      setLoading(true);
      const res = await api.get('/jobs/activities/all?limit=250');
      const raw = res.data?.activities || [];
      setItems(raw.filter((a) => matchesDepartmentActivity(a, deptKey)));
    } catch {
      setItems(initialActivities);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setItems(initialActivities);
    setQuery('');
    loadFullLog();
  }, [isOpen, deptKey]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((act) => {
      const jobNo = cleanJobNo(act.jobNo || '').toLowerCase();
      const action = String(act.action || '').toLowerCase();
      const user = String(act.performedBy || act.performed_by || act.updated_by || '').toLowerCase();
      const notes = String(act.notes || '').toLowerCase();
      return jobNo.includes(q) || action.includes(q) || user.includes(q) || notes.includes(q);
    });
  }, [items, query]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-2 sm:p-6 bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88dvh] sm:max-h-[82dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#C8102E] text-white flex items-center justify-center shrink-0">
              <Activity size={14} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {deptName} Activity Log
              </h3>
              <p className="text-[11px] text-slate-500">
                Showing {filteredItems.length} {filteredItems.length === 1 ? 'entry' : 'entries'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={loadFullLog}
              disabled={loading}
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#C8102E] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
              title="Refresh Activity Log"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-[#C8102E]' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-2.5 border-b border-slate-100 bg-white">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by job no, user, action, or notes..."
              className="w-full pl-8 pr-8 h-8.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                title="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Activity List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2 divide-y divide-slate-100">
          {loading && filteredItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              <RefreshCw size={20} className="animate-spin text-[#C8102E] mx-auto mb-2" />
              Loading {deptName.toLowerCase()} activity log...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No {deptName.toLowerCase()} activity entries found.
            </div>
          ) : (
            filteredItems.map((act, idx) => {
              const duration = formatLoggedDuration(act);
              const fullTs = formatActivityTimestamp(act.timestamp, true);
              const relTs = formatRelativeTime(act.timestamp);
              const performer = act.performedBy || act.performed_by || act.updated_by || 'System';

              return (
                <div key={act.id || idx} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {act.jobNo && (
                        act.jobId ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              navigate(`/jobs/${act.jobId}?department=${encodeURIComponent(deptKey)}`);
                            }}
                            className="text-[11px] font-bold text-[#C8102E] bg-[#F8FAFC] hover:bg-[#E2E2FF] px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                          >
                            Job {cleanJobNo(act.jobNo)}
                          </button>
                        ) : (
                          <span className="text-[11px] font-bold text-[#C8102E] bg-[#F8FAFC] px-1.5 py-0.5 rounded">
                            Job {cleanJobNo(act.jobNo)}
                          </span>
                        )
                      )}
                      <span className="text-xs font-semibold text-slate-900">
                        {String(act.action || 'Updated').replace(/_/g, ' ')}
                      </span>
                      {duration && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                          <Clock size={10} />
                          {duration}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 break-words">
                      {formatActivitySummary(act)}
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0 text-[10px] text-slate-500 whitespace-nowrap">
                    {fullTs && <div className="font-semibold text-slate-700">{fullTs}</div>}
                    {relTs && <div className="text-slate-400">{relTs}</div>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
