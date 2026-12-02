import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { CHECKLIST_ITEMS } from './jobDetailConfig';

export default function JobChecklistSection({ job, onToggleChecklist }) {
  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden md:block">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <th className="py-2.5 px-4">Requirement Item</th>
              <th className="py-2.5 px-4">Type</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {CHECKLIST_ITEMS.map(item => {
              const verified = Boolean(job.handoverChecklist && job.handoverChecklist[item.key]);
              return (
                <tr key={item.key} className="hover:bg-slate-50/50 transition-colors">
                  <td className="py-2.5 px-4 font-semibold text-slate-800">{item.label}</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.mandatory ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {item.mandatory ? 'Mandatory' : 'Optional'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        verified
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                          : 'bg-slate-100 text-slate-500 border-slate-300'
                      }`}
                    >
                      {verified ? (
                        <CheckCircle2 size={12} className="text-emerald-600" />
                      ) : (
                        <Clock size={12} className="text-slate-400" />
                      )}
                      {verified ? 'Verified' : 'Pending'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <button
                      type="button"
                      onClick={() => onToggleChecklist(item.key, verified)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        verified
                          ? 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50'
                          : 'bg-[#0000AA] text-white border-[#0000AA] hover:bg-[#000088]'
                      }`}
                    >
                      {verified ? 'Unverify' : 'Mark Verified'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked List */}
      <div className="md:hidden divide-y divide-slate-100">
        {CHECKLIST_ITEMS.map(item => {
          const verified = Boolean(job.handoverChecklist && job.handoverChecklist[item.key]);
          return (
            <div key={item.key} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">{item.label}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    item.mandatory ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {item.mandatory ? 'Mandatory' : 'Optional'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    verified
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-slate-100 text-slate-500 border-slate-300'
                  }`}
                >
                  {verified ? 'Verified' : 'Pending'}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleChecklist(item.key, verified)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                    verified
                      ? 'bg-white text-rose-600 border-rose-200'
                      : 'bg-[#0000AA] text-white border-[#0000AA]'
                  }`}
                >
                  {verified ? 'Unverify' : 'Mark Verified'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
