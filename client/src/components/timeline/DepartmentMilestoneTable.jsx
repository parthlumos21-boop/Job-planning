import React from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';

const DEPT_NAMES = {
  marketing: 'Marketing',
  design: 'Electrical Design',
  mechanical: 'Mechanical Design',
  purchase: 'Procurement / Purchase',
  production: 'Production',
  qc: 'Quality Control (QC)',
  dispatch: 'Dispatch'
};

export default function DepartmentMilestoneTable({
  schedules = [],
  onOpenDelayModal,
  onOpenExtensionModal,
  isAdmin
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* Section Header Bar */}
      <div className="px-5 py-3 bg-gradient-to-r from-slate-50 via-white to-slate-50/60 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Department Milestone Breakdown
          </h3>
        </div>

        {schedules.length > 0 && (
          <button
            onClick={() => onOpenDelayModal(schedules[0])}
            className="h-[28px] px-3 rounded-lg bg-white hover:bg-slate-50 text-[#9E0B22] border border-slate-300 text-xs font-semibold flex items-center gap-1 shadow-2xs cursor-pointer transition-colors"
          >
            <Plus size={12} />
            <span>+ Add Delay Event</span>
          </button>
        )}
      </div>

      {/* Dense Structured Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
            <tr>
              <th className="py-2.5 px-3 border-r border-slate-200">Department Stage</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Planned Start</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Original End Date</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Revised End Date</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Actual Completion</th>
              <th className="py-2.5 px-3 border-r border-slate-200 text-center">Overdue Status</th>
              <th className="py-2.5 px-3 border-r border-slate-200 text-center">Overdue Days</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {schedules.length === 0 ? (
              <tr>
                <td colSpan="8" className="py-8 text-center text-slate-400">
                  No department schedules initialized for this job.
                </td>
              </tr>
            ) : (
              schedules.map((s) => {
                const deptTitle = DEPT_NAMES[s.department] || s.department;
                const isCompleted = s.status === 'Completed' || Boolean(s.actual_completion_date);
                const overdueStatus = s.overdue_status || (isCompleted ? 'Completed' : 'On Time');
                const overdueDays = s.overdue_days ?? s.raw_delay_days ?? 0;
                const revisedEnd = s.revised_end_date || (s.current_target_date && s.current_target_date !== s.original_target_date ? s.current_target_date : null);
                const pendingReason = Boolean(s.pending_reason);

                const statusBadgeMap = {
                  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                  'Completed Late': 'bg-red-50 text-[#C8102E] border-red-200',
                  'On Time': 'bg-blue-50 text-blue-700 border-blue-200',
                  'Due Today': 'bg-amber-50 text-amber-700 border-amber-200',
                  Overdue: 'bg-red-50 text-[#C8102E] border-red-200',
                  'Pending Deadline': 'bg-slate-100 text-slate-600 border-slate-200',
                };
                const badgeCls = statusBadgeMap[overdueStatus] || statusBadgeMap['On Time'];

                return (
                  <tr key={s.id || s.department} className="hover:bg-slate-50/80 transition-colors">
                    {/* 1. Department Stage */}
                    <td className="py-2.5 px-3 border-r border-slate-200 font-bold text-slate-800">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="capitalize">{deptTitle}</span>
                        {isCompleted && <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />}
                        {pendingReason && (
                          <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                            Pending Reason
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 2. Planned Start Date */}
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-slate-600 text-[11px]">
                      {s.planned_start_date || '—'}
                    </td>

                    {/* 3. Original End Date */}
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-slate-800 font-semibold text-[11px]">
                      {s.original_target_date || '—'}
                    </td>

                    {/* 4. Revised End Date */}
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-[11px]">
                      {revisedEnd ? (
                        <span className="text-[#9E0B22] font-bold">{revisedEnd}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* 5. Actual Completion */}
                    <td className="py-2.5 px-3 border-r border-slate-200 font-mono text-slate-600 text-[11px]">
                      {s.actual_completion_date ? (
                        <span className="text-emerald-700 font-semibold">{s.actual_completion_date}</span>
                      ) : (
                        <span className="text-slate-400 italic">{s.status || 'In Progress'}</span>
                      )}
                    </td>

                    {/* 6. Overdue Status */}
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded-[3px] border font-bold text-[10px] ${badgeCls}`}>
                        {overdueStatus}
                      </span>
                    </td>

                    {/* 7. Overdue Days */}
                    <td className="py-2.5 px-3 border-r border-slate-200 text-center font-bold">
                      {overdueDays > 0 ? (
                        <span className="text-[#C8102E] font-bold text-xs">{overdueDays} d</span>
                      ) : (
                        <span className="text-slate-400 font-normal">0</span>
                      )}
                    </td>

                    {/* 8. Action Buttons */}
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onOpenDelayModal(s)}
                          className="h-[26px] px-2 rounded-[3px] bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-semibold cursor-pointer transition-colors"
                          title="Submit or Update Delay Reason"
                        >
                          {s.delay_events_count > 0 ? 'Update Reason' : 'Delay Reason'}
                        </button>
                        <button
                          onClick={() => onOpenExtensionModal(s)}
                          className="h-[26px] px-2 rounded-[3px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-semibold cursor-pointer transition-colors"
                          title="Revise Target Date"
                        >
                          Revise
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
