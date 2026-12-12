import React from 'react';
import { Check, AlertCircle } from 'lucide-react';

export default function JobReadinessSection({ readinessChecks, readinessCount }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>Evaluates mandatory prerequisites before planning execution.</span>
        <span className="font-bold text-[#C8102E]">
          {readinessCount} / {readinessChecks.length} Criteria Ready
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {readinessChecks.map((chk, i) => (
          <div
            key={i}
            className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
              chk.ok ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`p-1.5 rounded-lg text-white shrink-0 ${chk.ok ? 'bg-emerald-600' : 'bg-slate-400'}`}>
                {chk.ok ? <Check size={13} /> : <AlertCircle size={13} />}
              </div>
              <span className="text-xs font-semibold text-slate-800 truncate" title={chk.label}>
                {chk.label}
              </span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                chk.ok
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-slate-200 text-slate-600 border-slate-300'
              }`}
            >
              {chk.ok ? 'Ready' : 'Pending'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
