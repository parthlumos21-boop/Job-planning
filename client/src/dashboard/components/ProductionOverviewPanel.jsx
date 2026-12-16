import { useMemo, useState } from 'react';
import { Factory, ArrowRight } from 'lucide-react';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { formatDateDMY } from '../../utils/dateFormat';

const PROD_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'not_started', label: 'Not Started' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'on_hold', label: 'On Hold' },
  { key: 'delayed', label: 'Delayed' },
  { key: 'completed', label: 'Completed' },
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

function getProductionStatusInfo(job) {
  const ds = job?.departmentStatus || {};
  const prodStatus = String(ds.production || '').toLowerCase();
  const qcStatus = String(ds.qc || '').toLowerCase();
  const dispStatus = String(ds.dispatch || '').toLowerCase();
  const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();

  if (dispStatus === 'completed' || (prodStatus === 'completed' && qcStatus === 'completed') || lifecycle === 'completed') {
    return {
      key: 'completed',
      label: 'Completed',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      bar: 'bg-emerald-500',
      pct: 100,
    };
  }

  if (lifecycle === 'paused' || prodStatus.includes('hold') || String(job?.currentWorkflowStatus || '').toLowerCase().includes('hold')) {
    return {
      key: 'on_hold',
      label: 'On Hold',
      badge: 'bg-purple-50 text-purple-700 border-purple-200',
      bar: 'bg-purple-500',
      pct: 35,
    };
  }

  const endRaw = job?.schedulesByDept?.production?.approved_target_date
    || job?.schedulesByDept?.production?.original_target_date
    || job?.plannedEndAt
    || job?.deliveryDate;
  const targetMs = toDayUtcMs(endRaw);
  const now = new Date();
  const todayMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (targetMs !== null && todayMs > targetMs) {
    const pct = prodStatus === 'completed' ? 80 : prodStatus === 'in_progress' ? 55 : 15;
    return {
      key: 'delayed',
      label: 'Delayed',
      badge: 'bg-red-50 text-[#C8102E] border-red-200',
      bar: 'bg-[#C8102E]',
      pct,
    };
  }

  if (prodStatus === 'completed' && qcStatus === 'in_progress') {
    return { key: 'in_progress', label: 'In Progress', badge: 'bg-blue-50 text-blue-700 border-blue-200', bar: 'bg-blue-500', pct: 80 };
  }
  if (prodStatus === 'in_progress' || qcStatus === 'in_progress' || dispStatus === 'in_progress') {
    return { key: 'in_progress', label: 'In Progress', badge: 'bg-blue-50 text-blue-700 border-blue-200', bar: 'bg-blue-500', pct: 55 };
  }

  return {
    key: 'not_started',
    label: 'Not Started',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    bar: 'bg-slate-300',
    pct: 0,
  };
}

function isProductionRelevant(job) {
  const ds = job?.departmentStatus || {};
  const hasProdActivity =
    Boolean(ds.production && ds.production !== 'not_started') ||
    Boolean(ds.qc && ds.qc !== 'not_started') ||
    Boolean(ds.dispatch && ds.dispatch !== 'not_started');
  const designDone = ds.design === 'completed' || ds.mechanical === 'completed';
  const stage = String(job?.currentStage || '').toUpperCase();
  const isProdStage = stage.includes('PROD') || stage.includes('QC') || stage.includes('DISPATCH');
  return hasProdActivity || designDone || isProdStage;
}

export default function ProductionOverviewPanel({
  jobs = [],
  onOpenJob,
  onViewAll,
  id = 'production-overview',
}) {
  const [statusFilter, setStatusFilter] = useState('all');

  // Unique jobs by ID — zero duplicates during handovers
  const queueRows = useMemo(() => {
    const seen = new Set();
    const list = [];

    jobs.forEach((job) => {
      const uid = job?.id ?? job?._id;
      if (uid === undefined || seen.has(uid)) return;
      if (!isProductionRelevant(job)) return;
      seen.add(uid);

      const st = getProductionStatusInfo(job);
      const startRaw = job?.schedulesByDept?.production?.planned_start_date || job?.plannedStartAt || job?.createdAt;
      const endRaw = job?.schedulesByDept?.production?.approved_target_date
        || job?.schedulesByDept?.production?.original_target_date
        || job?.plannedEndAt
        || job?.deliveryDate;
      const prodEngs = job?.engineers?.production;
      const teamLabel = Array.isArray(prodEngs) && prodEngs.filter(Boolean).length > 0
        ? prodEngs.filter(Boolean).join(', ')
        : (job?.responsibleEnggName || 'Unassigned');

      list.push({
        id: uid,
        job,
        jobNo: cleanJobNo(job.jobNo) || '—',
        customer: String(job.clientName || '—').trim(),
        category: String(job.panelName || job.typeOfPanel || '—').trim(),
        team: teamLabel,
        startDate: formatDateDMY(startRaw, '—'),
        expectedDate: formatDateDMY(endRaw, '—'),
        status: st,
      });
    });

    const rank = { delayed: 0, in_progress: 1, on_hold: 2, not_started: 3, completed: 4 };
    return list.sort((a, b) => (rank[a.status.key] ?? 9) - (rank[b.status.key] ?? 9));
  }, [jobs]);

  const counts = useMemo(() => {
    const c = { all: queueRows.length, not_started: 0, in_progress: 0, on_hold: 0, delayed: 0, completed: 0 };
    queueRows.forEach((r) => {
      if (c[r.status.key] !== undefined) c[r.status.key] += 1;
    });
    return c;
  }, [queueRows]);

  const filtered = useMemo(() => {
    const base = statusFilter === 'all' ? queueRows : queueRows.filter((r) => r.status.key === statusFilter);
    return base.slice(0, 6);
  }, [queueRows, statusFilter]);

  return (
    <section
      id={id}
      className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full scroll-mt-20"
    >
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Factory size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">Production Overview</h3>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0">
            {counts.all}
          </span>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0 cursor-pointer"
          >
            <span>Open Dashboard</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      {/* Status Filter Pills */}
      <div className="px-3.5 pt-3 pb-2 flex items-center gap-1.5 flex-wrap border-b border-slate-100">
        {PROD_FILTERS.map((f) => {
          const isActive = statusFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`px-2 py-1 rounded-full text-[10.5px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                isActive
                  ? 'bg-[#C8102E] text-white border-[#C8102E]'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E]'
              }`}
            >
              <span>{f.label}</span>
              <span className={`text-[10px] tabular-nums ${isActive ? 'text-white/90' : 'text-slate-400'}`}>
                {counts[f.key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Queue Table */}
      <div className="p-3.5 flex-1 min-w-0">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No jobs in the production queue for this filter.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[600px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-2.5 whitespace-nowrap">Job No.</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Customer / Panel</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Team</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Dates</th>
                  <th className="py-2 px-2.5 whitespace-nowrap w-[100px]">Progress</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => onOpenJob?.(row.job)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-2 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                      {row.jobNo}
                    </td>
                    <td className="py-2 px-2.5 max-w-[160px]">
                      <div className="font-semibold text-slate-800 truncate" title={row.customer}>
                        {row.customer}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate" title={row.category}>
                        {row.category}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 max-w-[110px] truncate" title={row.team}>
                      {row.team}
                    </td>
                    <td className="py-2 px-2.5 text-[10.5px] text-slate-600 whitespace-nowrap tabular-nums">
                      <div>Start: {row.startDate}</div>
                      <div className="text-slate-400">Due: {row.expectedDate}</div>
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <div className="w-12 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                          <div
                            className={`h-full rounded-full ${row.status.bar}`}
                            style={{ width: `${row.status.pct}%` }}
                          />
                        </div>
                        <span className="text-[10.5px] font-bold text-slate-700 tabular-nums">
                          {row.status.pct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${row.status.badge}`}>
                        {row.status.label}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
