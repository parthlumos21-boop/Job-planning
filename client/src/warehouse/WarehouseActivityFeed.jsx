import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  ClipboardList,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'INWARD', label: 'Inward' },
  { key: 'OUTWARD', label: 'Outward' },
  { key: 'TRANSFER', label: 'Transfer' },
  { key: 'RETURN', label: 'Return' },
  { key: 'REQUEST', label: 'Request' },
  { key: 'IMPORT', label: 'Import' },
];

const CATEGORY_STYLE = {
  INWARD: {
    Icon: ArrowDownLeft,
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  OUTWARD: {
    Icon: ArrowUpRight,
    iconBg: 'bg-rose-50 text-[#C8102E] border-rose-200',
    badge: 'bg-rose-50 text-[#C8102E] border-rose-200',
  },
  TRANSFER: {
    Icon: ArrowRightLeft,
    iconBg: 'bg-blue-50 text-blue-700 border-blue-200',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  RETURN: {
    Icon: RotateCcw,
    iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  REQUEST: {
    Icon: ClipboardList,
    iconBg: 'bg-amber-50 text-amber-700 border-amber-200',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  IMPORT: {
    Icon: Upload,
    iconBg: 'bg-purple-50 text-purple-700 border-purple-200',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  ADJUSTMENT: {
    Icon: SlidersHorizontal,
    iconBg: 'bg-slate-100 text-slate-700 border-slate-200',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatRelativeTime(timestamp) {
  if (!timestamp) return '';
  const dt = new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return '';
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return dt.toLocaleDateString([], { day: '2-digit', month: 'short' });
}

function resolveCategory(ev) {
  if (ev.category && CATEGORY_STYLE[ev.category]) return ev.category;
  const t = String(ev.type || '').toUpperCase();
  if (t.includes('INWARD')) return 'INWARD';
  if (t.includes('OUTWARD') || t.includes('ISSUE') || t.includes('CONSUMPTION')) return 'OUTWARD';
  if (t.includes('TRANSFER')) return 'TRANSFER';
  if (t.includes('RETURN')) return 'RETURN';
  if (t.includes('REQUEST')) return 'REQUEST';
  if (t.includes('IMPORT')) return 'IMPORT';
  return 'ADJUSTMENT';
}

export default function WarehouseActivityFeed({ refreshTrigger = 0, limit = 25, warehouseId = null }) {
  const [events, setEvents] = useState([]);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchFeed = useCallback(
    async (isBackground = false) => {
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const params = { limit, eventType: activeFilter };
        if (warehouseId) params.warehouseId = warehouseId;
        const data = await warehouseApi.getActivityFeed(params);
        setEvents(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err?.response?.data?.detail || 'Failed to load activity feed.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [limit, activeFilter, warehouseId]
  );

  // Initial fetch and whenever filter, warehouse, or parent refreshTrigger changes
  useEffect(() => {
    fetchFeed(events.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchFeed, refreshTrigger]);

  // Live polling every 30s when tab is visible
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchFeed(true);
    }, 30000);
    return () => clearInterval(id);
  }, [fetchFeed]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col h-full">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <Activity size={15} className="text-[#C8102E] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">Warehouse Activity Feed</h2>
            <p className="text-[11px] text-slate-500">
              Live inward, outward, transfers, returns, requests &amp; imports
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fetchFeed(true)}
          disabled={loading || refreshing}
          title="Refresh Activity Feed"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0 disabled:opacity-60"
        >
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Event Type Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2.5 pb-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setActiveFilter(f.key)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer ${
              activeFilter === f.key
                ? 'bg-[#C8102E] text-white border-[#C8102E]'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="mt-1 space-y-2.5 max-h-[300px] overflow-y-auto pr-1 flex-1">
        {loading ? (
          <div className="space-y-2.5 py-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-start gap-2.5 animate-pulse">
                <div className="w-7 h-7 rounded-lg bg-slate-100 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 bg-slate-100 rounded w-3/4" />
                  <div className="h-2.5 bg-slate-100 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="py-6 px-3 text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8102E]">
              <AlertCircle size={14} /> {error}
            </div>
            <div>
              <button
                type="button"
                onClick={() => fetchFeed(false)}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : events.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">
            No {activeFilter === 'ALL' ? '' : `${activeFilter.toLowerCase()} `}activity found.
          </p>
        ) : (
          events.map((ev) => {
            const cat = resolveCategory(ev);
            const style = CATEGORY_STYLE[cat] || CATEGORY_STYLE.ADJUSTMENT;
            const { Icon } = style;
            const exactTime = ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '';

            return (
              <div
                key={ev.id}
                className="flex items-start gap-2.5 text-xs p-2 rounded-lg border border-transparent hover:border-slate-200 hover:bg-slate-50/70 transition-colors"
              >
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${style.iconBg}`}
                >
                  <Icon size={13} strokeWidth={2.2} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 truncate">{ev.material}</span>
                    <span
                      title={exactTime}
                      className="text-[10px] text-slate-400 shrink-0 tabular-nums"
                    >
                      {formatRelativeTime(ev.timestamp)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span
                      className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold uppercase border ${style.badge}`}
                    >
                      {String(ev.type || cat).replace(/_/g, ' ')}
                    </span>
                    {ev.quantity && (
                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                        {ev.quantity}
                      </span>
                    )}
                    {ev.location && (
                      <span className="text-[11px] text-slate-500 truncate">• {ev.location}</span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                    By {ev.employee || 'System'}
                    {ev.jobNumber ? ` • Job ${ev.jobNumber}` : ''}
                    {ev.referenceNo ? ` • ${ev.referenceNo}` : ''}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
