import React from 'react';
import { Compass, Settings, ShoppingBag, Factory, Megaphone } from 'lucide-react';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';

const DEPT_ICONS = {
  marketing: Megaphone,
  design: Compass,
  mechanical: Settings,
  purchase: ShoppingBag,
  production: Factory
};

const DEPT_LABELS = Object.fromEntries(
  TRACKED_DEPARTMENTS.map((d) => [d.key, d.label])
);

export default function DepartmentMetricCard({ deptKey, stats, isSelected, onClick }) {
  const Icon = DEPT_ICONS[deptKey] || Megaphone;
  const label = DEPT_LABELS[deptKey] || deptKey;

  const total = stats?.total || 0;
  const completed = stats?.completed || 0;
  const pending = Math.max(0, total - completed);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left w-full rounded-xl border px-3 py-2 transition-all duration-150 cursor-pointer ${
        isSelected
          ? 'bg-[#F0F0FF] border-[#0000AA] ring-1 ring-[#0000AA] shadow-xs'
          : 'bg-white border-slate-200/90 hover:border-[#0000AA]/40 hover:bg-slate-50/60 shadow-2xs'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`p-1.5 rounded-lg shrink-0 transition-colors ${
              isSelected
                ? 'bg-[#0000AA] text-white'
                : 'bg-[#F0F0FF] text-[#0000AA]'
            }`}
          >
            <Icon size={14} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <h4 className={`text-xs font-bold truncate ${isSelected ? 'text-[#0000AA]' : 'text-slate-800'}`}>
              {label}
            </h4>
            <p className="text-[11px] text-slate-500 leading-tight">{total} Jobs</p>
          </div>
        </div>
        <span
          className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
            isSelected
              ? 'bg-[#0000AA] text-white'
              : 'bg-[#F0F0FF] text-[#0000AA]'
          }`}
        >
          {percent}%
        </span>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden mb-1.5">
        <div
          className="h-full rounded-full transition-all duration-500 bg-[#0000AA]"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Numbers Breakdown */}
      <div className="flex items-center justify-between text-[11px] text-slate-600 font-medium leading-none">
        <span>Done: <strong className="text-slate-900">{completed}</strong></span>
        <span>Pending: <strong className="text-[#0000AA]">{pending}</strong></span>
      </div>
    </button>
  );
}
