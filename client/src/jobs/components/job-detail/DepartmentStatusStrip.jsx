import { useMemo, useState } from 'react';
import { formatDateDMY } from '../../../utils/dateFormat';

const DEPT_DEFS = [
  { key: 'marketing', label: 'Marketing' },
  { key: 'design', label: 'Electrical Design' },
  { key: 'mechanical', label: 'Mechanical Design' },
  { key: 'purchase', label: 'Procurement' },
  { key: 'production', label: 'Production' },
  { key: 'qc', label: 'QC' },
  { key: 'dispatch', label: 'Dispatch' },
];

function toDayUtcMs(val) {
  if (!val) return null;
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

export default function DepartmentStatusStrip({ job, activeDeptKey = '' }) {
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  const items = useMemo(() => {
    const now = new Date();
    const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    return DEPT_DEFS.map((dept) => {
      const rawStatus = String(job?.departmentStatus?.[dept.key] || '').toLowerCase();
      const sched = job?.schedulesByDept?.[dept.key] || null;
      const targetRaw =
        sched?.approved_target_date ||
        sched?.calculated_target_date ||
        sched?.original_target_date ||
        (dept.key === 'dispatch' ? job?.deliveryDate : null);
      const targetMs = toDayUtcMs(targetRaw);

      const isCompleted = rawStatus === 'completed' || rawStatus === 'done' || rawStatus === 'dispatched';
      const overdueDays = !isCompleted && targetMs !== null && todayMs > targetMs
        ? Math.floor((todayMs - targetMs) / 86400000)
        : 0;
      const isOverdue = overdueDays > 0;
      const isInProgress = !isCompleted && (rawStatus === 'in_progress' || rawStatus === 'active');

      let badgeLabel = 'Pending';
      let badgeCls = 'bg-slate-100 text-slate-600 border-slate-200';
      if (isCompleted) {
        badgeLabel = 'Completed';
        badgeCls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      } else if (isOverdue) {
        badgeLabel = `Overdue (${overdueDays}d)`;
        badgeCls = 'bg-red-50 text-[#C8102E] border-red-200';
      } else if (isInProgress) {
        badgeLabel = 'In Progress';
        badgeCls = 'bg-blue-50 text-blue-700 border-blue-200';
      }

      return {
        ...dept,
        isCompleted,
        isOverdue,
        overdueDays,
        badgeLabel,
        badgeCls,
        dueFormatted: formatDateDMY(targetRaw, ''),
        isActive: activeDeptKey === dept.key,
      };
    });
  }, [job, activeDeptKey]);

  const overdueCount = items.filter((i) => i.isOverdue).length;
  const visibleItems = onlyOverdue ? items.filter((i) => i.isOverdue) : items;

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            Department Status
          </h3>
          {overdueCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-[#C8102E] border border-red-200 tabular-nums">
              {overdueCount} Overdue
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOnlyOverdue((p) => !p)}
          className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold border transition-colors cursor-pointer ${
            onlyOverdue
              ? 'bg-[#C8102E] text-white border-[#C8102E]'
              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E]'
          }`}
        >
          {onlyOverdue ? 'Show All Departments' : 'Overdue Only'}
        </button>
      </div>

      {visibleItems.length === 0 ? (
        <p className="text-[11px] text-slate-400 py-1">No overdue departments.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {visibleItems.map((dept) => (
            <div
              key={dept.key}
              className={`rounded-lg border px-2.5 py-2 min-w-0 ${
                dept.isActive
                  ? 'border-[#C8102E]/50 bg-red-50/30'
                  : 'border-slate-200/90 bg-slate-50/40'
              }`}
            >
              <div className="text-[10.5px] font-bold text-slate-800 truncate" title={dept.label}>
                {dept.label}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1">
                <span className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold border whitespace-nowrap ${dept.badgeCls}`}>
                  {dept.badgeLabel}
                </span>
              </div>
              {dept.dueFormatted && (
                <div className="text-[9.5px] text-slate-400 tabular-nums mt-0.5 truncate">
                  Due: {dept.dueFormatted}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
