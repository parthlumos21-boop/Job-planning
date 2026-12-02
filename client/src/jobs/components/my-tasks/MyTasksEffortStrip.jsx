import React from 'react';
import { Clock, CheckCircle2, Layers, CheckSquare } from 'lucide-react';

export default function MyTasksEffortStrip({ effortSummary, filterCounts }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div className="px-4 py-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Estimated Effort</div>
          <div className="text-lg font-black text-slate-900 mt-0.5">
            {effortSummary.totalEstimated} <span className="text-xs font-medium text-slate-400">hrs</span>
          </div>
        </div>
        <Clock size={16} className="text-[#0000AA] shrink-0" />
      </div>

      <div className="px-4 py-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Actual Logged</div>
          <div className="text-lg font-black text-blue-700 mt-0.5">
            {effortSummary.totalActual} <span className="text-xs font-medium text-blue-400">hrs</span>
          </div>
        </div>
        <CheckCircle2 size={16} className="text-blue-600 shrink-0" />
      </div>

      <div className="px-4 py-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Remaining</div>
          <div className="text-lg font-black text-amber-600 mt-0.5">
            {effortSummary.remaining} <span className="text-xs font-medium text-amber-400">hrs</span>
          </div>
        </div>
        <Layers size={16} className="text-amber-600 shrink-0" />
      </div>

      <div className="px-4 py-3 bg-white rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between">
        <div>
          <div className="text-[11px] font-semibold text-slate-500">Active / Done</div>
          <div className="text-lg font-black text-slate-900 mt-0.5">
            <span className="text-[#0000AA]">{filterCounts.active}</span>
            <span className="text-slate-300 font-light mx-1">/</span>
            <span className="text-emerald-600">{filterCounts.completed}</span>
          </div>
        </div>
        <CheckSquare size={16} className="text-emerald-600 shrink-0" />
      </div>
    </div>
  );
}
