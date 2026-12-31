import { useEffect, useState } from 'react';
import { X, Layers } from 'lucide-react';
import { wmApi } from '../services/wmApi';

export default function WmMaterialBreakdownDrawer({ materialId, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!materialId) return;
    setLoading(true);
    wmApi
      .getMaterialBreakdown(materialId)
      .then((res) => setData(res))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [materialId]);

  if (!materialId) return null;

  const w1 = data?.warehouse1 || {};
  const w2 = data?.warehouse2 || {};
  const unit = data?.material?.unit || '';

  return (
    <div className="fixed inset-0 z-[75] flex justify-end bg-slate-900/40" role="dialog" aria-modal="true">
      <div className="bg-white w-full max-w-xl h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Layers size={18} className="text-blue-700" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">{data?.material?.name || 'Material Breakdown'}</h2>
              <p className="text-[11px] text-slate-500 font-mono">{data?.material?.sku || ''}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={18} /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
          {loading ? (
            <div className="py-12 text-center text-slate-500">Loading calculation breakdown...</div>
          ) : !data ? (
            <div className="py-12 text-center text-rose-600">Failed to load material details.</div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">Warehouse 1 — {w1.name}</div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-slate-50 rounded p-2"><div className="text-[10px] text-slate-500">Physical Total</div><div className="font-bold tabular-nums text-sm">{w1.physicalTotal} {unit}</div></div>
                  <div className="bg-amber-50 rounded p-2"><div className="text-[10px] text-amber-700">In Transit</div><div className="font-bold tabular-nums text-sm text-amber-800">{w1.inTransit} {unit}</div></div>
                  <div className="bg-emerald-50 rounded p-2"><div className="text-[10px] text-emerald-700">Available</div><div className="font-bold tabular-nums text-sm text-emerald-800">{w1.available} {unit}</div></div>
                  <div className="bg-slate-50 rounded p-2"><div className="text-[10px] text-slate-500">Gross Trf</div><div className="font-bold tabular-nums">{w1.grossTransferred} {unit}</div></div>
                  <div className="bg-slate-50 rounded p-2"><div className="text-[10px] text-slate-500">Returned</div><div className="font-bold tabular-nums">{w1.returnedToW1} {unit}</div></div>
                  <div className="bg-blue-50 rounded p-2"><div className="text-[10px] text-blue-700">Net Trf</div><div className="font-bold tabular-nums text-blue-800">{w1.netTransferred} {unit}</div></div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
                <div className="text-[10px] font-bold uppercase text-slate-500">Warehouse 2 — {w2.name}</div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-slate-50 rounded p-2"><div className="text-[10px] text-slate-500">Received</div><div className="font-bold tabular-nums text-sm">{w2.received} {unit}</div></div>
                  <div className="bg-blue-50 rounded p-2"><div className="text-[10px] text-blue-700">Reserved</div><div className="font-bold tabular-nums text-sm text-blue-800">{w2.reserved} {unit}</div></div>
                  <div className="bg-emerald-50 rounded p-2"><div className="text-[10px] text-emerald-700">Available</div><div className="font-bold tabular-nums text-sm text-emerald-800">{w2.available} {unit}</div></div>
                  <div className="bg-amber-50 rounded p-2"><div className="text-[10px] text-amber-700">Used</div><div className="font-bold tabular-nums">{w2.used} {unit}</div></div>
                  <div className="bg-violet-50 rounded p-2"><div className="text-[10px] text-violet-700">Unused</div><div className="font-bold tabular-nums text-violet-800">{w2.unused} {unit}</div></div>
                  <div className="bg-rose-50 rounded p-2"><div className="text-[10px] text-rose-700">Pending Ret</div><div className="font-bold tabular-nums text-rose-800">{w2.pendingReturn} {unit}</div></div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-900 mb-2">Job-wise Reservations ({data.jobs?.length || 0})</h3>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <tr><th className="py-1.5 px-2">Job</th><th className="py-1.5 px-1.5 text-right">Res</th><th className="py-1.5 px-1.5 text-right">Used</th><th className="py-1.5 px-1.5 text-right">Ret</th><th className="py-1.5 px-1.5 text-right">Pend</th><th className="py-1.5 px-1.5 text-right">Unused</th><th className="py-1.5 px-2 text-right">Ret&apos;able</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(!data.jobs || data.jobs.length === 0) ? (
                        <tr><td colSpan={7} className="py-4 text-center text-slate-400">No job reservations yet.</td></tr>
                      ) : data.jobs.map((j) => (
                        <tr key={j.allocationId}>
                          <td className="py-1.5 px-2 font-semibold">{j.jobNumber}</td>
                          <td className="py-1.5 px-1.5 text-right tabular-nums text-blue-700">{j.reservedQty}</td>
                          <td className="py-1.5 px-1.5 text-right tabular-nums text-amber-700">{j.usedQty}</td>
                          <td className="py-1.5 px-1.5 text-right tabular-nums">{j.returnedQty}</td>
                          <td className="py-1.5 px-1.5 text-right tabular-nums text-rose-700">{j.pendingReturnQty}</td>
                          <td className="py-1.5 px-1.5 text-right tabular-nums text-violet-700 font-semibold">{j.unusedQty}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums text-emerald-700 font-bold">{j.returnableQty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-900 mb-2">Transaction Timeline ({data.transactions?.length || 0})</h3>
                <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 sticky top-0">
                      <tr><th className="py-1.5 px-2">Date</th><th className="py-1.5 px-2">Ref</th><th className="py-1.5 px-2">Type</th><th className="py-1.5 px-2 text-right">Qty</th><th className="py-1.5 px-2">By</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(!data.transactions || data.transactions.length === 0) ? (
                        <tr><td colSpan={5} className="py-4 text-center text-slate-400">No transactions yet.</td></tr>
                      ) : data.transactions.map((t) => (
                        <tr key={t.id}>
                          <td className="py-1.5 px-2 tabular-nums text-slate-500">{t.date}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-600">{t.referenceNo}</td>
                          <td className="py-1.5 px-2">{t.type}</td>
                          <td className="py-1.5 px-2 text-right tabular-nums font-semibold">{t.quantity}</td>
                          <td className="py-1.5 px-2 text-slate-600">{t.performedBy}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
