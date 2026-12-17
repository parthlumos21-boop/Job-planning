import { useMemo, useState } from 'react';
import { ArrowRightLeft, ArrowRight, Eye } from 'lucide-react';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { formatDateDMY } from '../../utils/dateFormat';

function classifyHandoverStatus(item) {
  const raw = String(
    item?.handoverStatus ||
    item?.handover_status ||
    item?.status ||
    ''
  ).toLowerCase();

  if (raw.includes('complet') || item?.actualEndAt) return 'completed';
  if (raw.includes('reject') || raw.includes('return') || item?.handoverReturnReason) return 'rejected';
  if (raw.includes('accept') || raw.includes('approv') || raw.includes('progress')) return 'accepted';
  if (raw.includes('submit') || raw.includes('pending') || raw.includes('wait')) return 'pending';
  return 'pending';
}

function getStatusBadge(bucket) {
  if (bucket === 'completed') return { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (bucket === 'rejected') return { label: 'Rejected', cls: 'bg-red-50 text-[#C8102E] border-red-200' };
  if (bucket === 'accepted') return { label: 'Accepted', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  return { label: 'Pending', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
}

function getPriorityBadge(priority) {
  const p = String(priority || '').toLowerCase();
  if (p.includes('urgent') || p.includes('critical') || p.includes('high')) {
    return 'bg-red-50 text-[#C8102E] border-red-200';
  }
  if (p.includes('medium')) return 'bg-amber-50 text-amber-700 border-amber-200';
  if (p.includes('low')) return 'bg-slate-100 text-slate-600 border-slate-200';
  return 'bg-slate-50 text-slate-500 border-slate-200';
}

function formatDeptLabel(dept) {
  const d = String(dept || '').trim().toLowerCase();
  if (d === 'design' || d === 'electrical') return 'Electrical Design';
  if (d === 'mechanical') return 'Mechanical Design';
  if (d === 'purchase' || d === 'procurement') return 'Procurement';
  if (d === 'production' || d === 'qc' || d === 'dispatch') return 'Production & QC & Dispatch';
  if (d === 'marketing') return 'Marketing';
  return dept ? String(dept) : 'Design';
}

export default function IncomingHandoverPanel({
  jobs = [],
  incomingItems = [],
  activeTab = 'pending',
  onTabChange,
  onReviewHandover,
  onViewAll,
  id = 'incoming-handover',
}) {
  const [internalTab, setInternalTab] = useState(activeTab);
  const currentTab = onTabChange ? activeTab : internalTab;
  const setTab = onTabChange || setInternalTab;

  // Deduplicate incoming items merged with jobs that carry handover metadata
  const rows = useMemo(() => {
    const map = new Map();

    const pushRow = (raw) => {
      const idKey = raw?.jobId ?? raw?.job_id ?? raw?.id ?? raw?._id;
      if (idKey === undefined || idKey === null) return;
      const key = String(idKey);
      if (map.has(key)) return;

      const matchedJob = jobs.find((j) => String(j.id ?? j._id) === key) || raw;
      const statusBucket = classifyHandoverStatus({ ...matchedJob, ...raw });
      const receivedRaw =
        raw?.submittedAt ||
        raw?.receivedDate ||
        raw?.handoverDate ||
        raw?.handoverSummary?.latestHandover?.timestamp ||
        matchedJob?.updatedAt ||
        matchedJob?.createdAt;

      map.set(key, {
        key,
        job: matchedJob,
        jobNo: cleanJobNo(raw?.jobNo || matchedJob?.jobNo) || '—',
        customer: String(raw?.clientName || matchedJob?.clientName || '—').trim(),
        project: String(raw?.projectName || matchedJob?.projectName || '—').trim(),
        receivedDate: formatDateDMY(receivedRaw, '—'),
        department: formatDeptLabel(
          raw?.toDepartment ||
          raw?.department ||
          raw?.targetDepartment ||
          raw?.handoverSummary?.latestHandover?.toDepartment ||
          'design'
        ),
        priority: String(raw?.priority || matchedJob?.priority || 'Normal').trim(),
        acceptedBy: String(raw?.acceptedBy || matchedJob?.handoverSummary?.latestHandover?.acceptedBy || '').trim(),
        designEngineer: String(raw?.responsibleEngineer || matchedJob?.handoverSummary?.latestHandover?.responsibleEngineer || '').trim(),
        statusBucket,
        badge: getStatusBadge(statusBucket),
      });
    };

    if (Array.isArray(incomingItems) && incomingItems.length > 0) {
      incomingItems.forEach(pushRow);
    }

    jobs.forEach((j) => {
      const hStatus = String(j?.handoverStatus || '').toLowerCase();
      const hasHandoverMeta =
        Boolean(hStatus && hStatus !== 'none' && hStatus !== 'not_started') ||
        Boolean(j?.handoverSummary?.hasHandover) ||
        Boolean(j?.handoverReturnReason);
      if (hasHandoverMeta) {
        pushRow(j);
      }
    });

    return [...map.values()];
  }, [jobs, incomingItems]);

  const counts = useMemo(() => {
    const c = { all: rows.length, pending: 0, accepted: 0, rejected: 0, completed: 0 };
    rows.forEach((r) => {
      if (c[r.statusBucket] !== undefined) c[r.statusBucket] += 1;
    });
    return c;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const base = currentTab === 'all' ? rows : rows.filter((r) => r.statusBucket === currentTab);
    return base.slice(0, 6);
  }, [rows, currentTab]);

  return (
    <section
      id={id}
      className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full scroll-mt-20"
    >
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ArrowRightLeft size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">Incoming Job Handover</h3>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0">
            {counts.pending}
          </span>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0 cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      {/* 4 Large Summary Count Tabs (Matching Reference) */}
      <div className="grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200 bg-white">
        {[
          { key: 'pending', label: 'Pending', color: 'text-[#C8102E]' },
          { key: 'accepted', label: 'Accepted', color: 'text-emerald-600' },
          { key: 'rejected', label: 'Rejected', color: 'text-[#C8102E]' },
          { key: 'completed', label: 'Completed', color: 'text-slate-700' },
        ].map((t) => {
          const isActive = currentTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(currentTab === t.key ? 'all' : t.key)}
              className={`py-2.5 px-2 text-center transition-colors cursor-pointer ${
                isActive ? 'bg-red-50/50 border-b-2 border-[#C8102E]' : 'hover:bg-slate-50'
              }`}
            >
              <div className={`text-lg font-bold tabular-nums leading-none ${t.color}`}>
                {counts[t.key]}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 mt-1">
                {t.label}
              </div>
            </button>
          );
        })}
      </div>

      {/* Table Content */}
      <div className="p-3.5 flex-1 min-w-0">
        {filteredRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No {currentTab === 'all' ? '' : `${currentTab} `}handover requests found.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full min-w-[600px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-2.5 whitespace-nowrap">Job ID</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Customer / Project</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Received</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Dept</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Priority</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                      {row.jobNo}
                    </td>
                    <td className="py-2 px-2.5 min-w-0 max-w-[165px]">
                      <div className="font-semibold text-slate-800 truncate" title={row.customer}>
                        {row.customer}
                      </div>
                      <div className="text-[10.5px] text-slate-500 truncate" title={row.project}>
                        {row.project}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                      {row.receivedDate}
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 max-w-[110px] truncate" title={row.department}>
                      {row.department}
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border capitalize ${getPriorityBadge(row.priority)}`}>
                        {row.priority}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${row.badge.cls}`}>
                        {row.badge.label}
                      </span>
                      {row.acceptedBy && (
                        <div className="text-[9.5px] font-semibold text-emerald-700 truncate max-w-[140px] mt-0.5" title={`Approved by ${row.acceptedBy}`}>
                          Approved by {row.acceptedBy}
                        </div>
                      )}
                      {row.designEngineer && row.designEngineer.toLowerCase() !== row.acceptedBy.toLowerCase() && (
                        <div className="text-[9.5px] font-medium text-indigo-700 truncate max-w-[140px]" title={`Design: ${row.designEngineer}`}>
                          Design: {row.designEngineer}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onReviewHandover?.(row.job)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 hover:bg-[#C8102E] text-[#C8102E] hover:text-white border border-[#C8102E]/20 text-[10.5px] font-bold transition-colors cursor-pointer"
                      >
                        <Eye size={11} />
                        <span>Review</span>
                      </button>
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
