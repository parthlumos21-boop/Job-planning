import { useEffect, useState } from 'react';
import { X, Calculator, CheckCircle2, AlertTriangle, ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import WmStatusBadge from './WmStatusBadge';

export default function WmFormulaAuditModal({ open, warehouse = 'W1', onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError('');
    setExpandedId(null);
    const fn = warehouse === 'W2' ? wmApi.getW2Audit : wmApi.getW1Audit;
    fn()
      .then((res) => setData(res))
      .catch((e) => setError(e?.response?.data?.detail || 'Failed to load audit report.'))
      .finally(() => setLoading(false));
  }, [open, warehouse]);

  if (!open) return null;

  const items = (data?.items || []).filter((it) => {
    if (filter === 'BALANCED') return it.status === 'Balanced';
    if (filter === 'DIFF') return it.status !== 'Balanced';
    return true;
  });

  const isW2 = warehouse === 'W2';

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <Calculator size={18} className="text-blue-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {isW2 ? 'Warehouse 2' : 'Warehouse 1'} — Formula &amp; Audit Check
              </h2>
              <p className="text-[11px] text-slate-500">{data?.warehouseName || ''}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="px-5 py-2.5 bg-blue-50 border-b border-blue-200 flex items-center gap-2 text-xs text-blue-900">
          <ShieldCheck size={14} className="shrink-0 text-blue-700" />
          <span><strong>Read-Only Audit:</strong> Recomputes expected balances strictly from transactions. Never silently modifies stock.</span>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {loading ? (
            <div className="py-12 text-center text-slate-500">Running calculation audit...</div>
          ) : error ? (
            <div className="py-8 text-center text-rose-600 font-semibold">{error}</div>
          ) : data ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {(data.formulas || []).map((f) => (
                  <div key={f.label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase text-slate-500">{f.label}</div>
                    <div className="font-mono text-[11px] text-slate-800 mt-0.5">{f.expression}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setFilter('ALL')} className={`px-3 py-1 rounded-lg border font-semibold cursor-pointer ${filter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-300 text-slate-700'}`}>
                    All ({data.summary?.totalItems ?? 0})
                  </button>
                  <button type="button" onClick={() => setFilter('BALANCED')} className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg border font-semibold cursor-pointer ${filter === 'BALANCED' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white border-slate-300 text-emerald-700'}`}>
                    <CheckCircle2 size={12} /> Balanced ({data.summary?.balancedCount ?? 0})
                  </button>
                  <button type="button" onClick={() => setFilter('DIFF')} className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg border font-semibold cursor-pointer ${filter === 'DIFF' ? 'bg-rose-700 text-white border-rose-700' : 'bg-white border-slate-300 text-rose-700'}`}>
                    <AlertTriangle size={12} /> Check Difference ({data.summary?.differenceCount ?? 0})
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-2 w-7" />
                        <th className="py-2 px-2">Material</th>
                        <th className="py-2 px-2 text-right">Stored</th>
                        <th className="py-2 px-2 text-right">Expected</th>
                        <th className="py-2 px-2 text-right">Difference</th>
                        {isW2 ? (
                          <>
                            <th className="py-2 px-2 text-right">Reserved</th>
                            <th className="py-2 px-2 text-right">Used</th>
                            <th className="py-2 px-2 text-right">Unused</th>
                            <th className="py-2 px-2 text-right">Available</th>
                          </>
                        ) : (
                          <>
                            <th className="py-2 px-2 text-right">In Transit</th>
                            <th className="py-2 px-2 text-right">Gross Trf</th>
                            <th className="py-2 px-2 text-right">Returned</th>
                            <th className="py-2 px-2 text-right">Net Trf</th>
                          </>
                        )}
                        <th className="py-2 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.length === 0 ? (
                        <tr><td colSpan={10} className="py-8 text-center text-slate-400">No items match this filter.</td></tr>
                      ) : items.map((it) => {
                        const openRow = expandedId === it.materialId;
                        return (
                          <>
                            <tr key={it.materialId} onClick={() => setExpandedId(openRow ? null : it.materialId)} className="hover:bg-slate-50 cursor-pointer">
                              <td className="py-2 px-2 text-slate-400">{openRow ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                              <td className="py-2 px-2 font-semibold text-slate-900">{it.materialName} <span className="text-slate-400 font-normal">({it.unit})</span></td>
                              <td className="py-2 px-2 text-right tabular-nums font-bold">{it.storedQty}</td>
                              <td className="py-2 px-2 text-right tabular-nums font-bold text-blue-700">{it.expectedQty}</td>
                              <td className={`py-2 px-2 text-right tabular-nums font-bold ${Math.abs(it.differenceQty) > 0.001 ? 'text-rose-700' : 'text-emerald-700'}`}>{it.differenceQty}</td>
                              {isW2 ? (
                                <>
                                  <td className="py-2 px-2 text-right tabular-nums">{it.reservedQty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums">{it.usedQty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums">{it.unusedQty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums text-emerald-700 font-semibold">{it.availableQty}</td>
                                </>
                              ) : (
                                <>
                                  <td className="py-2 px-2 text-right tabular-nums text-amber-700">{it.inTransitQty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums">{it.grossTransferredQty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums">{it.returnedToW1Qty}</td>
                                  <td className="py-2 px-2 text-right tabular-nums font-semibold">{it.netTransferredQty}</td>
                                </>
                              )}
                              <td className="py-2 px-3 text-right"><WmStatusBadge status={it.status} /></td>
                            </tr>
                            {openRow && (
                              <tr key={`${it.materialId}-tx`} className="bg-slate-50/70">
                                <td colSpan={10} className="px-6 py-3">
                                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1.5">Transaction Breakdown (Latest {it.transactions?.length || 0})</div>
                                  {(!it.transactions || it.transactions.length === 0) ? (
                                    <div className="text-slate-400 italic">No transactions recorded yet.</div>
                                  ) : (
                                    <div className="max-h-40 overflow-y-auto border border-slate-200 rounded bg-white">
                                      <table className="w-full text-[11px]">
                                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                          <tr><th className="py-1 px-2 text-left">Date</th><th className="py-1 px-2 text-left">Ref</th><th className="py-1 px-2 text-left">Type</th><th className="py-1 px-2 text-right">Qty</th><th className="py-1 px-2 text-left">Job</th><th className="py-1 px-2 text-left">By</th></tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {it.transactions.map((tx) => (
                                            <tr key={tx.id}>
                                              <td className="py-1 px-2 tabular-nums text-slate-500">{tx.date}</td>
                                              <td className="py-1 px-2 font-mono text-slate-600">{tx.referenceNo}</td>
                                              <td className="py-1 px-2">{tx.type}</td>
                                              <td className="py-1 px-2 text-right tabular-nums font-semibold">{tx.quantity}</td>
                                              <td className="py-1 px-2 text-slate-600">{tx.jobNumber}</td>
                                              <td className="py-1 px-2 text-slate-600">{tx.performedBy}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
