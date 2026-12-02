import React from 'react';
import { RefreshCw } from 'lucide-react';

export default function PlanningDashboardHeader({
  onRefresh,
  refreshing,
  lastUpdated,
  isLive = true
}) {
  const formatTime = (date) => {
    if (!date) return 'Just now';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white px-5 py-3.5 rounded-xl border border-slate-200/90 shadow-xs">
      <div>
        <h1 className="text-lg font-bold text-slate-900 tracking-tight leading-none">
          Job Planning
        </h1>
        <p className="text-xs text-slate-500 font-normal mt-1 leading-none">
          Manage and monitor all department jobs.
        </p>
      </div>

      <div className="flex items-center gap-3">
        {/* Live indicator & Last Updated */}
        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium">
          {isLive && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          )}
          <span className="hidden sm:inline text-slate-400">•</span>
          <span className="text-slate-500 text-[11px]">
            Updated {lastUpdated ? formatTime(lastUpdated) : 'Just now'}
          </span>
        </div>

        {/* Refresh button */}
        <button
          onClick={onRefresh}
          disabled={refreshing}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900 text-xs font-semibold shadow-2xs transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
          title="Refresh dashboard data"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin text-indigo-600' : 'text-slate-500'} />
          <span>Refresh</span>
        </button>
      </div>
    </div>
  );
}
