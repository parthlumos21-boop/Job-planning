import React from 'react';
import { Clock, CheckCircle2, Layers, CheckSquare } from 'lucide-react';

export default function MyTasksEffortStrip({ effortSummary, filterCounts }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="px-3.5 py-2.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 truncate">Estimated Effort</div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
            {effortSummary.totalEstimated} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-[#F0F0FF] text-[#0000AA] flex items-center justify-center shrink-0">
          <Clock size={15} />
        </div>
      </div>

      <div className="px-3.5 py-2.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 truncate">Actual Logged</div>
          <div className="text-base sm:text-lg font-black text-[#0000AA] mt-0.5">
            {effortSummary.totalActual} <span className="text-xs font-medium text-blue-400">hrs</span>
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-[#F0F0FF] text-[#0000AA] flex items-center justify-center shrink-0">
          <CheckCircle2 size={15} />
        </div>
      </div>

      <div className="px-3.5 py-2.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 truncate">Remaining</div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
            {effortSummary.remaining} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-[#F0F0FF] text-[#0000AA] flex items-center justify-center shrink-0">
          <Layers size={15} />
        </div>
      </div>

      <div className="px-3.5 py-2.5 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-slate-500 truncate">Active / Done</div>
          <div className="text-base sm:text-lg font-black text-slate-900 mt-0.5">
            <span className="text-[#0000AA]">{filterCounts.active}</span>
            <span className="text-slate-300 font-light mx-1">/</span>
            <span className="text-emerald-600">{filterCounts.completed}</span>
          </div>
        </div>
        <div className="w-8 h-8 rounded-lg bg-[#F0F0FF] text-[#0000AA] flex items-center justify-center shrink-0">
          <CheckSquare size={15} />
        </div>
      </div>
    </div>
  );
}
