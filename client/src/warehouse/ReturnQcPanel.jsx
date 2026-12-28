import { useState } from 'react';
import { RotateCcw, CheckCircle2, ShieldCheck } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function ReturnQcPanel({ returns = [], materials = [], mainName, prodName, onRefresh }) {
  const [form, setForm] = useState({ jobNumber: '', materialId: materials[0]?.id || '', returnQty: 1, returnReason: 'Unused after production' });
  const [error, setError] = useState('');

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await warehouseApi.requestReturn({
        jobNumber: form.jobNumber,
        materialId: Number(form.materialId),
        returnQty: Number(form.returnQty),
        returnReason: form.returnReason,
      });
      setForm({ ...form, jobNumber: '', returnQty: 1 });
      onRefresh?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Return request failed');
    }
  };

  const handleQc = async (r) => {
    const acc = window.prompt(`Accepted Reusable Qty (Total returned: ${r.returnQty}):`, String(r.returnQty));
    if (acc === null) return;
    const scr = window.prompt('Scrap / Rejected Qty:', '0') || '0';
    try {
      await warehouseApi.qcInspectReturn(r.id, {
        acceptedReusableQty: Number(acc),
        blockedInspectionQty: 0,
        scrapRejectedQty: Number(scr),
        qcNotes: 'QC Inspected',
      });
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'QC inspection failed');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-4">
      <div className="pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <RotateCcw size={16} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Unused Material Returns ({prodName} → {mainName}) &amp; QC</h2>
            <p className="text-[11px] text-slate-500">Default Source: {prodName} • Default Destination: {mainName}</p>
          </div>
        </div>
      </div>

      {error && <div className="p-2 rounded bg-rose-50 text-[#C8102E] text-xs border border-rose-200">{error}</div>}

      <form onSubmit={handleRequest} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input
          required
          value={form.jobNumber}
          onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
          placeholder="Job Number *"
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        />
        <select
          required
          value={form.materialId}
          onChange={(e) => setForm({ ...form, materialId: e.target.value })}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        >
          <option value="">Select Material...</option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
          ))}
        </select>
        <input
          type="number"
          min="0.01"
          step="any"
          required
          value={form.returnQty}
          onChange={(e) => setForm({ ...form, returnQty: e.target.value })}
          placeholder="Return Qty"
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        />
        <input
          value={form.returnReason}
          onChange={(e) => setForm({ ...form, returnReason: e.target.value })}
          placeholder="Reason"
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        />
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer">
          Return to {mainName}
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Return Ref</th>
              <th className="py-2 px-2">Job</th>
              <th className="py-2 px-2">Material</th>
              <th className="py-2 px-2 text-right">Return Qty</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 pl-2 text-right">Workflow Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {returns.length === 0 ? (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">No unused material returns yet.</td></tr>
            ) : (
              returns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 pr-2 font-mono font-semibold text-slate-800">{r.returnRef}</td>
                  <td className="py-2 px-2 text-slate-700">{r.jobNumber}</td>
                  <td className="py-2 px-2 font-medium text-slate-900">{r.materialName}</td>
                  <td className="py-2 px-2 text-right font-bold tabular-nums">{r.returnQty} {r.unit}</td>
                  <td className="py-2 px-2 font-semibold text-slate-700">{r.status}</td>
                  <td className="py-2 pl-2 text-right space-x-1">
                    {r.status === 'REQUESTED' && (
                      <button
                        type="button"
                        onClick={() => warehouseApi.verifyReturnWh2(r.id).then(onRefresh)}
                        className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        Verify WH2
                      </button>
                    )}
                    {r.status === 'IN_TRANSIT' && (
                      <button
                        type="button"
                        onClick={() => warehouseApi.receiveReturnWh1(r.id).then(onRefresh)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <CheckCircle2 size={10} /> Receive WH1
                      </button>
                    )}
                    {r.status === 'QC_PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleQc(r)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <ShieldCheck size={10} /> QC Inspect
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
