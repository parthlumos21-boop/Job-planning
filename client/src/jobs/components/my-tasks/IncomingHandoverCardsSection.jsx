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
  onReview,
  onAccept,
  acceptingJobId = null,
  onViewAll,
}) {
  const [tab, setTab] = useState('all');

  const cards = useMemo(() => {
    const map = new Map();

    // 1. Awaiting Acceptance (from /api/jobs/incoming/list -> res.data.incomingJobs)
    (Array.isArray(incomingJobs) ? incomingJobs : []).forEach((item) => {
      const id = item?.jobId ?? item?.job_id ?? item?.id ?? item?._id;
      if (id === undefined || id === null) return;
      const key = String(id);
      if (map.has(key)) return;

      const matched = jobs.find((j) => String(j?.id ?? j?._id) === key) || item;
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

    // 2. Awaiting Handover (active jobs pending outgoing handover submission)
    (Array.isArray(jobs) ? jobs : []).forEach((job) => {
      const id = job?.id ?? job?._id;
      if (id === undefined || id === null) return;
      const key = String(id);
      if (map.has(key)) return;

      const lifecycle = String(job?.lifecycleStatus || '').toLowerCase();
      const dispDone = String(job?.departmentStatus?.dispatch || '').toLowerCase() === 'completed';
      if (lifecycle === 'completed' || dispDone || Boolean(job?.actualEndAt)) return;

      const hStatus = String(job?.handoverStatus || '').toLowerCase();
      if (hStatus === 'submitted') {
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
  }, [incomingJobs, jobs]);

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
    if (tab === 'all') return cards.slice(0, 6);
    return cards.filter((c) => c.kind === tab).slice(0, 6);
  }, [cards, tab]);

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
        {FILTER_TABS.map((t) => {
          const isActive = tab === t.key;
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

      {/* 2-Column Plain Manual Cards */}
      <div className="p-3.5">
        {visibleCards.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No {tab === 'all' ? 'incoming or pending handover' : tab.replace('_', ' ')} jobs right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleCards.map((card) => {
              const isAccepting = String(acceptingJobId) === String(card.jobId);
              return (
                <article
                  key={card.key}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-3 flex flex-col gap-2 hover:border-slate-300 transition-colors min-w-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[#C8102E]">#{card.jobNo}</span>
                        <span className="text-slate-300">|</span>
                        <span className="truncate font-medium text-slate-600">{card.deptLabel}</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={card.panelName}>
                        {card.panelName}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onReview?.(card.job)}
                        className="h-7 px-2.5 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        Review
                      </button>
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
                    {[card.customerName, card.projectName].filter(Boolean).join(' · ') || '—'}
                  </p>

                  <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${card.textCls}`}>
                    <span className={`w-2 h-2 rounded-full ${card.dotCls}`} />
                    <span>{card.statusLabel}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
