import { useMemo, useState } from 'react';
import { ClipboardList, ChevronLeft, ChevronRight, Eye, Pencil } from 'lucide-react';
import { getDeptFieldValue } from './jobDetailConfig';

const PAGE_SIZE = 5;

const PRIORITY_BADGES = {
  High: 'bg-red-50 text-[#C8102E] border-red-200',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_BADGES = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'In Progress': 'bg-amber-50 text-amber-800 border-amber-200',
  Pending: 'bg-slate-100 text-slate-600 border-slate-200',
};

function normalizePriority(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('high') || s.includes('urgent') || s.includes('crit')) return 'High';
  if (s.includes('low')) return 'Low';
  return 'Medium';
}

function normalizeStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s.includes('complet') || s === 'done' || s === 'approved') return 'Completed';
  if (s.includes('prog') || s.includes('submit') || s.includes('active') || s.includes('review')) return 'In Progress';
  return 'Pending';
}

function buildDesignPlanRows(job) {
  if (!job) return [];
  const rows = [];

  // 1. Real DepartmentTask records assigned to Electrical Design
  const tasks = Array.isArray(job.departmentTasks)
    ? job.departmentTasks
    : Array.isArray(job.tasks)
      ? job.tasks
      : [];
  tasks.forEach((t, idx) => {
    const dept = String(t?.department || '').toLowerCase();
    if (dept && !dept.includes('design') && !dept.includes('elect')) return;
    rows.push({
      id: `task-${t.id ?? idx}`,
      description: String(t.taskName || t.task_name || t.title || 'Design Task').trim(),
      priority: normalizePriority(t.priority || job.priority),
      status: normalizeStatus(t.status),
      meta: t.assignedUserName || t.assigned_user_name || '',
    });
  });

  // 2. Real Electrical Design milestones from job.fields.design
  const delivMap =
    job?.fields?.design?.designDeliverableHandovers ||
    job?.allDepartmentsData?.design?.designDeliverableHandovers ||
    {};

  const milestones = [
    { key: 'ga', label: 'GA Drawing', prefix: 'GA', defaultPri: 'High' },
    { key: 'sld', label: 'CS / SLD Drawing', prefix: 'SLD', defaultPri: 'High' },
    { key: 'boq', label: 'BOM / Indenting', prefix: 'BOQ', defaultPri: 'Medium' },
    { key: 'pdf', label: 'PDF & Client Submission', prefix: 'PDF', defaultPri: 'Medium' },
  ];

  milestones.forEach((m) => {
    const isHanded = Boolean(delivMap?.[m.key]?.handedOverAt);
    const startDate = m.prefix === 'PDF'
      ? getDeptFieldValue(job, 'design', 'Rev R0 PDF')
      : getDeptFieldValue(job, 'design', `Rev R0 ${m.prefix} Start Date`);
    const engName = m.prefix === 'PDF'
      ? getDeptFieldValue(job, 'design', 'Rev R0 PDF Name of Peson')
      : getDeptFieldValue(job, 'design', `Rev R0 ${m.prefix} Name of Peson`);
    const pdfStatus = m.prefix === 'PDF'
      ? getDeptFieldValue(job, 'design', 'Rev R0 PDF Status')
      : '';

    let status = 'Pending';
    if (isHanded || normalizeStatus(pdfStatus) === 'Completed') {
      status = 'Completed';
    } else if (startDate || engName || pdfStatus) {
      status = 'In Progress';
    }

    rows.push({
      id: `milestone-${m.key}`,
      description: `${m.label} (Rev R0)`,
      priority: normalizePriority(job.priority || m.defaultPri),
      status,
      meta: engName ? String(engName) : '',
    });
  });

  return rows;
}

export default function ElectricalJobPlanCard({ job, canEdit = false, onEditClick }) {
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [viewAll, setViewAll] = useState(false);

  const allRows = useMemo(() => buildDesignPlanRows(job), [job]);

  const counts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let pending = 0;
    allRows.forEach((r) => {
      if (r.status === 'Completed') completed += 1;
      else if (r.status === 'In Progress') inProgress += 1;
      else pending += 1;
    });
    return {
      total: allRows.length,
      completed,
      inProgress,
      pending,
    };
  }, [allRows]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (priorityFilter !== 'All' && r.priority !== priorityFilter) return false;
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      return true;
    });
  }, [allRows, priorityFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = viewAll
    ? filteredRows
    : filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Existing #C8102E Primary Header */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardList size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            Electrical Department – Job Plan
          </h3>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10.5px] font-bold tabular-nums shrink-0">
          Total: {counts.total}
        </span>
      </div>

      <div className="p-3.5 space-y-3">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-semibold text-slate-600">Priority:</label>
            <select
              value={priorityFilter}
              onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }}
              className="h-7 px-2 border border-slate-300 rounded-md text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
            >
              <option value="All">All</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] font-semibold text-slate-600">Status:</label>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="h-7 px-2 border border-slate-300 rounded-md text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
            >
              <option value="All">All</option>
              <option value="Completed">Completed</option>
              <option value="In Progress">In Progress</option>
              <option value="Pending">Pending</option>
            </select>
          </div>
        </div>

        {/* 4 KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Total', value: counts.total, cls: 'text-slate-900 border-l-[#C8102E]' },
            { label: 'Completed', value: counts.completed, cls: 'text-emerald-700 border-l-emerald-500' },
            { label: 'In Progress', value: counts.inProgress, cls: 'text-amber-700 border-l-amber-500' },
            { label: 'Pending', value: counts.pending, cls: 'text-slate-600 border-l-slate-400' },
          ].map((k) => (
            <div
              key={k.label}
              className={`rounded-lg border border-slate-200 border-l-4 ${k.cls} bg-slate-50/60 px-3 py-2`}
            >
              <div className="text-[10.5px] font-semibold text-slate-500">{k.label}</div>
              <div className={`text-lg font-extrabold tabular-nums leading-tight ${k.cls.split(' ')[0]}`}>
                {k.value}
              </div>
            </div>
          ))}
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full min-w-[520px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                <th className="py-2 px-3">Job Description</th>
                <th className="py-2 px-3 w-[100px]">Priority</th>
                <th className="py-2 px-3 w-[120px]">Status</th>
                <th className="py-2 px-3 w-[110px] text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-slate-400">
                    No electrical design job plan items match the current filter.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-3">
                      <div className="font-semibold text-slate-900">{row.description}</div>
                      {row.meta && (
                        <div className="text-[10.5px] text-slate-500">{row.meta}</div>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${PRIORITY_BADGES[row.priority]}`}>
                        {row.priority}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGES[row.status]}`}>
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditClick?.(row)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[10.5px] font-semibold cursor-pointer"
                          title="View Details"
                        >
                          <Eye size={11} />
                          <span>View</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEditClick?.(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[10.5px] font-semibold cursor-pointer"
                            title="Edit"
                          >
                            <Pencil size={11} />
                            <span>Edit</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination & View All */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          {!viewAll ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="font-medium tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight size={13} />
              </button>
            </div>
          ) : (
            <span className="font-medium">Showing all {filteredRows.length} items</span>
          )}

          <button
            type="button"
            onClick={() => setViewAll((prev) => !prev)}
            className="h-7 px-3 rounded-md border border-[#C8102E]/30 bg-white hover:bg-red-50 text-[#C8102E] text-[11px] font-bold cursor-pointer"
          >
            {viewAll ? 'Paginate' : `View All (${filteredRows.length})`}
          </button>
        </div>
      </div>
    </section>
  );
}
