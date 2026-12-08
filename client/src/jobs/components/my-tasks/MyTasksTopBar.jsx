import React from 'react';
import { Search, X, RefreshCw, CheckSquare } from 'lucide-react';
import { DEPT_LABELS } from './myTasksConstants';

export default function MyTasksTopBar({
  effectiveDept,
  search,
  onSearchChange,
  filteredCount,
  jobsCount = 0,
  viewMode = 'all',
  onViewModeChange,
  refreshing,
  onRefresh,
  activeTab,
  onTabChange,
  filterCounts
}) {
  const tabs = [
    { id: 'all', label: 'All Tasks', count: filterCounts.all },
    { id: 'active', label: 'Active', count: filterCounts.active },
    { id: 'not_started', label: 'Not Started', count: filterCounts.notStarted },
    { id: 'due_today', label: 'Due Today', count: filterCounts.dueToday },
    { id: 'overdue', label: 'Overdue', count: filterCounts.overdue, danger: filterCounts.overdue > 0 },
    { id: 'completed', label: 'Completed', count: filterCounts.completed }
  ];

  return (
    <div className="bg-white p-4 rounded-xl border border-slate-200/90 border-t-2 border-t-[#0000AA] shadow-2xs space-y-3">
      {/* Top Row: Title + Search + Dept Filter + Count + Refresh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#0000AA] text-white flex items-center justify-center shrink-0">
            <CheckSquare size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-bold text-slate-900 tracking-tight">
                Active Tasks
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F0F0FF] text-[#0000AA] border border-[#0000AA]/20">
                {DEPT_LABELS[effectiveDept] || effectiveDept}
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              Manage daily tasks, log hours, and track delivery dates
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {onViewModeChange && (
            <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-bold">
              {[
                { id: 'all', label: `All (${filteredCount + jobsCount})` },
                { id: 'tasks', label: `Tasks (${filteredCount})` },
                { id: 'jobs', label: `My Jobs (${jobsCount})` }
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onViewModeChange(m.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    viewMode === m.id
                      ? 'bg-[#0000AA] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-[#EBF0FF] border border-[#0000AA]/20 rounded-lg text-[11.5px] font-medium text-slate-800 shrink-0">
            <select
              value={activeTab}
              onChange={(e) => onTabChange(e.target.value)}
              aria-label="Filter by Task Status"
              className="bg-transparent text-[11.5px] font-semibold text-[#0000AA] focus:outline-none cursor-pointer pr-1"
            >
              {tabs.map((tab) => (
                <option key={tab.id} value={tab.id}>
                  {tab.label} ({tab.count})
                </option>
              ))}
            </select>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-56">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search tasks..."
              className="w-full pl-8 pr-7 h-8 bg-slate-50 border border-slate-200 rounded-lg text-[11.5px] font-medium text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                title="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <span className="text-xs font-semibold text-slate-500">
            Found <strong className="text-[#0000AA]">{filteredCount}</strong>
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-8 px-3 inline-flex items-center gap-1.5 bg-[#F0F0FF] hover:bg-[#E2E2FF] text-[#0000AA] border border-[#0000AA]/20 rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
            title="Refresh Tasks"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

    </div>
  );
}
