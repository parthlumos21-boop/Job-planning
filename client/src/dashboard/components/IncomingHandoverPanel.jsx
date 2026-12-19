import { useMemo, useState } from 'react';
import { ArrowRightLeft, ArrowRight, CheckCircle2, Eye } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
  overdueItems = [],
  activeTab = 'pending',
  onTabChange,
  onReviewHandover,
  onApproveHandover,
  approvingJobId = null,
  showDesignClientCols = false,
  isElectricalDesignUser = false,
  currentUser = null,
  isAdmin = false,
  onViewAll,
  id = 'incoming-handover',
}) {
  const navigate = useNavigate();
  const [internalTab, setInternalTab] = useState(activeTab);
  const currentTab = onTabChange ? activeTab : internalTab;
  const setTab = onTabChange || setInternalTab;

  // Build live overdue lookup from /api/analytics/overdue-summary
  const overdueByJob = useMemo(() => {
    const byId = new Map();
    const byNo = new Map();
    (Array.isArray(overdueItems) ? overdueItems : []).forEach((item) => {
      const days = Number(item?.overdueDays || 0);
      const reason = String(item?.latestDelayReason || item?.latestRemarks || '').trim();
      const origEnd = String(item?.originalEndDate || '').slice(0, 10);
      const entry = { days, reason, origEnd };
      if (item?.jobId !== undefined && item?.jobId !== null) {
        const prev = byId.get(String(item.jobId));
        if (!prev || days > prev.days) byId.set(String(item.jobId), entry);
      }
      const jNo = cleanJobNo(item?.jobNo || '').toLowerCase();
      if (jNo) {
        const prev = byNo.get(jNo);
        if (!prev || days > prev.days) byNo.set(jNo, entry);
      }
    });
    return { byId, byNo };
  }, [overdueItems]);

  // Deduplicate incoming items merged with jobs that carry handover metadata
  const rows = useMemo(() => {
    const map = new Map();
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayUtcMs = new Date(`${todayIso}T00:00:00Z`).getTime();

    const pushRow = (raw) => {
      const idKey = raw?.jobId ?? raw?.job_id ?? raw?.id ?? raw?._id;
      if (idKey === undefined || idKey === null) return;
      const key = String(idKey);
      if (map.has(key)) return;

      const matchedJob = jobs.find((j) => String(j.id ?? j._id) === key) || raw;
      const latestHo = matchedJob?.handoverSummary?.latestHandover || null;
      const latestFromDept = String(latestHo?.fromDepartment || raw?.fromDepartment || '').toLowerCase();
      const latestToDept = String(latestHo?.toDepartment || raw?.toDepartment || matchedJob?.currentDepartment || '').toLowerCase();
      const acceptedBy = String(raw?.acceptedBy || latestHo?.acceptedBy || '').trim();
      const clientStatusOpt = String(
        raw?.clientStatus ||
        matchedJob?.clientStatus ||
        (latestFromDept && matchedJob?.fields?.[latestFromDept]?.handoverStatus) ||
        (latestFromDept && matchedJob?.allDepartmentsData?.[latestFromDept]?.handoverStatus) ||
        matchedJob?.fields?.marketing?.handoverStatus ||
        matchedJob?.allDepartmentsData?.marketing?.handoverStatus ||
        ''
      ).trim();
      const clientStatusBy = String(
        (latestFromDept && matchedJob?.fields?.[latestFromDept]?.handoverStatusBy) ||
        (latestFromDept && matchedJob?.allDepartmentsData?.[latestFromDept]?.handoverStatusBy) ||
        latestHo?.handedOverBy ||
        matchedJob?.fields?.marketing?.handoverStatusBy ||
        matchedJob?.allDepartmentsData?.marketing?.handoverStatusBy ||
        (clientStatusOpt.toLowerCase() === 'approved' ? acceptedBy : '') ||
        ''
      ).trim();
      const clientStatusLabel = clientStatusOpt
        ? (clientStatusBy ? `${clientStatusOpt} by ${clientStatusBy}` : clientStatusOpt)
        : '';
      const clientStatusRaw = clientStatusOpt.toLowerCase();
      let statusBucket = classifyHandoverStatus({ ...matchedJob, ...raw });
      if (statusBucket === 'pending' && (acceptedBy || clientStatusRaw === 'approved')) {
        statusBucket = 'accepted';
      }
      const isAlreadyApproved =
        statusBucket === 'accepted' ||
        statusBucket === 'completed' ||
        Boolean(acceptedBy) ||
        clientStatusRaw === 'approved';
      const isPendingApproval = statusBucket === 'pending' && !isAlreadyApproved;

      const expDateRaw =
        matchedJob?.deliveryDate ||
        (matchedJob?.stageDueDate ? String(matchedJob.stageDueDate).slice(0, 10) : '') ||
        matchedJob?.plannedEndAt ||
        raw?.deliveryDate ||
        '';
      const expDateDisplay = expDateRaw ? formatDateDMY(expDateRaw, String(expDateRaw).slice(0, 10)) : '—';
      const cleanNoLower = cleanJobNo(raw?.jobNo || matchedJob?.jobNo || '').toLowerCase();
      const odEntry = overdueByJob.byId.get(key) || (cleanNoLower ? overdueByJob.byNo.get(cleanNoLower) : null);

      const schedValues = matchedJob?.schedulesByDept && typeof matchedJob.schedulesByDept === 'object'
        ? Object.values(matchedJob.schedulesByDept)
        : [];
      let schedDelayMax = 0;
      schedValues.forEach((sc) => {
        if (!sc) return;
        const scDone = String(sc.status || '').toLowerCase() === 'completed' || Boolean(sc.actual_completion_date);
        const dVal = Math.max(Number(sc.overdue_days || 0), Number(sc.total_delay_days || 0), Number(sc.raw_delay_days || 0));
        if (dVal > schedDelayMax) schedDelayMax = dVal;
        const tRaw = String(sc.current_target_date || sc.approved_target_date || sc.original_target_date || '').slice(0, 10);
        if (!scDone && /^\d{4}-\d{2}-\d{2}$/.test(tRaw) && tRaw < todayIso) {
          const diff = Math.max(0, Math.floor((todayUtcMs - new Date(`${tRaw}T00:00:00Z`).getTime()) / 86400000));
          if (diff > schedDelayMax) schedDelayMax = diff;
        }
      });

      let delayDays = Math.max(
        Number(matchedJob?.delayDays ?? raw?.delayDays ?? 0),
        Number(odEntry?.days || 0),
        schedDelayMax
      );
      if (delayDays <= 0 && statusBucket !== 'completed') {
        const fallbackDateCandidates = [
          odEntry?.origEnd,
          expDateRaw,
          matchedJob?.fields?.myTask?.taskEndDate,
        ];
        for (const cand of fallbackDateCandidates) {
          const iso = String(cand || '').slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && iso < todayIso) {
            const diff = Math.max(0, Math.floor((todayUtcMs - new Date(`${iso}T00:00:00Z`).getTime()) / 86400000));
            if (diff > delayDays) delayDays = diff;
          }
        }
      }
      const delayReason = String(
        odEntry?.reason || matchedJob?.latestDelayReason || raw?.latestDelayReason || ''
      ).trim();

      const designEngs = Array.isArray(matchedJob?.engineers?.design)
        ? matchedJob.engineers.design.filter(Boolean).join(', ')
        : (typeof matchedJob?.engineers?.design === 'string' ? matchedJob.engineers.design : '');
      const designFromHo =
        latestToDept === 'design'
          ? (raw?.responsibleEngineer || latestHo?.responsibleEngineer || matchedJob?.targetAssignedUserName)
          : latestFromDept === 'design'
            ? (latestHo?.handedOverBy || raw?.performedBy || acceptedBy)
            : '';
      const designEngineer = String(
        designFromHo ||
        designEngs ||
        acceptedBy ||
        ''
      ).trim();

      const mechEngs = Array.isArray(matchedJob?.engineers?.mechanical)
        ? matchedJob.engineers.mechanical.filter(Boolean).join(', ')
        : (typeof matchedJob?.engineers?.mechanical === 'string' ? matchedJob.engineers.mechanical : '');
      const mechanicalEngineer = String(
        mechEngs ||
        (latestToDept === 'mechanical' ? (latestHo?.responsibleEngineer || raw?.responsibleEngineer || matchedJob?.targetAssignedUserName) : '') ||
        (latestFromDept === 'design' && latestToDept !== 'design' ? (latestHo?.responsibleEngineer || raw?.responsibleEngineer) : '') ||
        ''
      ).trim();

      const handoverToName =
        raw?.responsibleEngineer ||
        latestHo?.responsibleEngineer ||
        matchedJob?.targetAssignedUserName ||
        designEngineer ||
        '';
      const handoverLabel =
        statusBucket === 'completed'
          ? 'Completed'
          : statusBucket === 'rejected'
            ? 'Returned'
            : handoverToName
              ? `Handover to ${handoverToName}`
              : getStatusBadge(statusBucket).label;

      const loginDisplay = String(currentUser?.name || currentUser?.username || '').trim();
      const loginTokens = [currentUser?.name, currentUser?.username]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
      const designAssignedCandidates = [
        ...(Array.isArray(matchedJob?.engineers?.design) ? matchedJob.engineers.design : [matchedJob?.engineers?.design]),
        ...(latestToDept === 'design' ? [latestHo?.responsibleEngineer, raw?.responsibleEngineer, matchedJob?.targetAssignedUserName] : []),
        ...(latestFromDept === 'design' ? [latestHo?.handedOverBy, raw?.performedBy] : []),
        acceptedBy,
      ]
        .map((v) => String(v || '').trim())
        .filter(Boolean);
      const matchedLoginEng = loginTokens.length > 0
        ? designAssignedCandidates.find((c) => loginTokens.includes(c.toLowerCase()))
        : '';
      const resolvedEngineer = isElectricalDesignUser
        ? (
            matchedLoginEng ||
            (latestFromDept === 'design' ? (latestHo?.handedOverBy || raw?.performedBy) : '') ||
            designEngineer ||
            latestHo?.handedOverBy ||
            matchedJob?.createdBy ||
            matchedJob?.creator ||
            matchedJob?.responsibleEnggName ||
            '—'
          )
        : String(
            matchedJob?.createdBy ||
            matchedJob?.creator ||
            matchedJob?.responsibleEnggName ||
            raw?.createdBy ||
            '—'
          ).trim();
      const finalEngineer = isElectricalDesignUser && matchedLoginEng && loginDisplay
        ? matchedLoginEng
        : resolvedEngineer;

      map.set(key, {
        key,
        job: matchedJob,
        jobNo: cleanJobNo(raw?.jobNo || matchedJob?.jobNo) || '—',
        customer: String(raw?.clientName || matchedJob?.clientName || '—').trim(),
        project: String(raw?.projectName || matchedJob?.projectName || '—').trim(),
        panelName: String(raw?.panelName || matchedJob?.panelName || '—').trim(),
        engineer: finalEngineer,
        expDate: expDateDisplay,
        delayDays,
        delayReason,
        acceptedBy,
        designEngineer,
        mechanicalEngineer,
        clientStatusLabel,
        handoverLabel,
        isPendingApproval,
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
  }, [jobs, incomingItems, overdueByJob, isElectricalDesignUser, currentUser]);

  const filteredRows = useMemo(() => rows.slice(0, 6), [rows]);

  return (
    <section
      id={id}
      className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full scroll-mt-20"
    >
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ArrowRightLeft size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">Incoming Job</h3>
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

      {/* Table Content */}
      <div className="p-3.5 flex-1 min-w-0">
        {filteredRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No {currentTab === 'all' ? '' : `${currentTab} `}handover requests found.
          </div>
        ) : (
          <div className="overflow-x-hidden">
            <table className="w-full table-fixed text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-normal text-[9.5px] leading-tight">
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[9%]' : 'w-[10%]'}`}>Job No</th>
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[11%]' : 'w-[15%]'}`}>Project Name</th>
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[11%]' : 'w-[15%]'}`}>Customer</th>
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[12%]' : 'w-[16%]'}`}>Panel Name</th>
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[10%]' : 'w-[12%]'}`}>Engineer</th>
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[6%]' : 'w-[7%]'}`}>Delay</th>
                  {showDesignClientCols && (
                    <>
                      <th className="py-2 px-1.5 w-[10%]">
                        {isElectricalDesignUser ? 'Mechanical Design' : 'Electrical Design'}
                      </th>
                      <th className="py-2 px-1.5 w-[10%]">Client Status</th>
                    </>
                  )}
                  <th className={`py-2 px-1.5 ${showDesignClientCols ? 'w-[12%]' : 'w-[15%]'}`}>Handover Status</th>
                  <th className={`py-2 px-1.5 text-center ${showDesignClientCols ? 'w-[9%]' : 'w-[10%]'}`}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const deptSlug = encodeURIComponent(
                    String(row.job?.currentDepartment || row.job?.targetDepartment || 'design').toLowerCase()
                  );
                  const jobId = row.job?.id ?? row.job?.externalId ?? row.key;
                  const detailUrl = isAdmin ? `/admin/jobs/${jobId}?department=${deptSlug}` : `/jobs/${jobId}?department=${deptSlug}`;

                  return (
                    <tr key={row.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-1.5 font-mono font-bold text-[#C8102E] truncate" title={row.jobNo}>
                        {row.jobNo}
                      </td>
                      <td className="py-2 px-1.5 text-slate-700 truncate" title={row.project}>
                        {row.project}
                      </td>
                      <td className="py-2 px-1.5 font-semibold text-slate-900 truncate" title={row.customer}>
                        {row.customer}
                      </td>
                      <td className="py-2 px-1.5 font-medium text-slate-800 truncate" title={row.panelName}>
                        {row.panelName}
                      </td>
                      <td className="py-2 px-1.5 text-slate-700 truncate" title={row.engineer}>
                        {row.engineer}
                      </td>
                      <td className="py-2 px-1.5 whitespace-nowrap tabular-nums" title={row.delayReason || undefined}>
                        {row.delayDays > 0 ? (
                          <span className="font-bold text-[#C8102E]">{row.delayDays}d</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {showDesignClientCols && (
                        <>
                          <td
                            className="py-2 px-1.5 text-slate-700 font-medium truncate"
                            title={(isElectricalDesignUser ? row.mechanicalEngineer : row.designEngineer) || '—'}
                          >
                            {(isElectricalDesignUser ? row.mechanicalEngineer : row.designEngineer) || (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2 px-1.5 overflow-hidden">
                            {row.clientStatusLabel ? (
                              <span
                                className="inline-block max-w-full truncate px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200"
                                title={row.clientStatusLabel}
                              >
                                {row.clientStatusLabel}
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </>
                      )}
                      <td className="py-2 px-1.5 overflow-hidden">
                        <span
                          className={`inline-block max-w-full truncate px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${row.badge.cls}`}
                          title={row.handoverLabel}
                        >
                          {row.handoverLabel}
                        </span>
                        {row.acceptedBy && (
                          <div className="text-[9.5px] font-semibold text-emerald-700 truncate mt-0.5" title={`Approved by ${row.acceptedBy}`}>
                            Approved by {row.acceptedBy}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-center whitespace-nowrap align-middle">
                        <div className="inline-flex items-center justify-center gap-1">
                          {row.isPendingApproval && (
                            <button
                              type="button"
                              onClick={() => (onApproveHandover ? onApproveHandover(row.job) : onReviewHandover?.(row.job))}
                              disabled={approvingJobId === (row.job?.id ?? row.job?.externalId)}
                              className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                              title="Approve Handover"
                            >
                              <CheckCircle2 size={10} />
                              <span>{approvingJobId === (row.job?.id ?? row.job?.externalId) ? 'Approving...' : 'Approve'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(detailUrl)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[10.5px] font-bold transition-colors cursor-pointer"
                            title="View Full Job Detail"
                          >
                            <Eye size={11} />
                            <span>View</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
