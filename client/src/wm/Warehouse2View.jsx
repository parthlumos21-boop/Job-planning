import { useCallback, useEffect, useState } from 'react';
import { Upload, CheckCircle2, Trash2, RefreshCw, X, Calculator } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import { DeleteConfirmModal, ExcelImportModal } from './WmModals';
import WmFormulaAuditModal from './WmFormulaAuditModal';
import WmMaterialBreakdownDrawer from './WmMaterialBreakdownDrawer';
import WmStatusBadge from './WmStatusBadge';

export default function Warehouse2View() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [selStock, setSelStock] = useState([]);
  const [selRes, setSelRes] = useState([]);
  const [jobFilter, setJobFilter] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [breakdownId, setBreakdownId] = useState(null);
  const [delState, setDelState] = useState(null); // { kind: 'stock'|'res', items: [] }
  const [modal, setModal] = useState(null); // { kind: 'reserve'|'usage'|'return', items: [] }
  const [form, setForm] = useState({ jobId: '', person: '', remarks: '', qtys: {} });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
      window.dispatchEvent(new Event('wm:refresh-badges'));
    } catch (e) { toast(e?.response?.data?.detail || 'Load failed.', 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const canAct = role === 'Warehouse Admin' || role === 'Warehouse 2 User';
  const receivedTransfers = (ws?.handovers || []).filter((h) => h.status === 'Received');
  const stock = (ws?.materials || []).filter((m) => m.w2ReceivedQty > 0 || m.w2ReservedQty > 0 || m.w2UsedQty > 0);
  const reservations = (ws?.reservations || []).filter((r) => !jobFilter || r.jobNumber === jobFilter);

  const openModal = (kind, items) => {
    const q = {};
    items.forEach((it) => { q[it.id] = kind === 'reserve' ? String(it.w2AvailableQty || '') : String(it.returnableQty || it.unusedQty || ''); });
    setForm({ jobId: String(ws?.jobs?.[0]?.id || ''), person: ws?.employees?.[0]?.name || '', remarks: '', qtys: q });
    setModal({ kind, items });
  };

  const submitModal = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (modal.kind === 'reserve') {
        const items = modal.items.map((m) => ({ materialId: m.id, requiredQty: Number(form.qtys[m.id] || 0), reservedQty: Number(form.qtys[m.id] || 0) }));
        await wmApi.createReservationBulk({ jobId: Number(form.jobId), responsibleName: form.person, remarks: form.remarks, items });
        toast(`Reserved ${items.length} material(s).`);
        setSelStock([]);
      } else if (modal.kind === 'usage') {
        const r = modal.items[0];
        await wmApi.recordUsage(r.id, { usedQty: Number(form.qtys[r.id] || 0), remarks: form.remarks });
        toast('Actual usage recorded.');
      } else if (modal.kind === 'return') {
        const items = modal.items.map((r) => ({ reservationId: r.id, returnQty: Number(form.qtys[r.id] || 0) }));
        await wmApi.createReturnBulk({ items, receivedByName: form.person, remarks: form.remarks });
        toast(`Requested ${items.length} return(s) to Warehouse 1.`);
        setSelRes([]);
      }
      setModal(null);
      await load();
    } catch (err) { toast(err?.response?.data?.detail || 'Action failed.', 'error'); }
    finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      if (delState.kind === 'stock') {
        await wmApi.deleteW2Materials(delState.items.map((x) => x.id));
        setSelStock([]);
        toast(`Cleared ${delState.items.length} Warehouse 2 stock item(s).`);
      } else {
        await wmApi.deleteReservations(delState.items.map((x) => x.id));
        setSelRes([]);
        toast(`Deleted ${delState.items.length} reservation(s).`);
      }
      setDelState(null);
      await load();
    } catch (err) { toast(err?.response?.data?.detail || 'Delete failed.', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Warehouse 2 — Production Stock</h1>
          <p className="text-xs text-slate-500">Available = Received − Reserved • Unused = Reserved − Used • Job Returnable = Job Unused − Pending Return</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setAuditOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-bold cursor-pointer"><Calculator size={13} /> Formula &amp; Audit</button>
          {canAct && <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><Upload size={13} /> Import Excel</button>}
          <button type="button" onClick={load} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><RefreshCw size={13} /> Refresh</button>
        </div>
      </div>

      {receivedTransfers.length > 0 && (
        <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-900">Recent Transfers Received from Warehouse 1 ({receivedTransfers.length})</span>
          </div>
          <div className="overflow-x-auto max-h-44 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr><th className="py-2 px-3">Date</th><th className="py-2 px-2">Material</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-2">Sent By</th><th className="py-2 px-3">Received By</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivedTransfers.slice(0, 15).map((h) => (
                  <tr key={h.id}>
                    <td className="py-1.5 px-3 tabular-nums text-slate-500">{h.receivedDate || h.handoverDate}</td>
                    <td className="py-1.5 px-2 font-semibold">{h.materialName}</td>
                    <td className="py-1.5 px-2 text-right tabular-nums font-bold">{h.quantity} {h.unit}</td>
                    <td className="py-1.5 px-2 text-slate-600">{h.sentByName}</td>
                    <td className="py-1.5 px-3 text-slate-600">{h.receivedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Received Material Stock */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Received Material Stock</h2>
          {canAct && selStock.length > 0 && (
            <div className="flex gap-2">
              <button type="button" onClick={() => openModal('reserve', stock.filter((s) => selStock.includes(s.id) && s.w2AvailableQty > 0))} className="px-3 py-1 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Bulk Reserve ({selStock.length})</button>
              <button type="button" onClick={() => setDelState({ kind: 'stock', items: stock.filter((s) => selStock.includes(s.id)) })} className="px-3 py-1 rounded bg-red-600 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"><Trash2 size={12} /> Bulk Delete ({selStock.length})</button>
            </div>
          )}
        </div>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr><th className="py-2 px-3 w-8"><input type="checkbox" disabled={!canAct} checked={stock.length > 0 && stock.every((s) => selStock.includes(s.id))} onChange={(e) => setSelStock(e.target.checked ? stock.map((s) => s.id) : [])} /></th><th className="py-2 px-2">Material</th><th className="py-2 px-2 text-right">Received</th><th className="py-2 px-2 text-right">Reserved</th><th className="py-2 px-2 text-right">Used</th><th className="py-2 px-2 text-right">Unused</th><th className="py-2 px-2 text-right">Available</th><th className="py-2 px-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stock.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3"><input type="checkbox" disabled={!canAct} checked={selStock.includes(s.id)} onChange={(e) => setSelStock((p) => e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id))} /></td>
                  <td className="py-2 px-2">
                    <button type="button" onClick={() => setBreakdownId(s.id)} className="font-semibold text-blue-700 hover:underline cursor-pointer">{s.name}</button>{' '}
                    <span className="text-slate-400 font-normal">({s.unit})</span>
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{s.w2ReceivedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-blue-700">{s.w2ReservedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-amber-700">{s.w2UsedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-violet-700">{s.w2UnusedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold text-emerald-700">{s.w2AvailableQty}</td>
                  <td className="py-2 px-3 text-right">{canAct && <button type="button" onClick={() => setDelState({ kind: 'stock', items: [s] })} className="font-bold text-red-600 hover:underline cursor-pointer">Delete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Job Reservations */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Job Reservations &amp; Actual Usage</h2>
          <div className="flex flex-wrap items-center gap-2">
            {canAct && selRes.length > 0 && (
              <>
                <button type="button" onClick={() => openModal('return', reservations.filter((r) => selRes.includes(r.id) && r.returnableQty > 0))} className="px-3 py-1 rounded bg-blue-700 text-white text-xs font-bold cursor-pointer">Bulk Return Unused ({selRes.length})</button>
                <button type="button" onClick={() => setDelState({ kind: 'res', items: reservations.filter((r) => selRes.includes(r.id)) })} className="px-3 py-1 rounded bg-red-600 text-white text-xs font-bold cursor-pointer">Bulk Delete ({selRes.length})</button>
              </>
            )}
            <select value={jobFilter} onChange={(e) => setJobFilter(e.target.value)} className="px-2.5 py-1 rounded border border-slate-300 text-xs bg-white"><option value="">All Jobs</option>{(ws?.jobs || []).map((j) => <option key={j.id} value={j.jobNumber}>{j.jobNumber}</option>)}</select>
          </div>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr><th className="py-2 px-3 w-8" /><th className="py-2 px-2">Job / Panel</th><th className="py-2 px-2">Material</th><th className="py-2 px-2 text-right">Reserved</th><th className="py-2 px-2 text-right">Used</th><th className="py-2 px-2 text-right">Returned</th><th className="py-2 px-2 text-right">Pending Ret</th><th className="py-2 px-2 text-right">Unused</th><th className="py-2 px-2 text-right">Returnable</th><th className="py-2 px-2">Status</th><th className="py-2 px-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reservations.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3"><input type="checkbox" disabled={!canAct} checked={selRes.includes(r.id)} onChange={(e) => setSelRes((p) => e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id))} /></td>
                  <td className="py-2 px-2"><div className="font-semibold">{r.jobNumber}</div><div className="text-[10px] text-slate-400">{r.panelName}</div></td>
                  <td className="py-2 px-2 font-semibold">{r.materialName}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-blue-700">{r.reservedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-amber-700">{r.usedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-600">{r.returnedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-rose-700">{r.pendingReturnQty ?? 0}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold text-violet-700">{r.unusedQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold text-emerald-700">{r.returnableQty ?? 0}</td>
                  <td className="py-2 px-2"><WmStatusBadge status={r.status} /></td>
                  <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                    {canAct && (
                      <>
                        {r.returnableQty > 0 && <button type="button" onClick={() => openModal('usage', [r])} className="font-bold text-amber-700 hover:underline cursor-pointer">Usage</button>}
                        {r.returnableQty > 0 && <button type="button" onClick={() => openModal('return', [r])} className="font-bold text-blue-700 hover:underline cursor-pointer">Return</button>}
                        <button type="button" onClick={() => setDelState({ kind: 'res', items: [r] })} className="font-bold text-red-600 hover:underline cursor-pointer">Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitModal} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold">{modal.kind === 'reserve' ? 'Reserve Material' : modal.kind === 'usage' ? 'Record Actual Used Qty' : 'Return Unused Material'}</h3>
              <button type="button" onClick={() => setModal(null)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              {modal.kind === 'reserve' && (
                <select value={form.jobId} onChange={(e) => setForm({ ...form, jobId: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white">
                  {(ws?.jobs || []).map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.panelName}</option>)}
                </select>
              )}
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {modal.items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                    <div><div className="font-bold">{it.name || it.materialName}</div><div className="text-[10px] text-slate-500">Max: {modal.kind === 'reserve' ? it.w2AvailableQty : it.returnableQty} {it.unit}</div></div>
                    <input type="number" min="0.01" max={modal.kind === 'reserve' ? it.w2AvailableQty : it.returnableQty} step="any" required value={form.qtys[it.id] || ''} onChange={(e) => setForm({ ...form, qtys: { ...form.qtys, [it.id]: e.target.value } })} className="w-24 px-2 py-1 text-right rounded border border-slate-300 bg-white tabular-nums font-bold" />
                  </div>
                ))}
              </div>
              {modal.kind !== 'usage' && <select value={form.person} onChange={(e) => setForm({ ...form, person: e.target.value })} className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white">{(ws?.employees || []).map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}</select>}
              <textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Remarks..." className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
            </div>
            <div className="flex justify-end gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs">
              <button type="button" onClick={() => setModal(null)} className="px-3 py-1.5 rounded border border-slate-300 bg-white cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-50">{busy ? 'Saving...' : 'Confirm'}</button>
            </div>
          </form>
        </div>
      )}

      <DeleteConfirmModal
        open={Boolean(delState)}
        title={delState?.kind === 'stock' ? 'Clear Warehouse 2 Stock' : 'Delete Job Reservation(s)'}
        message={delState?.kind === 'stock' ? 'Clears Warehouse 2 stock and linked reservations while keeping Warehouse 1 untouched.' : 'Removes selected reservation(s) and restores available stock in Warehouse 2.'}
        itemNames={(delState?.items || []).map((x) => x.name || `${x.jobNumber} — ${x.materialName}`)}
        busy={busy}
        onCancel={() => setDelState(null)}
        onConfirm={confirmDelete}
      />

      <ExcelImportModal
        open={importOpen}
        defaultDest="Warehouse 2"
        allowW1={role === 'Warehouse Admin'}
        existingNames={(ws?.materials || []).map((m) => m.name)}
        onClose={() => setImportOpen(false)}
        onDone={(res) => { toast(`Imported into ${res.destination}: ${res.added} added, ${res.updated} updated.`); load(); }}
        onError={(m) => toast(m, 'error')}
      />
      <WmFormulaAuditModal open={auditOpen} warehouse="W2" onClose={() => setAuditOpen(false)} />
      <WmMaterialBreakdownDrawer materialId={breakdownId} onClose={() => setBreakdownId(null)} />
    </div>
  );
}
