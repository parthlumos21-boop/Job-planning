import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, CheckCircle2, Package } from 'lucide-react';
import { warehouseApi } from '../../../services/warehouseApi';

export default function JobMaterialManagementTab({ jobId, isAdmin = false }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    if (!jobId) return;
    setLoading(true);
    warehouseApi
      .getJobMaterialSummary(jobId)
      .then(setSummary)
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  }, [jobId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBomUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const items = raw
        .map((r) => ({
          materialCode: String(r['Material Code'] || r.materialCode || r.SKU || '').trim(),
          requiredQty: Number(r['Required Qty'] ?? r.requiredQty ?? r.Qty ?? 0) || 0,
        }))
        .filter((x) => x.materialCode && x.requiredQty > 0);
      const res = await warehouseApi.uploadJobBom(jobId, { fileName: file.name, items });
      setMsg(`BOM uploaded: ${res.matchedCount} matched, ${res.unmatchedCount} unmatched.`);
      load();
    } catch (err) {
      setMsg(err?.response?.data?.detail || 'BOM upload failed.');
    }
  };

  const handleReconcile = async () => {
    try {
      await warehouseApi.reconcileJob(jobId, 'Reconciled from Job Detail');
      setMsg('Job material reconciliation closed.');
      load();
    } catch (err) {
      setMsg(err?.response?.data?.detail || 'Reconciliation failed.');
    }
  };

  if (loading) {
    return <div className="p-6 text-xs text-slate-400">Loading job material management...</div>;
  }

  const items = summary?.items || [];
  const timeline = summary?.timeline || [];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Package size={16} className="text-[#C8102E]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Job Material Management &amp; Reconciliation</h3>
              <p className="text-[11px] text-slate-500">
                {summary?.warehouses?.mainName} ↔ {summary?.warehouses?.prodName} • Issued = Consumed + Returned + Scrap + Variance
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer">
              <Upload size={13} /> Upload Job BOM (.xlsx)
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleBomUpload} className="hidden" />
            </label>
            {isAdmin && items.length > 0 && (
              <button
                type="button"
                onClick={handleReconcile}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                <CheckCircle2 size={13} /> Close Reconciliation
              </button>
            )}
          </div>
        </div>

        {msg && <div className="p-2 rounded bg-slate-50 border border-slate-200 text-xs text-slate-700">{msg}</div>}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] font-semibold text-slate-500 uppercase">
                <th className="py-2 pr-2">Material</th>
                <th className="py-2 px-2 text-right">BOM Req</th>
                <th className="py-2 px-2 text-right">WH1 Avail</th>
                <th className="py-2 px-2 text-right">WH2 Avail</th>
                <th className="py-2 px-2 text-right">Transferred</th>
                <th className="py-2 px-2 text-right">Issued</th>
                <th className="py-2 px-2 text-right">Consumed</th>
                <th className="py-2 px-2 text-right">Unused</th>
                <th className="py-2 px-2 text-right">Returned</th>
                <th className="py-2 px-2 text-right">Scrap</th>
                <th className="py-2 pl-2 text-right">Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-slate-400">
                    No BOM uploaded for this job yet. Upload a BOM Excel file with Material Code &amp; Required Qty.
                  </td>
                </tr>
              ) : (
                items.map((it) => (
                  <tr key={it.materialId} className="hover:bg-slate-50 tabular-nums">
                    <td className="py-2 pr-2">
                      <div className="font-semibold text-slate-900">{it.materialName}</div>
                      <div className="text-[10px] text-slate-400">{it.materialCode}</div>
                    </td>
                    <td className="py-2 px-2 text-right font-bold">{it.bomRequiredQty}</td>
                    <td className="py-2 px-2 text-right text-emerald-700">{it.wh1AvailableQty}</td>
                    <td className="py-2 px-2 text-right text-blue-700">{it.wh2AvailableQty}</td>
                    <td className="py-2 px-2 text-right">{it.transferQty}</td>
                    <td className="py-2 px-2 text-right font-semibold">{it.issuedQty}</td>
                    <td className="py-2 px-2 text-right">{it.consumedQty}</td>
                    <td className="py-2 px-2 text-right text-amber-700">{it.unusedQty}</td>
                    <td className="py-2 px-2 text-right text-emerald-700">{it.returnedQty}</td>
                    <td className="py-2 px-2 text-right text-[#C8102E]">{it.scrapQty}</td>
                    <td className={`py-2 pl-2 text-right font-bold ${it.varianceQty !== 0 ? 'text-[#C8102E]' : 'text-emerald-700'}`}>
                      {it.varianceQty}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {timeline.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
          <h4 className="text-xs font-bold text-slate-900 mb-2">Job Material Transaction Timeline</h4>
          <div className="space-y-1.5 text-xs">
            {timeline.map((t) => (
              <div key={t.id} className="flex items-center justify-between p-2 rounded bg-slate-50 border border-slate-100">
                <div>
                  <span className="font-bold text-slate-800">{t.type}</span> — {t.materialName}
                  <span className="ml-2 text-slate-400">({t.referenceNo || '—'}) • {t.performedBy}</span>
                </div>
                <span className="font-bold text-slate-900 tabular-nums">{t.quantity}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
