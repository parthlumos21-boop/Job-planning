import React, { useState, useMemo, useEffect } from 'react';
import { X, ArrowLeft, Clock, ArrowRightLeft, AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import api from '../../services/api';
import { formatDateDMY } from '../../utils/dateFormat';

const PREDEFINED_DELAY_REASONS = [
  'Resource Unavailability',
  'Design Pending',
  'Approval Pending',
  'Material Not Available',
  'Technical Issue',
  'Drawing Revision',
  'Previous Department Delay',
  'Other',
];

function diffCalendarDays(startStr, endStr) {
  if (!startStr || !endStr) return null;
  const s = new Date(`${String(startStr).slice(0, 10)}T00:00:00Z`).getTime();
  const e = new Date(`${String(endStr).slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return null;
  return Math.max(0, Math.round((e - s) / 86400000));
}

function isFilled(val) {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  if (!s) return false;
  const low = s.toLowerCase();
  return low !== 'unassigned' && low !== '—' && low !== '-' && low !== 'n/a' && low !== 'na' && low !== 'null';
}

export default function TimelineDepartmentDetailPanel({
  schedule,
  deptLabel = '',
  jobNo = '',
  assignedUser = '',
  handoverHistory = [],
  tasks = [],
  onClose,
  onDelaySubmitted,
}) {
  const [delayReasons, setDelayReasons] = useState([]);
  const [selectedReason, setSelectedReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [revisedEndDate, setRevisedEndDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState('');
  const [submitErr, setSubmitErr] = useState('');

  const schedSyncKey = schedule?.id || schedule?.scheduleId || `${schedule?.job_id || schedule?.jobId || 'j'}-${schedule?.department || ''}`;

  useEffect(() => {
    if (!schedule) return;
    setSelectedReason(schedule.latest_delay_reason || schedule.latestDelayReason || '');
    setCustomReason('');
    setRemarks(schedule.remarks || schedule.latest_delay_remarks || '');
    setRevisedEndDate(schedule.revised_end_date || schedule.revisedEndDate || '');
    setSubmitMsg('');
    setSubmitErr('');

    let cancelled = false;
    api.get('/planning/delay-reasons')
      .then((res) => {
        if (!cancelled && Array.isArray(res.data)) setDelayReasons(res.data);
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedSyncKey]);

  const deptKey = String(schedule?.department || '').toLowerCase();

  const deptTasks = useMemo(() => {
    return (Array.isArray(tasks) ? tasks : []).filter((t) => {
      const td = String(t?.department || '').toLowerCase();
      return td === deptKey || (deptKey === 'qc' && td.includes('qc')) || (deptKey === 'design' && td.includes('elect'));
    });
  }, [tasks, deptKey]);

  const completedTasks = deptTasks.filter((t) => String(t?.status || '').toLowerCase() === 'completed');
  const pendingTasks = deptTasks.filter((t) => String(t?.status || '').toLowerCase() !== 'completed');

  const deptHandovers = useMemo(() => {
    return (Array.isArray(handoverHistory) ? handoverHistory : []).filter((h) => {
      const fd = String(h?.fromDepartment || h?.from_department || '').toLowerCase();
      const td = String(h?.toDepartment || h?.to_department || '').toLowerCase();
      return fd === deptKey || td === deptKey;
    });
  }, [handoverHistory, deptKey]);

  if (!schedule) return null;

  const origStart = schedule.planned_start_date || schedule.plannedStartDate || '';
  const origEnd = schedule.original_target_date || schedule.originalTargetDate || '';
  const actStart = schedule.actual_start_date || schedule.actualStartDate || '';
  const revEnd = schedule.revised_end_date || schedule.revisedEndDate || '';
  const actComp = schedule.actual_completion_date || schedule.actualCompletionDate || '';
  const plannedDays = diffCalendarDays(origStart, origEnd);
  const actualDays = diffCalendarDays(actStart || origStart, actComp);
  const delayDays = Number(schedule.overdue_days ?? schedule.overdueDays ?? 0);
  const latestHo = deptHandovers[0] || null;
  const hoRespEngg = latestHo?.responsibleEngineer || latestHo?.responsible_engineer || latestHo?.acceptedBy || latestHo?.accepted_by || '';
  const hoWorkingEngg = latestHo?.handedOverBy || latestHo?.handed_over_by || '';
  const rawRespEngg = schedule.responsible_engineer || schedule.responsibleEngineer || hoRespEngg || '';
  const rawWorkingEngg = schedule.current_working_engineer || schedule.currentWorkingEngineer || hoWorkingEngg || rawRespEngg;
  const respEngg = isFilled(rawRespEngg) ? String(rawRespEngg).trim() : '';
  const workingEngg = isFilled(rawWorkingEngg) ? String(rawWorkingEngg).trim() : '';
  const resolvedJobNo = jobNo || schedule.job_no || schedule.jobNo || '';
  const rawAssignedUser = assignedUser || schedule.assigned_user || schedule.assignedUser || '';
  const resolvedAssignedUser = isFilled(rawAssignedUser) ? String(rawAssignedUser).trim() : '';
  const overdueAssignee = workingEngg || respEngg || resolvedAssignedUser || 'Unassigned';
  const rawPct = schedule.progress_percentage ?? schedule.progressPercentage ?? (actComp ? 100 : null);
  const pct = rawPct !== null && rawPct !== undefined && !Number.isNaN(Number(rawPct))
    ? Math.min(100, Math.max(0, Math.round(Number(rawPct))))
    : null;
  const statusStr = schedule.overdue_status || schedule.overdueStatus || 'Pending Deadline';
  const isOverdue = statusStr === 'Overdue' || delayDays > 0;

  const deptInfoFields = [
    { label: 'Department', value: deptLabel, cls: 'font-bold text-slate-900' },
    isFilled(resolvedJobNo) ? { label: 'Job Number', value: resolvedJobNo, cls: 'font-mono font-bold text-[#C8102E]' } : null,
    isFilled(statusStr) ? { label: 'Current Status', value: statusStr, cls: isOverdue ? 'font-bold text-[#C8102E]' : 'font-semibold text-slate-800' } : null,
    pct !== null ? { label: 'Progress', value: `${pct}%`, cls: 'font-bold text-slate-900 tabular-nums' } : null,
    respEngg ? { label: 'Responsible Engineer', value: respEngg, cls: 'font-semibold text-slate-800' } : null,
    workingEngg ? { label: 'Current Working Engineer', value: workingEngg, cls: 'font-bold text-blue-700' } : null,
    resolvedAssignedUser ? { label: 'Assigned User', value: resolvedAssignedUser, cls: 'font-semibold text-slate-800' } : null,
  ].filter(Boolean);

  const timelineInfoFields = [
    origStart ? { label: 'Original Start', value: formatDateDMY(origStart), cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    origEnd ? { label: 'Original End', value: formatDateDMY(origEnd), cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    actStart ? { label: 'Actual Start', value: formatDateDMY(actStart), cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    revEnd ? { label: 'Revised End', value: formatDateDMY(revEnd), cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    actComp ? { label: 'Actual Completion', value: formatDateDMY(actComp), cls: 'font-semibold text-emerald-700 tabular-nums' } : null,
    plannedDays !== null ? { label: 'Planned Days', value: `${plannedDays}d`, cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    actualDays !== null ? { label: 'Working Days', value: `${actualDays}d`, cls: 'font-semibold text-slate-800 tabular-nums' } : null,
    delayDays > 0 ? { label: 'Delay Days', value: `${delayDays}d`, cls: 'font-bold text-[#C8102E] tabular-nums' } : null,
  ].filter(Boolean);

  const reasonOptions = delayReasons.length > 0
    ? delayReasons.map((r) => ({ id: r.id, code: r.code, label: r.label || r.name }))
    : PREDEFINED_DELAY_REASONS.map((label, idx) => ({ id: null, code: `REASON_${idx}`, label }));

  const handleDelaySubmit = async (e) => {
    e.preventDefault();
    const schedId = schedule.id || schedule.scheduleId;
    if (!schedId) {
      setSubmitErr('Schedule ID is unavailable for this milestone.');
      return;
    }
    if (!selectedReason) {
      setSubmitErr('Please select a delay reason.');
      return;
    }
    try {
      setSubmitting(true);
      setSubmitErr('');
      setSubmitMsg('');
      const matched = reasonOptions.find((r) => r.label === selectedReason);
      await api.post(`/planning/schedules/${schedId}/delay-events`, {
        delay_reason_id: matched?.id || null,
        delay_reason_code: matched?.code || selectedReason,
        delay_reason_label: selectedReason,
        custom_reason: selectedReason === 'Other' ? customReason.trim() : '',
        delay_days: delayDays,
        remarks: remarks.trim(),
        revised_end_date: revisedEndDate || null,
        responsible_person: workingEngg || respEngg || resolvedAssignedUser || 'Unassigned',
      });
      setSubmitMsg('Overdue details saved to PostgreSQL.');
      onDelaySubmitted?.();
    } catch (err) {
      setSubmitErr(err?.response?.data?.detail || 'Failed to save delay details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${deptLabel} Timeline Details`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white h-[100dvh] shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header with Top-Left Back Icon */}
        <div className="bg-[#C8102E] px-3.5 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/90 hover:text-white hover:bg-white/15 cursor-pointer shrink-0 transition-colors"
              aria-label="Back to timeline"
              title="Back"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {deptLabel} — Department Details
              </h3>
              <p className="text-[11px] text-white/85 truncate">
                {isFilled(resolvedJobNo) ? `Job #${resolvedJobNo} · ` : ''}{statusStr}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/85 hover:text-white hover:bg-white/15 cursor-pointer shrink-0 transition-colors"
            aria-label="Close panel"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 text-xs">
          {/* 1. Department Information (Dynamic — Only Filled Values) */}
          <section className="rounded-xl border border-slate-200 p-3 space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Department Information
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {deptInfoFields.map((field) => (
                <div
                  key={field.label}
                  className="bg-slate-50/80 rounded-lg px-2.5 py-2 border border-slate-100 min-w-0"
                >
                  <span className="text-slate-400 block text-[10px] font-medium leading-tight">
                    {field.label}
                  </span>
                  <span className={`block mt-0.5 truncate text-xs ${field.cls}`} title={String(field.value)}>
                    {field.value}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* 2. Timeline Information (Dynamic — Only Filled Dates/Durations) */}
          {timelineInfoFields.length > 0 && (
            <section className="rounded-xl border border-slate-200 p-3 space-y-2.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock size={12} className="text-[#C8102E]" />
                <span>Timeline Information</span>
              </h4>
              <div className="grid grid-cols-2 gap-2">
                {timelineInfoFields.map((field) => (
                  <div
                    key={field.label}
                    className="bg-slate-50/80 rounded-lg px-2.5 py-2 border border-slate-100 min-w-0"
                  >
                    <span className="text-slate-400 block text-[10px] font-medium leading-tight">
                      {field.label}
                    </span>
                    <span className={`block mt-0.5 truncate text-xs ${field.cls}`}>
                      {field.value}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Work Information */}
          <section className="rounded-xl border border-slate-200 p-3.5 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <CheckCircle2 size={12} className="text-emerald-600" />
              <span>Work Information</span>
            </h4>
            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 border border-slate-100">
              <div><span className="text-[10px] text-slate-500 block">Total Tasks</span><span className="font-bold text-slate-900">{deptTasks.length}</span></div>
              <div><span className="text-[10px] text-emerald-700 block">Completed</span><span className="font-bold text-emerald-700">{completedTasks.length}</span></div>
              <div><span className="text-[10px] text-amber-700 block">Pending</span><span className="font-bold text-amber-700">{pendingTasks.length}</span></div>
            </div>
            {pendingTasks.length > 0 && (
              <ul className="space-y-1 text-[11px] text-slate-700">
                {pendingTasks.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-50">
                    <span className="truncate">{t.taskName}</span>
                    <span className="text-[10px] font-semibold text-slate-500 shrink-0">{t.status || 'Pending'}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 4. Chronological Handover History */}
          <section className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ArrowRightLeft size={12} className="text-[#C8102E]" />
              <span>Handover History ({deptHandovers.length})</span>
            </h4>
            {deptHandovers.length === 0 ? (
              <p className="text-[11px] text-slate-400">No handover records for this department yet.</p>
            ) : (
              <ol className="relative border-l-2 border-slate-200 ml-1.5 space-y-3">
                {deptHandovers.map((h, i) => (
                  <li key={h.id || i} className="ml-3.5 relative text-[11px]">
                    <span className="absolute -left-[20px] top-1 w-2.5 h-2.5 rounded-full bg-[#C8102E] ring-4 ring-white" />
                    <div className="font-bold text-slate-900">
                      {(h.fromDepartment || h.from_department || '—')} → {(h.toDepartment || h.to_department || '—')}
                    </div>
                    <div className="text-slate-600">
                      By: <span className="font-semibold">{h.handedOverBy || h.performedBy || '—'}</span>
                      {h.acceptedBy ? ` · Accepted: ${h.acceptedBy}` : ''}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {formatDateDMY(h.handoverDate || h.handover_at || h.timestamp, '—')} · {h.handoverStatus || h.status || 'Submitted'}
                    </div>
                    {(h.remarks || h.notes) && (
                      <p className="text-slate-600 mt-0.5 flex items-start gap-1">
                        <FileText size={11} className="mt-0.5 shrink-0 text-slate-400" />
                        <span>{h.remarks || h.notes}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* 5. Overdue Management Form */}
          {isOverdue && (
            <section className="rounded-xl border border-red-200 bg-red-50/30 p-3.5 space-y-2.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E] flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle size={13} />
                  <span>Overdue Management ({delayDays}d Overdue)</span>
                </span>
                {overdueAssignee && (
                  <span className="text-[10.5px] font-bold normal-case px-2 py-0.5 rounded bg-white border border-red-200 text-[#C8102E]">
                    Late: {overdueAssignee}
                  </span>
                )}
              </h4>

              {submitMsg && (
                <div className="px-2.5 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                  {submitMsg}
                </div>
              )}
              {submitErr && (
                <div className="px-2.5 py-1.5 rounded bg-red-50 border border-red-200 text-[#C8102E] text-[11px] font-semibold">
                  {submitErr}
                </div>
              )}

              <form onSubmit={handleDelaySubmit} className="space-y-2.5">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">Delay Reason *</label>
                  <select
                    value={selectedReason}
                    onChange={(e) => setSelectedReason(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
                  >
                    <option value="">Select Delay Reason...</option>
                    {reasonOptions.map((r) => (
                      <option key={r.code || r.label} value={r.label}>{r.label}</option>
                    ))}
                  </select>
                </div>

                {selectedReason === 'Other' && (
                  <input
                    type="text"
                    value={customReason}
                    onChange={(e) => setCustomReason(e.target.value)}
                    placeholder="Specify custom delay reason..."
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                )}

                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">Revised Completion Date</label>
                  <input
                    type="date"
                    value={revisedEndDate ? String(revisedEndDate).slice(0, 10) : ''}
                    onChange={(e) => setRevisedEndDate(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">Detailed Explanation</label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Explain root cause and recovery plan..."
                    className="w-full p-2 rounded-md border border-slate-300 bg-white text-xs resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-8 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Submit Delay Update'}
                </button>
              </form>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
