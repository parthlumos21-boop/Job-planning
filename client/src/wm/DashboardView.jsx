import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, RefreshCw, CheckCircle2, ArrowRight } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import { ExcelImportModal } from './WmModals';

export default function DashboardView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to load workspace.', 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const k = ws?.kpis || {};
  const canImport = role === 'Warehouse Admin' || role === 'Warehouse 2 User';
  const canConfirmH = role === 'Warehouse Admin' || role === 'Warehouse 2 User';
  const canConfirmR = role === 'Warehouse Admin' || role === 'Warehouse 1 User';
  const pendingH = (ws?.handovers || []).filter((h) => h.status === 'In Transit');
  const pendingR = (ws?.returns || []).filter((r) => r.status === 'Return Pending');

  const confirmH = async (id) => {
    setBusy(true);
    try {
      await wmApi.confirmHandover(id);
      toast('Handover receipt confirmed into Warehouse 2.');
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to confirm.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmR = async (id) => {
    setBusy(true);
    try {
      await wmApi.confirmReturn(id);
      toast('Return receipt confirmed into Warehouse 1.');
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to confirm.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cards = [
    ['Total Material Items', k.totalMaterialItems ?? 0],
    ['Total Available Quantity', (k.totalAvailableQty ?? 0).toLocaleString()],
    ['Total Reserved Quantity', (k.totalReservedQty ?? 0).toLocaleString()],
    ['Total Used Quantity', (k.totalUsedQty ?? 0).toLocaleString()],
    ['Total Unused Quantity', (k.totalUnusedQty ?? 0).toLocaleString()],
    ['Total Material in Warehouse 1', (k.totalInWh1 ?? 0).toLocaleString()],
    ['Total Material in Warehouse 2', (k.totalInWh2 ?? 0).toLocaleString()],
    ['Pending Material Returns', k.pendingReturnsCount ?? 0],
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Warehouse Dashboard</h1>
          <p className="text-xs text-slate-500">Access role: <span className="font-semibold text-blue-700">{role}</span></p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><RefreshCw size={13} /> Refresh</button>
          {canImport && (
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"><Upload size={14} /> Import Excel</button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([label, val]) => (
          <div key={label} className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-[11px] font-semibold text-slate-500">{label}</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Pending Incoming Handovers ({pendingH.length}{ws?.badges?.inTransitQty > 0 ? ` · ${ws.badges.inTransitQty} qty` : ''})
            </h2>
            <Link to="/wm/handovers" className="text-xs font-semibold text-blue-700 hover:underline">View All</Link>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-2">Sent By</th><th className="py-2 px-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pendingH.length === 0 ? <tr><td colSpan={4} className="py-6 text-center text-slate-400">No incoming handovers.</td></tr> : pendingH.slice(0, 6).map((h) => (
                <tr key={h.id}>
                  <td className="py-2 px-3 font-semibold">{h.materialName}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{h.quantity} {h.unit}</td>
                  <td className="py-2 px-2 text-slate-600">{h.sentByName}</td>
                  <td className="py-2 px-3 text-right">{canConfirmH && <button type="button" disabled={busy} onClick={() => confirmH(h.id)} className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer"><CheckCircle2 size={13} /> Confirm</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Pending Material Returns ({pendingR.length})</h2>
            <Link to="/wm/returns" className="text-xs font-semibold text-blue-700 hover:underline">View All</Link>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2">Job No</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pendingR.length === 0 ? <tr><td colSpan={4} className="py-6 text-center text-slate-400">No pending returns.</td></tr> : pendingR.slice(0, 6).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-semibold">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.jobNumber}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{r.returnQty} {r.unit}</td>
                  <td className="py-2 px-3 text-right">{canConfirmR && <button type="button" disabled={busy} onClick={() => confirmR(r.id)} className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer"><CheckCircle2 size={13} /> Confirm</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Recent Transactions</h2>
          <Link to="/wm/transactions" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">Full History <ArrowRight size={12} /></Link>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr><th className="py-2 px-3">Date</th><th className="py-2 px-2">Material</th><th className="py-2 px-2">Type</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-3">Employee</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(ws?.transactions || []).slice(0, 8).map((t) => (
              <tr key={t.id}>
                <td className="py-2 px-3 tabular-nums text-slate-500">{t.transactionDate}</td>
                <td className="py-2 px-2 font-semibold">{t.materialName}</td>
                <td className="py-2 px-2 text-slate-600">{t.transactionType}</td>
                <td className="py-2 px-2 text-right tabular-nums font-bold">{t.quantity} {t.unit}</td>
                <td className="py-2 px-3 text-slate-700">{t.sentByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ExcelImportModal
        open={importOpen}
        defaultDest={role === 'Warehouse Admin' ? 'Warehouse 1' : 'Warehouse 2'}
        allowW1={role === 'Warehouse Admin'}
        existingNames={(ws?.materials || []).map((m) => m.name)}
        onClose={() => setImportOpen(false)}
        onDone={(res) => { toast(`Imported into ${res.destination}: ${res.added} added, ${res.updated} updated.`); load(); }}
        onError={(m) => toast(m, 'error')}
      />
    </div>
  );
}
