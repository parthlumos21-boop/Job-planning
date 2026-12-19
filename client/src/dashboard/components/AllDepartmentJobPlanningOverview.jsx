import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Layers, ArrowRight, ChevronRight } from 'lucide-react';
import { getJobStatusInfo, getJobProgressPct } from '../DepartmentDashboard';

const FALLBACK_DEPARTMENTS = [
  { key: 'marketing', routeKey: 'marketing', label: 'Marketing' },
  { key: 'design', routeKey: 'design', label: 'Design – Electrical' },
  { key: 'mechanical', routeKey: 'mechanical', label: 'Design – Mechanical' },
  { key: 'purchase', routeKey: 'purchase', label: 'Purchase' },
  { key: 'production', routeKey: 'production', label: 'Production' },
  { key: 'qc', routeKey: 'production', label: 'Testing / QC' },
  { key: 'dispatch', routeKey: 'dispatch', label: 'Dispatch' },
];

const ROUTE_KEY_MAP = {
  marketing: 'marketing',
  design: 'design',
  electrical: 'design',
  mechanical: 'mechanical',
  purchase: 'purchase',
  procurement: 'purchase',
  production: 'production',
  qc: 'production',
  testing: 'production',
  dispatch: 'dispatch',
};

function normalizeDeptKey(rawDept) {
  const s = String(rawDept || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s === 'design' || s.includes('elect')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s === 'qc' || s.includes('test')) return 'qc';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod')) return 'production';
  return s;
}

export default function AllDepartmentJobPlanningOverview({
  jobs = [],
  overdueItems = [],
  departments = [],
  onSelectDepartment,
}) {
  const departmentList = useMemo(() => {
    if (!Array.isArray(departments) || departments.length === 0) {
      return FALLBACK_DEPARTMENTS;
    }

    const seen = new Set();
    const mapped = [];
    departments.forEach((d) => {
      const rawKey = typeof d === 'string' ? d : (d?.slug || d?.key || d?.code || d?.name || '');
      const key = normalizeDeptKey(rawKey);
      if (!key || key === 'planning' || seen.has(key)) return;
      seen.add(key);

      const fallback = FALLBACK_DEPARTMENTS.find((f) => f.key === key);
      const rawLabel = typeof d === 'string' ? '' : String(d?.label || d?.name || '').trim();
      mapped.push({
        key,
        routeKey: ROUTE_KEY_MAP[key] || key,
        label: rawLabel || fallback?.label || key.charAt(0).toUpperCase() + key.slice(1),
      });
    });

    // Ensure all operational stages appear if backend /departments omits any tracked stage
    FALLBACK_DEPARTMENTS.forEach((f) => {
      if (!seen.has(f.key)) {
        seen.add(f.key);
        mapped.push(f);
      }
    });

    return mapped;
  }, [departments]);

  const rows = useMemo(() => {
    const seen = new Set();
    const uniqueJobs = jobs.filter((j) => {
      const id = j?.id ?? j?._id;
      if (id === undefined || seen.has(id)) return false;
      seen.add(id);
      return true;
    });

    const overdueByDept = new Map();
    overdueItems.forEach((item) => {
      const deptKey = normalizeDeptKey(item?.department);
      if (!deptKey) return;
      if (!overdueByDept.has(deptKey)) overdueByDept.set(deptKey, new Set());
      const jid = item?.jobId ?? item?.job_id ?? item?.jobNo;
      if (jid !== undefined && jid !== null) {
        overdueByDept.get(deptKey).add(String(jid));
      }
    });

    return departmentList.map((dept) => {
      let total = 0;
      let completed = 0;
      let inProgress = 0;
      let pending = 0;
      let progressSum = 0;
      const deptOverdueSet = new Set(overdueByDept.get(dept.key) || []);

      uniqueJobs.forEach((job) => {
        const ds = job?.departmentStatus || {};
        const curDept = normalizeDeptKey(job?.currentDepartment);
        const targetDept = normalizeDeptKey(job?.targetDepartment);
        const visible = Array.isArray(job?.visibleToDepartments)
          ? job.visibleToDepartments.map((d) => normalizeDeptKey(d)).filter(Boolean)
          : [];
        const lifecycle = String(job?.lifecycleStatus || '').trim().toLowerCase();
        const stageStatus = String(ds[dept.key] || '').trim().toLowerCase();

        const belongs =
          stageStatus === 'completed' ||
          stageStatus === 'in_progress' ||
          curDept === dept.key ||
          targetDept === dept.key ||
          visible.includes(dept.key) ||
          (dept.key === 'marketing' && stageStatus !== 'completed') ||
          (dept.key === 'dispatch' && lifecycle === 'completed');

        if (!belongs) return;

        total += 1;
        const statusInfo = getJobStatusInfo(job, dept.key);
        const pct = getJobProgressPct(job, dept.key);
        progressSum += pct;

        if (statusInfo.bucket === 'completed') {
          completed += 1;
        } else if (statusInfo.bucket === 'inProgress') {
          inProgress += 1;
          if (statusInfo.statusKey === 'overdue') {
            const jid = job?.id ?? job?._id ?? job?.jobNo;
            if (jid !== undefined && jid !== null) {
              deptOverdueSet.add(String(jid));
            }
          }
        } else {
          pending += 1;
        }
      });

      const overdue = deptOverdueSet.size;
      const progressPct = total > 0 ? Math.round(progressSum / total) : 0;

      return {
        ...dept,
        total,
        completed,
        inProgress,
        pending,
        overdue,
        progressPct,
      };
    });
  }, [jobs, overdueItems, departmentList]);

  return (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col h-full min-w-0">
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            All Department Job Planning Overview
          </h3>
        </div>
        <Link
          to="/admin/reports"
          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
        >
          <span>Reports</span>
          <ArrowRight size={13} />
        </Link>
      </div>

      <div className="p-3 flex-1 overflow-x-hidden">
        <table className="w-full table-fixed text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-normal text-[9.5px]">
              <th className="py-2 px-1.5 w-[25%] truncate">Department</th>
              <th className="py-2 px-1 text-center w-[9%]">Total</th>
              <th className="py-2 px-1 text-center w-[12%]">Done</th>
              <th className="py-2 px-1 text-center w-[12%]">In Prog.</th>
              <th className="py-2 px-1 text-center w-[10%]">Pending</th>
              <th className="py-2 px-1 text-center w-[10%]">Overdue</th>
              <th className="py-2 px-1.5 w-[22%]">Progress</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr
                key={row.key}
                onClick={() => onSelectDepartment && onSelectDepartment(row.routeKey)}
                className="hover:bg-red-50/40 transition-colors cursor-pointer group"
              >
                <td className="py-2 px-1.5 font-semibold text-slate-800 truncate" title={row.label}>
                  <span className="inline-flex items-center gap-0.5 max-w-full group-hover:text-[#C8102E] transition-colors">
                    <span className="truncate">{row.label}</span>
                    <ChevronRight size={12} className="text-slate-300 group-hover:text-[#C8102E] transition-colors shrink-0" />
                  </span>
                </td>
                <td className="py-2 px-1 text-center font-bold text-slate-900 tabular-nums">
                  {row.total}
                </td>
                <td className="py-2 px-1 text-center font-semibold text-emerald-700 tabular-nums">
                  {row.completed}
                </td>
                <td className="py-2 px-1 text-center font-semibold text-blue-700 tabular-nums">
                  {row.inProgress}
                </td>
                <td className="py-2 px-1 text-center font-semibold text-amber-700 tabular-nums">
                  {row.pending}
                </td>
                <td className="py-2 px-1 text-center font-bold tabular-nums">
                  <span className={row.overdue > 0 ? 'text-[#C8102E]' : 'text-slate-400'}>
                    {row.overdue}
                  </span>
                </td>
                <td className="py-2 px-1.5">
                  <div className="flex items-center gap-1.5">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#C8102E] transition-all"
                        style={{ width: `${row.progressPct}%` }}
                      />
                    </div>
                    <span className="text-[10.5px] font-bold text-slate-700 tabular-nums w-7 text-right shrink-0">
                      {row.progressPct}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
