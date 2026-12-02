import React from 'react';
import { Search, X, RefreshCw, Filter, CheckSquare } from 'lucide-react';
import { DEPT_LABELS } from './myTasksConstants';

export default function MyTasksTopBar({
  effectiveDept,
  isAdmin,
  selectedDept,
  onDeptChange,
  search,
  onSearchChange,
  filteredCount,
  refreshing,
  onRefresh,
  activeTab,
  onTabChange,
  filterCounts
}) {
  const tabs = [
    { id: 'active', label: 'My Active Tasks', count: filterCounts.active },
    { id: 'not_started', label: 'Not Started', count: filterCounts.notStarted },
    { id: 'due_today', label: 'Due Today', count: filterCounts.dueToday },
    { id: 'overdue', label: 'Overdue', count: filterCounts.overdue, danger: filterCounts.overdue > 0 },
    { id: 'completed', label: 'Completed', count: filterCounts.completed },
    { id: 'all', label: 'All Tasks', count: filterCounts.all }
  ];

  return (
    <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs space-y-3.5">
      {/* Top Row: Title + Search + Dept Filter + Count + Refresh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-8 h-8 rounded-xl bg-blue-100 text-[#0000AA] flex items-center justify-center shrink-0">
            <CheckSquare size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900 tracking-tight">
                My Tasks
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#0000AA] border border-blue-200">
                {DEPT_LABELS[effectiveDept] || effectiveDept}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Manage daily tasks, log work hours, and track delivery dates
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-between sm:justify-end">
          {isAdmin && (
            <div className="inline-flex items-center gap-1.5 px-2.5 h-8 bg-[#0000AA]/5 border border-[#0000AA]/20 rounded-full text-[11.5px] font-medium text-slate-800 shrink-0">
              <Filter size={12} className="text-[#0000AA] shrink-0" />
              <select
                value={selectedDept}
                onChange={(e) => onDeptChange(e.target.value)}
                className="bg-transparent text-[11.5px] font-semibold text-slate-800 focus:outline-none cursor-pointer pr-1"
              >
                <option value="all">All Departments</option>
                <option value="marketing">Marketing</option>
                <option value="design">Design - Electrical</option>
                <option value="mechanical">Design - Mechanical</option>
                <option value="purchase">Procurement</option>
                <option value="production">Production &amp; QC &amp; Dispatch</option>
              </select>
            </div>
          )}

          {/* Search Pill */}
          <div className="relative w-52 sm:w-60">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search tasks..."
              className="w-full pl-8 pr-7 h-8 bg-slate-50 border border-slate-200/90 rounded-full text-[11.5px] font-medium text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA] transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                title="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <span className="text-xs font-semibold text-slate-500">
            Found <strong className="text-blue-700">{filteredCount}</strong> tasks
          </span>

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-8 px-3 flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0"
            title="Refresh Tasks"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin text-[#0000AA]' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Status Jump Filter Pills (Matched to /search-jobs) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-100">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                isSelected
                  ? 'bg-[#0000AA] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  isSelected
                    ? 'bg-white/20 text-white'
                    : tab.danger
                    ? 'bg-rose-100 text-rose-700 font-bold'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
