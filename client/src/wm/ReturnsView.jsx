import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';

export default function ReturnsView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try { setWs(await wmApi.getWorkspace()); } catch (e) { toast(e?.response?.data?.detail || 'Load failed.', 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const canConfirm = role === 'Warehouse Admin' || role === 'Warehouse 1 User';
  const rows = (ws?.returns || []).filter((r) => {
    if (status !== 'ALL' && r.status !== status) return false;
    if (search.trim() && !`${r.materialName} ${r.jobNumber} ${r.returnedByName} ${r.receivedByName}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const handleConfirm = async (id) => {
    try {
      await wmApi.confirmReturn(id);
      toast('Return confirmed back into Warehouse 1.');
      await load();
    } catch (e) { toast(e?.response?.data?.detail || 'Confirm failed.', 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Material Returns (W2 → W1)</h1>
        <div className="flex flex-wrap gap-2">
          {['ALL', 'Return Pending', 'Returned'].map((s) => (
            <button key={s} type="button" onClick={() => setStatus(s)} className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${status === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}`}>{s === 'ALL' ? 'All' : s}</button>
          ))}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." className="pl-7 pr-3 py-1 rounded-lg border border-slate-300 text-xs w-44" />
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr><th className="py-2.5 px-3">Date</th><th className="py-2.5 px-2">Material</th><th className="py-2.5 px-2">Job No</th><th className="py-2.5 px-2 text-right">Return Qty</th><th className="py-2.5 px-2">Returned By</th><th className="py-2.5 px-2">Received By</th><th className="py-2.5 px-2">Confirmed</th><th className="py-2.5 px-3 text-right">Status / Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? <tr><td colSpan={8} className="py-8 text-center text-slate-400">No material returns found.</td></tr> : rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 tabular-nums text-slate-500">{r.returnDate}</td>
                  <td className="py-2 px-2 font-semibold text-slate-900">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.jobNumber}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{r.returnQty} {r.unit}</td>
                  <td className="py-2 px-2 text-slate-700">{r.returnedByName}</td>
                  <td className="py-2 px-2 text-slate-700">{r.receivedByName}</td>
                  <td className="py-2 px-2 tabular-nums text-slate-500">{r.confirmedDate || '—'}</td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    {r.status === 'Return Pending' && canConfirm ? (
                      <button type="button" onClick={() => handleConfirm(r.id)} className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer"><CheckCircle2 size={13} /> Confirm Return</button>
                    ) : (
                      <span className={r.status === 'Returned' ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>{r.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
