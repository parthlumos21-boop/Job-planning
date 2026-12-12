import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X, ExternalLink, ArrowLeft, MessageSquare, AlertTriangle
} from 'lucide-react';
import api from '../../services/api';
import { cleanJobNo } from '../../config/marketingFormConfig';

const DEPT_ORDER = [
  { key: 'marketing', label: 'Marketing', accent: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  { key: 'design', label: 'Design – Electrical', accent: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  { key: 'mechanical', label: 'Design – Mechanical', accent: 'text-purple-800 bg-purple-50 border-purple-200' },
  { key: 'purchase', label: 'Procurement', accent: 'text-amber-800 bg-amber-50 border-amber-200' },
  { key: 'production', label: 'Production', accent: 'text-rose-800 bg-rose-50 border-rose-200' },
  { key: 'qc', label: 'Quality Control', accent: 'text-cyan-800 bg-cyan-50 border-cyan-200' },
  { key: 'dispatch', label: 'Dispatch', accent: 'text-teal-800 bg-teal-50 border-teal-200' }
];

const DEPT_META_MAP = DEPT_ORDER.reduce((acc, d) => {
  acc[d.key] = d;
  return acc;
}, {});

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('qc') || s.includes('quality')) return 'qc';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod')) return 'production';
  if (s.includes('market')) return 'marketing';
  return s;
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatTime12(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function formatDateTime(ts, fallback = '—') {
  if (!ts) return fallback;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return fallback;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });
}

function formatCompactDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs === 0) return `${mins} min`;
  return `${hrs}h ${mins}m`;
}

function getStatusChipClass(statusEnum) {
  switch (statusEnum) {
    case 'completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'active':
      return 'bg-red-50 text-[#9E0B22] border-red-200';
    case 'on_hold':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'overdue':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export default function ActiveJobTimelineDrawer({
  job,
  loading,
  timelineDetail,
  historyEvents = [],
  nowMs,
  lastUpdated,
  connectionState = 'connected',
  onClose
}) {
  const [commentsCount, setCommentsCount] = useState(0);
  const [nowMarkerMs, setNowMarkerMs] = useState(() => Date.now());

  // Update NOW marker every 30 seconds
  useEffect(() => {
    setNowMarkerMs(Date.now());
    const id = setInterval(() => setNowMarkerMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!job?.id) return;
    let cancelled = false;
    api
      .get(`/jobs/${job.id}/comments`)
      .then((res) => {
        if (!cancelled) {
          const cLen = Array.isArray(res.data?.comments) ? res.data.comments.length : 0;
          const clLen = Array.isArray(res.data?.clarifications) ? res.data.clarifications.length : 0;
          setCommentsCount(cLen + clLen);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [job?.id]);

  const liveElapsedSeconds = useMemo(() => {
    if (!job) return 0;
    if (!job.isRunning) return job.baseElapsedSeconds || 0;
    const delta = Math.max(0, Math.floor((nowMs - (job.fetchedAtMs || nowMs)) / 1000));
    return (job.baseElapsedSeconds || 0) + delta;
  }, [job, nowMs]);

  const departmentRows = useMemo(() => {
    if (!job) return [];
    const sessions = Array.isArray(timelineDetail?.sessions) ? timelineDetail.sessions : [];
    const handovers = Array.isArray(job.handoverHistory) ? job.handoverHistory : [];
    const engineersMap = job.engineers && typeof job.engineers === 'object' ? job.engineers : {};
    const deptStatusMap = job.departmentStatus && typeof job.departmentStatus === 'object' ? job.departmentStatus : {};
    const currentKey = normalizeDeptKey(job.currentDepartmentKey || job.currentDepartment);

    const rows = [];
    DEPT_ORDER.forEach(({ key, label, accent }) => {
      const deptSessions = sessions.filter((s) => normalizeDeptKey(s.department) === key);
      const deptHandoversFrom = handovers.filter((h) => normalizeDeptKey(h.senderDepartment) === key);
      const deptHandoversTo = handovers.filter((h) => normalizeDeptKey(h.toDepartment) === key);
      const deptEvents = historyEvents.filter(
        (e) => normalizeDeptKey(e.department || e.senderDepartment || e.toDepartment) === key
      );
      const assignedList = Array.isArray(engineersMap[key]) ? engineersMap[key].filter(Boolean) : [];
      const statusVal = String(deptStatusMap[key] || '').toLowerCase();
      const isCurrent = key === currentKey;
      const plannedStartAt = isCurrent ? job.plannedStartAt : null;
      const plannedEndAt = isCurrent ? (job.plannedEndAt || job.deliveryDate) : null;
      const hasPlanned = Boolean(plannedStartAt || plannedEndAt) && isCurrent;

      const isRelevant =
        isCurrent ||
        deptSessions.length > 0 ||
        deptHandoversFrom.length > 0 ||
        deptHandoversTo.length > 0 ||
        deptEvents.length > 0 ||
        assignedList.length > 0 ||
        statusVal === 'completed' ||
        statusVal === 'in_progress' ||
        hasPlanned;

      if (!isRelevant) return;

      let startTs = null;
      let endTs = null;
      let durationSecs = 0;

      if (deptSessions.length > 0) {
        const starts = deptSessions.map((s) => s.startedAt).filter(Boolean).sort();
        const ends = deptSessions.map((s) => s.endedAt).filter(Boolean).sort();
        startTs = starts[0] || null;
        endTs = deptSessions.some((s) => !s.endedAt) ? null : (ends[ends.length - 1] || null);
        durationSecs = deptSessions.reduce((sum, s) => sum + (Number(s.durationSeconds) || 0), 0);
      }

      if (!endTs && deptHandoversFrom.length > 0) {
        endTs = deptHandoversFrom[0]?.handoverDate || null;
      }
      if (!startTs && deptHandoversTo.length > 0) {
        startTs = deptHandoversTo[deptHandoversTo.length - 1]?.handoverDate || null;
      }
      if (isCurrent && !startTs) {
        startTs = job.actualStartAt || null;
      }
      if (isCurrent && durationSecs === 0 && startTs) {
        durationSecs = liveElapsedSeconds;
      }

      const workerName =
        assignedList.join(', ') ||
        deptHandoversTo[0]?.receiverName ||
        deptHandoversFrom[0]?.senderName ||
        'Unassigned';

      // Real status enum: planned | active | completed | on_hold | overdue
      const isCompleted = deptHandoversFrom.length > 0 || statusVal === 'completed';
      const isOnHold = !isCompleted && isCurrent && (
        String(job.status || '').toLowerCase().includes('paus') ||
        String(job.status || '').toLowerCase().includes('hold')
      );
      const isActive = !isCompleted && !isOnHold && ((isCurrent && job.isRunning) || statusVal === 'in_progress');

      const plannedStartMs = plannedStartAt && !isNaN(new Date(plannedStartAt).getTime()) ? new Date(plannedStartAt).getTime() : null;
      const plannedEndMs = plannedEndAt && !isNaN(new Date(plannedEndAt).getTime()) ? new Date(plannedEndAt).getTime() : null;
      const isOverdue = !isCompleted && plannedEndMs !== null && nowMarkerMs > plannedEndMs;
      const overdueSeconds = isOverdue ? Math.max(0, Math.floor((nowMarkerMs - plannedEndMs) / 1000)) : 0;

      const isWaitingBetweenPlanned =
        !isCompleted &&
        !isActive &&
        !isOnHold &&
        !isOverdue &&
        !startTs &&
        plannedStartMs !== null &&
        nowMarkerMs > plannedStartMs &&
        (plannedEndMs === null || nowMarkerMs <= plannedEndMs);

      let statusEnum = 'planned';
      let statusLabel = isWaitingBetweenPlanned ? 'Waiting' : 'Planned';
      if (isCompleted) {
        statusEnum = 'completed';
        statusLabel = 'Completed';
      } else if (isOverdue) {
        statusEnum = 'overdue';
        statusLabel = 'Overdue';
      } else if (isOnHold) {
        statusEnum = 'on_hold';
        statusLabel = 'On hold';
      } else if (isActive) {
        statusEnum = 'active';
        statusLabel = 'Active';
      }

      rows.push({
        key,
        label,
        accent,
        workerName,
        startTs,
        endTs,
        durationSecs,
        statusEnum,
        statusLabel,
        isCurrent,
        isCompleted,
        isOnHold,
        isActive,
        isOverdue,
        overdueSeconds,
        plannedStartAt,
        plannedEndAt
      });
    });

    return rows;
  }, [job, timelineDetail, historyEvents, liveElapsedSeconds, nowMarkerMs]);

  // Axis range = earliest planned/actual start to latest planned/actual end, rounded to whole hours
  const timelineBounds = useMemo(() => {
    if (!job) return null;
    const timestamps = [];
    if (job.plannedStartAt) timestamps.push(new Date(job.plannedStartAt).getTime());
    if (job.plannedEndAt) timestamps.push(new Date(job.plannedEndAt).getTime());
    if (job.actualStartAt) timestamps.push(new Date(job.actualStartAt).getTime());
    if (job.actualEndAt) timestamps.push(new Date(job.actualEndAt).getTime());
    departmentRows.forEach((r) => {
      if (r.plannedStartAt) timestamps.push(new Date(r.plannedStartAt).getTime());
      if (r.plannedEndAt) timestamps.push(new Date(r.plannedEndAt).getTime());
      if (r.startTs) timestamps.push(new Date(r.startTs).getTime());
      if (r.endTs) timestamps.push(new Date(r.endTs).getTime());
    });
    const valid = timestamps.filter((t) => !isNaN(t));
    if (valid.length === 0) return null;

    const rawMin = Math.min(...valid);
    const rawMax = Math.max(...valid, nowMarkerMs);
    const minDate = new Date(rawMin);
    minDate.setMinutes(0, 0, 0);
    const maxDate = new Date(rawMax);
    maxDate.setMinutes(0, 0, 0);
    if (maxDate.getTime() < rawMax) maxDate.setHours(maxDate.getHours() + 1);

    const minTs = minDate.getTime();
    const maxTs = Math.max(minTs + 3600000, maxDate.getTime());
    return { minTs, maxTs, span: maxTs - minTs };
  }, [job, departmentRows, nowMarkerMs]);

  const hourlyTicks = useMemo(() => {
    if (!timelineBounds) return [];
    const totalHours = Math.max(1, Math.round(timelineBounds.span / 3600000));
    const stepHours = totalHours > 10 ? Math.ceil(totalHours / 7) : 1;
    const ticks = [];
    for (let h = 0; h <= totalHours; h += stepHours) {
      const ts = timelineBounds.minTs + h * 3600000;
      const pct = Math.min(100, Math.max(0, ((ts - timelineBounds.minTs) / timelineBounds.span) * 100));
      const label = new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      ticks.push({ ts, pct, label });
    }
    return ticks;
  }, [timelineBounds]);

  if (!job) return null;

  const toPct = (ts) => {
    if (!timelineBounds || !ts) return null;
    const ms = new Date(ts).getTime();
    if (isNaN(ms)) return null;
    return Math.min(100, Math.max(0, ((ms - timelineBounds.minTs) / timelineBounds.span) * 100));
  };

  const nowPct = timelineBounds
    ? Math.min(100, Math.max(0, ((nowMarkerMs - timelineBounds.minTs) / timelineBounds.span) * 100))
    : null;

  const overdueRows = departmentRows.filter((r) => r.isOverdue);

  const primaryWorker = job.activeAssignments?.[0] || {
    deptKey: normalizeDeptKey(job.currentDepartment),
    deptLabel: job.currentDepartmentLabel || 'Marketing',
    worker: job.assignedWorker && job.assignedWorker !== 'Not Assigned' ? job.assignedWorker : '',
    position: 'Assigned Worker',
    statusLabel: job.isRunning ? 'Active' : job.isCompleted ? 'Completed' : job.isOnHold ? 'On hold' : 'Assigned – not started'
  };

  const currentRow = departmentRows.find((r) => r.isCurrent);
  const workerIsOverdue = Boolean(currentRow?.isOverdue);
  const workerOverdueSecs = currentRow?.overdueSeconds || 0;

  const handovers = Array.isArray(job.handoverHistory) ? job.handoverHistory : [];
  const newHandoversCount = handovers.filter((h) => {
    if (!h.handoverDate) return false;
    return Date.now() - new Date(h.handoverDate).getTime() <= 24 * 3600 * 1000;
  }).length;

  return (
    <div className="fixed inset-0 z-50 bg-[#F9FAFB] flex flex-col overflow-hidden">
      <div className="w-full h-full flex flex-col overflow-hidden">
        {/* 1. Page Header */}
        <div className="bg-white border-b border-[#E5E7EB] shrink-0">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] text-xs font-semibold text-slate-700 cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Live monitor and analytics
                  </h2>
                  <span className="text-xs font-bold text-[#C8102E]">
                    · Job #{cleanJobNo(job.jobNo) || job.id}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                  {lastUpdated ? ` · updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}
                  {job.panelName ? ` · ${job.panelName}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {connectionState === 'connected' ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-200 bg-emerald-50 text-[11px] font-semibold text-emerald-700">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-rose-200 bg-rose-50 text-[11px] font-semibold text-rose-700">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  <span>Disconnected</span>
                </span>
              )}
              <Link
                to={`/admin/jobs/${job.id}`}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold"
              >
                <span>Open Job</span>
                <ExternalLink size={12} />
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5 text-xs">
            {/* 2. Current Worker Card */}
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-3">
              {primaryWorker.worker ? (
                <>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#F1F5F9] border border-[#C8102E]/20 text-[#C8102E] font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(primaryWorker.worker)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {primaryWorker.worker}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{primaryWorker.position || 'Assigned Worker'}</span>
                        <span className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold ${DEPT_META_MAP[primaryWorker.deptKey]?.accent || 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                          {primaryWorker.deptLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Below: Status Chips & Assigned Time */}
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${getStatusChipClass(currentRow?.statusEnum || 'planned')}`}>
                        {currentRow?.isActive
                          ? 'Active'
                          : currentRow?.isCompleted
                          ? 'Completed'
                          : currentRow?.isOnHold
                          ? 'On hold'
                          : 'Assigned – not started'}
                      </span>
                      {workerIsOverdue && (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold border bg-rose-50 text-rose-700 border-rose-200">
                          Overdue {formatCompactDuration(workerOverdueSecs)}
                        </span>
                      )}
                    </div>
                    {job.activityTimestamp && (
                      <span className="text-[11px] text-slate-400">
                        Assigned {formatTime12(job.activityTimestamp)}
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-center py-3 text-slate-500">
                  No worker is currently assigned to this job.
                </div>
              )}
            </div>

            {/* 3. Department Timeline Card */}
            <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Department timeline
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2 rounded-xs border border-dashed border-slate-400 bg-slate-100" />
                    Planned
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2 rounded-xs bg-[#C8102E]" />
                    Active
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2 rounded-xs bg-emerald-500" />
                    Completed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2 rounded-xs bg-amber-500" />
                    On hold
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-2 rounded-xs bg-rose-600" />
                    Overdue
                  </span>
                </div>
              </div>

              {/* Red Overdue Banner (hidden when 0 overdue) */}
              {overdueRows.length > 0 && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 flex items-center gap-2 text-xs text-rose-800 font-semibold">
                  <AlertTriangle size={14} className="text-rose-600 shrink-0" />
                  <span>
                    {overdueRows.length} {overdueRows.length === 1 ? 'job' : 'jobs'} overdue:{' '}
                    {overdueRows.map((r) => `${r.label}, ${formatCompactDuration(r.overdueSeconds)} past planned end`).join('; ')}.
                  </span>
                </div>
              )}

              {loading ? (
                <div className="py-8 text-center text-slate-400">Loading timeline...</div>
              ) : departmentRows.length === 0 || !timelineBounds ? (
                <div className="py-6 text-center text-slate-500">
                  No department timeline activity recorded yet.
                </div>
              ) : (
                <div className="w-full relative pt-6">
                  {/* Dedicated NOW row strictly above the axis */}
                  {nowPct !== null && (
                    <div
                      className="absolute top-0 -translate-x-1/2 z-20 pointer-events-none"
                      style={{ left: `${nowPct}%` }}
                    >
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[9.5px] font-bold whitespace-nowrap">
                        NOW {formatTime12(nowMarkerMs)}
                      </span>
                    </div>
                  )}

                  {/* Hourly Time Axis (fits 100% card width, no horizontal scroll) */}
                  <div className="relative h-6 border-b border-slate-200 mb-3">
                    {hourlyTicks.map((t, idx) => (
                      <div
                        key={t.ts}
                        className={`absolute bottom-1 text-[10px] font-medium text-slate-400 whitespace-nowrap ${
                          idx === 0
                            ? 'translate-x-0'
                            : idx === hourlyTicks.length - 1
                            ? '-translate-x-full'
                            : '-translate-x-1/2'
                        }`}
                        style={{ left: `${t.pct}%` }}
                      >
                        {t.label}
                      </div>
                    ))}
                  </div>

                  {/* Rows + Light Vertical Gridlines + Dark Vertical NOW Line */}
                  <div className="relative space-y-3.5">
                    {/* Light vertical gridlines */}
                    {hourlyTicks.map((t) => (
                      <div
                        key={`grid-${t.ts}`}
                        className="absolute inset-y-0 w-px bg-slate-100 pointer-events-none"
                        style={{ left: `${t.pct}%` }}
                      />
                    ))}

                    {/* Dark vertical NOW line */}
                    {nowPct !== null && (
                      <div
                        className="absolute inset-y-0 w-[1.5px] bg-slate-800 pointer-events-none z-10"
                        style={{ left: `${nowPct}%` }}
                      />
                    )}

                    {departmentRows.map((row) => {
                      const sPct = toPct(row.startTs);
                      const ePct = toPct(row.endTs || (row.isActive ? nowMarkerMs : row.startTs));
                      const pStartPct = toPct(row.plannedStartAt);
                      const pEndPct = toPct(row.plannedEndAt);

                      const hasActualBar = sPct !== null && ePct !== null;
                      const actualWidthPct = hasActualBar ? Math.max(1.5, ePct - sPct) : 0;

                      const plannedLeft = pStartPct ?? 0;
                      const plannedWidth =
                        pStartPct !== null && pEndPct !== null
                          ? Math.max(2, pEndPct - pStartPct)
                          : 0;

                      const overdueStart = pEndPct;
                      const overdueWidth =
                        row.isOverdue && overdueStart !== null && nowPct !== null
                          ? Math.max(1.5, nowPct - overdueStart)
                          : 0;

                      const barColor = row.isCompleted
                        ? 'bg-emerald-500'
                        : row.isOnHold
                        ? 'bg-amber-500'
                        : row.isOverdue
                        ? 'bg-rose-600'
                        : 'bg-[#C8102E]';

                      const timeCaption = row.startTs
                        ? `${formatTime12(row.startTs)} – ${row.endTs ? formatTime12(row.endTs) : 'Now'}${row.durationSecs > 0 ? ` · ${formatCompactDuration(row.durationSecs)}` : ''}`
                        : row.plannedStartAt && row.plannedEndAt
                        ? `Planned ${formatTime12(row.plannedStartAt)} – ${formatTime12(row.plannedEndAt)}`
                        : 'Not started';

                      return (
                        <div key={row.key} className="relative z-10 space-y-1">
                          {/* Row Header: Dept chip + worker name on LEFT, status chips on RIGHT */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`px-2 py-0.5 rounded border font-semibold shrink-0 ${row.accent}`}>
                                {row.label}
                              </span>
                              <span className="font-medium text-slate-700 truncate">
                                {row.workerName}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getStatusChipClass(row.statusEnum)}`}>
                                {row.statusLabel}
                              </span>
                              {row.isOverdue && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-50 text-rose-700 border-rose-200">
                                  Overdue {formatCompactDuration(row.overdueSeconds)}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Bar Track (NO grey full-width rail behind bars, NO text inside bars) */}
                          <div className="relative h-4">
                            {/* Dashed Grey Planned Bar */}
                            {plannedWidth > 0 && (
                              <div
                                className="absolute inset-y-0.5 rounded border border-dashed border-slate-400 bg-slate-100/80"
                                style={{
                                  left: `${plannedLeft}%`,
                                  width: `${plannedWidth}%`,
                                  minWidth: '6px'
                                }}
                              />
                            )}

                            {/* Actual Bar (Active / Completed / On Hold) */}
                            {hasActualBar && !row.isOverdue && (
                              <div
                                className={`absolute inset-y-0.5 rounded ${barColor}`}
                                style={{
                                  left: `${sPct}%`,
                                  width: `${actualWidthPct}%`,
                                  minWidth: '6px'
                                }}
                              />
                            )}

                            {/* Solid Red Overdue Bar from plannedEnd to NOW */}
                            {row.isOverdue && overdueWidth > 0 && (
                              <div
                                className="absolute inset-y-0.5 rounded bg-rose-600"
                                style={{
                                  left: `${overdueStart}%`,
                                  width: `${overdueWidth}%`,
                                  minWidth: '6px'
                                }}
                              />
                            )}
                          </div>

                          {/* Small grey times/duration line under the bar */}
                          <div className="text-[11px] text-slate-400">
                            {timeCaption}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 4. Two-Column Bottom Grid: Work History (compact rows) & Handovers & Clarifications */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* Work History as Compact Rows */}
              <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Work history
                </h3>

                {departmentRows.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No department work history recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-[#E5E7EB] rounded-xl">
                    {departmentRows.map((row) => (
                      <div
                        key={row.key}
                        className="px-3 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${row.accent}`}>
                              {row.label}
                            </span>
                            <span className="font-semibold text-slate-800 truncate">
                              {row.workerName}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {row.endTs
                              ? `Completed ${formatTime12(row.endTs)}`
                              : row.startTs
                              ? `Started ${formatTime12(row.startTs)}`
                              : 'Not started'}
                            {row.durationSecs > 0 ? ` · ${formatCompactDuration(row.durationSecs)}` : ''}
                          </div>
                        </div>

                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${getStatusChipClass(row.statusEnum)}`}>
                          {row.statusLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Handovers & Clarifications Vertical Timeline Feed */}
              <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Handovers &amp; clarifications
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F1F5F9] text-[#C8102E] border border-[#C8102E]/20">
                    {newHandoversCount} new
                  </span>
                </div>

                {handovers.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">
                    No handovers or clarifications recorded yet.
                  </p>
                ) : (
                  <div className="relative pl-4 space-y-3 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-px before:bg-[#E5E7EB]">
                    {handovers.map((h, i) => {
                      const fromDept = DEPT_META_MAP[normalizeDeptKey(h.senderDepartment)]?.label || h.senderDepartment || 'Dept';
                      const toDept = DEPT_META_MAP[normalizeDeptKey(h.toDepartment)]?.label || h.toDepartment || 'Dept';

                      return (
                        <div key={h.id || i} className="relative">
                          <span className="absolute -left-4 top-1.5 w-2.5 h-2.5 rounded-full bg-[#C8102E] border-2 border-white" />
                          <div className="rounded-xl border border-[#E5E7EB] p-3 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {h.senderName || 'Sender'} ({fromDept}) to {h.receiverName || 'Receiver'} ({toDept})
                              </span>
                              <span className="text-[10.5px] text-slate-400 whitespace-nowrap shrink-0">
                                {formatDateTime(h.handoverDate, '')}
                              </span>
                            </div>

                            {h.remarks && (
                              <p className="text-[11px] text-slate-600">{h.remarks}</p>
                            )}

                            <div className="flex items-center gap-2 pt-0.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Handed over
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500">
                                <MessageSquare size={11} />
                                <span>{commentsCount} comments</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
