import { useMemo, useState } from 'react';
import { cleanJobNo } from '../../../config/marketingFormConfig';

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'awaiting_acceptance', label: 'Awaiting Acceptance' },
  { key: 'awaiting_handover', label: 'Awaiting Handover' },
];

function formatDeptLabel(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'Department';
  if (s.includes('mech')) return 'Mechanical';
  if (s.includes('elect') || s.includes('design')) return 'Design';
  if (s.includes('purch') || s.includes('proc')) return 'Procurement';
  if (s.includes('prod')) return 'Production';
  if (s.includes('qc') || s.includes('test')) return 'Testing';
  if (s.includes('disp')) return 'Dispatch';
  if (s.includes('market')) return 'Marketing';
  return String(raw);
}

export default function IncomingHandoverCardsSection({
  incomingJobs = [],
  jobs = [],
  activeDepartment = '',
  onReview,
  onAccept,
  acceptingJobId = null,
  onViewAll,
}) {
  const [tab, setTab] = useState('all');
  const [selectedProjectKey, setSelectedProjectKey] = useState(null);
  const [tablePage, setTablePage] = useState(1);
  const [tableViewAll, setTableViewAll] = useState(false);
  const TABLE_PAGE_SIZE = 7;
  const normDept = String(activeDepartment || '').trim().toLowerCase();
  const isDesignView = normDept === 'design' || (normDept.includes('elect') && !normDept.includes('mech'));
  const isMechanicalView = normDept.includes('mech');
  const isPurchaseView = normDept.includes('purch') || normDept.includes('proc');
  const isStrictHandoverOnlyView = isDesignView || isMechanicalView || isPurchaseView;
  const visibleTabs = isDesignView
    ? FILTER_TABS.filter((t) => t.key === 'awaiting_acceptance')
    : isPurchaseView
      ? FILTER_TABS.filter((t) => t.key !== 'all')
      : FILTER_TABS;
  const effectiveTab = isDesignView
    ? 'awaiting_acceptance'
    : isPurchaseView && tab === 'all'
      ? 'awaiting_acceptance'
      : tab;

  const cards = useMemo(() => {
    const map = new Map();

    // 1. Awaiting Acceptance (from /api/jobs/incoming/list -> res.data.incomingJobs)
    (Array.isArray(incomingJobs) ? incomingJobs : []).forEach((item) => {
      const id = item?.jobId ?? item?.job_id ?? item?.id ?? item?._id;
      if (id === undefined || id === null) return;
      const matched = jobs.find((j) => String(j?.id ?? j?._id) === String(id)) || item;
      const rowList = Array.isArray(item?.handedOverRows) ? item.handedOverRows : [];

      if (isDesignView && rowList.length > 0) {
        const groupMap = new Map();
        rowList.forEach((row) => {
          const pName = String(row?.projectName || item?.projectName || matched?.projectName || '—').trim();
          const pKey = `${id}::${pName.toLowerCase()}`;
          if (!groupMap.has(pKey)) {
            groupMap.set(pKey, {
              projectName: pName,
              customerName: String(row?.customerName || item?.clientName || matched?.clientName || '').trim(),
              panels: [],
            });
          }
          groupMap.get(pKey).panels.push({
            jobNo: cleanJobNo(row?.jobNo || item?.jobNo || matched?.jobNo) || '—',
            panelName: String(row?.panelName || item?.panelName || matched?.panelName || 'Untitled Panel').trim(),
            qty: Number.isFinite(Number(row?.qty)) ? Number(row.qty) : 1,
          });
        });
        groupMap.forEach((grp, pKey) => {
          if (map.has(pKey)) return;
          const first = grp.panels[0] || {};
          map.set(pKey, {
            key: pKey,
            jobId: id,
            job: matched,
            jobNo: first.jobNo || cleanJobNo(item?.jobNo || matched?.jobNo) || '—',
            deptLabel: formatDeptLabel(item?.toDepartment || item?.department || matched?.currentDepartment || matched?.targetDepartment),
            panelName: grp.panels.length > 1 ? grp.projectName : (first.panelName || 'Untitled Panel'),
            customerName: grp.customerName,
            projectName: grp.projectName,
            panels: grp.panels,
            kind: 'awaiting_acceptance',
            statusLabel: 'Awaiting Acceptance',
            dotCls: 'bg-[#C8102E]',
            textCls: 'text-[#C8102E]',
          });
        });
        return;
      }

      const key = String(id);
      if (map.has(key)) return;

      map.set(key, {
        key,
        jobId: id,
        job: matched,
        jobNo: cleanJobNo(item?.jobNo || matched?.jobNo) || '—',
        deptLabel: formatDeptLabel(item?.toDepartment || item?.department || matched?.currentDepartment || matched?.targetDepartment),
        panelName: String(item?.panelName || matched?.panelName || 'Untitled Panel').trim(),
        customerName: String(item?.clientName || matched?.clientName || '').trim(),
        projectName: String(item?.projectName || matched?.projectName || '—').trim(),
        kind: 'awaiting_acceptance',
        statusLabel: 'Awaiting Acceptance',
        dotCls: 'bg-[#C8102E]',
        textCls: 'text-[#C8102E]',
      });
    });

    // 2. Awaiting Handover (only for non-Design/non-Mechanical views — Design & Mechanical should only see handed-over jobs)
    (Array.isArray(jobs) ? jobs : []).forEach((job) => {
      const id = job?.id ?? job?._id;
      if (id === undefined || id === null) return;
      const key = String(id);
      if (map.has(key)) return;
      const alreadyHasRowCards = [...map.values()].some((c) => String(c.jobId) === key);
      if (alreadyHasRowCards) return;

      const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();
      const dispDone = String(job?.departmentStatus?.dispatch || '').toLowerCase() === 'completed';
      if (lifecycle === 'completed' || dispDone || Boolean(job?.actualEndAt)) return;

      const hStatus = String(job?.handoverStatus || '').toLowerCase();
      if (hStatus.includes('submitted')) {
        map.set(key, {
          key,
          jobId: id,
          job,
          jobNo: cleanJobNo(job?.jobNo) || '—',
          deptLabel: formatDeptLabel(job?.currentDepartment || job?.targetDepartment),
          panelName: String(job?.panelName || 'Untitled Panel').trim(),
          customerName: String(job?.clientName || '').trim(),
          projectName: String(job?.projectName || '—').trim(),
          kind: 'awaiting_acceptance',
          statusLabel: 'Awaiting Acceptance',
          dotCls: 'bg-[#C8102E]',
          textCls: 'text-[#C8102E]',
        });
        return;
      }

      if (isStrictHandoverOnlyView) return;

      if (!hStatus || hStatus === 'none' || hStatus === 'not_started' || hStatus.includes('pending') || hStatus.includes('returned')) {
        map.set(key, {
          key,
          jobId: id,
          job,
          jobNo: cleanJobNo(job?.jobNo) || '—',
          deptLabel: formatDeptLabel(job?.currentDepartment || job?.targetDepartment),
          panelName: String(job?.panelName || 'Untitled Panel').trim(),
          customerName: String(job?.clientName || '').trim(),
          projectName: String(job?.projectName || '—').trim(),
          kind: 'awaiting_handover',
          statusLabel: 'Awaiting Handover',
          dotCls: 'bg-amber-500',
          textCls: 'text-amber-700',
        });
      }
    });

    return [...map.values()];
  }, [incomingJobs, jobs, isDesignView, isStrictHandoverOnlyView]);

  const counts = useMemo(() => {
    let awaitingAcceptance = 0;
    let awaitingHandover = 0;
    cards.forEach((c) => {
      if (c.kind === 'awaiting_acceptance') awaitingAcceptance += 1;
      else awaitingHandover += 1;
    });
    return {
      all: cards.length,
      awaiting_acceptance: awaitingAcceptance,
      awaiting_handover: awaitingHandover,
    };
  }, [cards]);

  const visibleCards = useMemo(() => {
    const filtered = effectiveTab === 'all'
      ? cards
      : cards.filter((c) => c.kind === effectiveTab);
    return isDesignView ? filtered : filtered.slice(0, 6);
  }, [cards, effectiveTab, isDesignView]);

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-bold text-white truncate">Incoming Job &amp; Handover</h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0 tabular-nums">
            {counts.all}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer"
            >
              View All →
            </button>
          )}
        </div>
      </div>

      {/* Compact Text Filter Tabs */}
      <div className="px-4 py-2 border-b border-slate-100 flex items-center gap-2 flex-wrap bg-slate-50/60">
        {visibleTabs.map((t) => {
          const isActive = effectiveTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#C8102E] text-white border-[#C8102E]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E]'
              }`}
            >
              {t.label} ({counts[t.key]})
            </button>
          );
        })}
      </div>

      {/* Project-Wise Clickable Cards OR Selected Project's Incoming Job Table */}
      <div className="p-3.5">
        {visibleCards.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No {tab === 'all' ? 'incoming or pending handover' : tab.replace('_', ' ')} jobs right now.
          </div>
        ) : (() => {
          const activeProjectCard = isDesignView && selectedProjectKey
            ? visibleCards.find((c) => c.key === selectedProjectKey)
            : null;

          if (activeProjectCard) {
            const panelRows = Array.isArray(activeProjectCard.panels) && activeProjectCard.panels.length > 0
              ? activeProjectCard.panels
              : [{
                  jobNo: activeProjectCard.jobNo,
                  panelName: activeProjectCard.panelName,
                  qty: 1,
                }];
            const totalTablePages = Math.max(1, Math.ceil(panelRows.length / TABLE_PAGE_SIZE));
            const safeTablePage = Math.min(tablePage, totalTablePages);
            const shownRows = tableViewAll
              ? panelRows
              : panelRows.slice((safeTablePage - 1) * TABLE_PAGE_SIZE, safeTablePage * TABLE_PAGE_SIZE);
            const offset = tableViewAll ? 0 : (safeTablePage - 1) * TABLE_PAGE_SIZE;
            const isAccepting = String(acceptingJobId) === String(activeProjectCard.jobId);

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectKey(null);
                        setTablePage(1);
                        setTableViewAll(false);
                      }}
                      className="h-7 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      ← Back to Projects
                    </button>
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold text-slate-900 truncate">
                        Project: {activeProjectCard.projectName || activeProjectCard.panelName}
                      </h3>
                      <p className="text-[10.5px] text-slate-500 truncate">
                        {panelRows.length} {panelRows.length === 1 ? 'Panel' : 'Panels'} · {activeProjectCard.customerName || '—'}
                      </p>
                    </div>
                  </div>
                  {activeProjectCard.kind === 'awaiting_acceptance' && (
                    <button
                      type="button"
                      onClick={() => onAccept?.(activeProjectCard)}
                      disabled={isAccepting}
                      className="h-7 px-3 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      {isAccepting ? 'Saving...' : 'Accept'}
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full min-w-[520px] text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                        <th className="py-2 px-3 w-[44px] text-center">#</th>
                        <th className="py-2 px-3 w-[135px]">Job No.</th>
                        <th className="py-2 px-3">Name of Panel</th>
                        <th className="py-2 px-3 w-[64px] text-center">Qty</th>
                        <th className="py-2 px-3 w-[150px]">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shownRows.map((p, idx) => (
                        <tr key={`${p.jobNo}-${idx}`} className="hover:bg-slate-50/80">
                          <td className="py-2 px-3 text-center text-slate-400 tabular-nums">{offset + idx + 1}</td>
                          <td className="py-2 px-3 font-mono font-bold text-[#C8102E] whitespace-nowrap">#{p.jobNo}</td>
                          <td className="py-2 px-3 font-medium text-slate-900">{p.panelName}</td>
                          <td className="py-2 px-3 text-center font-semibold text-slate-700 tabular-nums">{p.qty}</td>
                          <td className="py-2 px-3">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${activeProjectCard.textCls}`}>
                              <span className={`w-2 h-2 rounded-full ${activeProjectCard.dotCls}`} />
                              <span>{activeProjectCard.statusLabel}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {panelRows.length > TABLE_PAGE_SIZE && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    {!tableViewAll ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safeTablePage <= 1}
                          onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                          className="h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                        >
                          Prev
                        </button>
                        <span className="font-medium tabular-nums">
                          Page {safeTablePage} of {totalTablePages}
                        </span>
                        <button
                          type="button"
                          disabled={safeTablePage >= totalTablePages}
                          onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                          className="h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    ) : (
                      <span className="font-medium">Showing all {panelRows.length} panels</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setTableViewAll((prev) => !prev)}
                      className="h-7 px-3 rounded-md border border-[#C8102E]/30 bg-white hover:bg-red-50 text-[#C8102E] text-[11px] font-bold cursor-pointer"
                    >
                      {tableViewAll ? 'Paginate (7/page)' : `View All (${panelRows.length})`}
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleCards.map((card) => {
                const isAccepting = String(acceptingJobId) === String(card.jobId);
                const panelCount = Array.isArray(card.panels) ? card.panels.length : 1;
                const totalQty = Array.isArray(card.panels)
                  ? card.panels.reduce((sum, p) => sum + (Number(p.qty) || 0), 0)
                  : 1;
                return (
                  <article
                    key={card.key}
                    onClick={() => {
                      if (!isDesignView) return;
                      setSelectedProjectKey(card.key);
                      setTablePage(1);
                      setTableViewAll(false);
                    }}
                    className={`rounded-lg border border-slate-200 bg-white px-3.5 py-3 flex flex-col gap-2 transition-colors min-w-0 ${
                      isDesignView ? 'hover:border-[#C8102E]/50 hover:bg-red-50/15 cursor-pointer' : 'hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[#C8102E]">#{card.jobNo}</span>
                          <span className="text-slate-300">|</span>
                          <span className="truncate font-medium text-slate-600">{card.deptLabel}</span>
                        </div>
                        <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={card.projectName || card.panelName}>
                          {card.projectName || card.panelName}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {card.kind === 'awaiting_acceptance' && (
                          <button
                            type="button"
                            onClick={() => onAccept?.(card)}
                            disabled={isAccepting}
                            className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            {isAccepting ? 'Saving...' : 'Accept'}
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 truncate">
                      {panelCount} {panelCount === 1 ? 'Panel' : 'Panels'} · Total Qty: {totalQty}
                      {card.customerName ? ` · ${card.customerName}` : ''}
                    </p>

                    <div className="flex items-center justify-between gap-2">
                      <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${card.textCls}`}>
                        <span className={`w-2 h-2 rounded-full ${card.dotCls}`} />
                        <span>{card.statusLabel}</span>
                      </div>
                      {isDesignView && (
                        <span className="text-[10.5px] font-semibold text-[#C8102E]">
                          Click to view table →
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })()}
      </div>
    </section>
  );
}
