import React from 'react';
import { Clock, CheckCircle2, Layers, CheckSquare } from 'lucide-react';

export default function MyTasksEffortStrip({ effortSummary, filterCounts }) {
  return (
    <div className="bg-white px-3.5 py-2 rounded-lg border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-slate-600">
          <Clock size={13} className="text-[#0000AA]" />
          <span>Est. Effort:</span>
          <strong className="text-slate-900">{effortSummary.totalEstimated} hrs</strong>
        </div>
        <div className="inline-flex items-center gap-1.5 text-slate-600">
          <CheckCircle2 size={13} className="text-[#0000AA]" />
          <span>Logged:</span>
          <strong className="text-[#0000AA]">{effortSummary.totalActual} hrs</strong>
        </div>
        <div className="inline-flex items-center gap-1.5 text-slate-600">
          <Layers size={13} className="text-[#0000AA]" />
          <span>Remaining:</span>
          <strong className="text-slate-900">{effortSummary.remaining} hrs</strong>
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 text-slate-600">
        <CheckSquare size={13} className="text-[#0000AA]" />
        <span>Active / Done:</span>
        <strong className="text-[#0000AA]">{filterCounts.active}</strong>
        <span className="text-slate-300">/</span>
        <strong className="text-emerald-600">{filterCounts.completed}</strong>
      </div>
    </div>
  );
}
