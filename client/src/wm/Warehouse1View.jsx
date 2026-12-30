import { useCallback, useEffect, useState } from 'react';
import { Upload, Send, Trash2, Search, CheckCircle2, X, RefreshCw, Calculator } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import { DeleteConfirmModal, ExcelImportModal } from './WmModals';
import WmFormulaAuditModal from './WmFormulaAuditModal';
import WmMaterialBreakdownDrawer from './WmMaterialBreakdownDrawer';
import WmStatusBadge from './WmStatusBadge';

export default function Warehouse1View() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [delModal, setDelModal] = useState(null);
  const [handoverModal, setHandoverModal] = useState(null);
  const [qtys, setQtys] = useState({});
  const [recvName, setRecvName] = useState('');
  const [hDate, setHDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [directTransfer, setDirectTransfer] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [breakdownId, setBreakdownId] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
      window.dispatchEvent(new Event('wm:refresh-badges'));
    } catch (e) { toast(e?.response?.data?.detail || 'Load failed.', 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const canImport = role === 'Warehouse Admin';
  const canAct = role === 'Warehouse Admin' || role === 'Warehouse 1 User';
  const mats = (ws?.materials || []).filter((m) => {
    if (filter === 'AVAILABLE' && m.w1AvailableQty <= 0) return false;
    if (search.trim() && !`${m.name} ${m.description}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });
  const pendingReturns = (ws?.returns || []).filter((r) => r.status === 'Return Pending');

  const openHandover = (items) => {
    const q = {};
    items.forEach((m) => { q[m.id] = String(m.w1AvailableQty); });
    setQtys(q);
    setRecvName(ws?.employees?.[0]?.name || '');
    setRemarks('');
    setHandoverModal(items);
  };

  const submitHandover = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const items = handoverModal.map((m) => ({ materialId: m.id, quantity: Number(qtys[m.id] || 0) })).filter((i) => i.quantity > 0);
      const isDirect = role === 'Warehouse Admin' && directTransfer;
      await wmApi.createHandoverBulk({ items, receivedByName: recvName, handoverDate: hDate, remarks, confirmImmediately: isDirect });
      toast(isDirect ? `Transferred ${items.length} material(s) directly to Warehouse 2.` : `Dispatched ${items.length} material(s) (In Transit to Warehouse 2).`);
      setHandoverModal(null);
      setSelected([]);
      await load();
    } catch (err) {
      toast(err?.response?.data?.detail || 'Transfer failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await wmApi.deleteW1Materials(delModal.map((m) => m.id));
      toast(`Deleted ${delModal.length} material(s).`);
      setDelModal(null);
      setSelected([]);
      await load();
    } catch (err) {
      toast(err?.response?.data?.detail || 'Delete failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmReturns = async (ids) => {
    setBusy(true);
    try {
      await wmApi.confirmReturnsBulk(ids);
      toast(`Confirmed ${ids.length} return(s) into Warehouse 1.`);
      await load();
    } catch (err) {
      toast(err?.response?.data?.detail || 'Confirm failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Warehouse 1 — Main Warehouse</h1>
          <p className="text-xs text-slate-500">Total &amp; Available stock tracked cleanly across transfers</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAct && selected.length > 0 && (
            <>
              <button type="button" onClick={() => openHandover((ws?.materials || []).filter((m) => selected.includes(m.id) && m.w1AvailableQty > 0))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"><Send size={13} /> Bulk Transfer ({selected.length})</button>
              <button type="button" onClick={() => setDelModal((ws?.materials || []).filter((m) => selected.includes(m.id)))} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"><Trash2 size={13} /> Bulk Delete ({selected.length})</button>
            </>
          )}
          <button type="button" onClick={() => setAuditOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-xs font-bold cursor-pointer"><Calculator size={13} /> Formula &amp; Audit</button>
          {canImport && <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><Upload size={13} /> Import Excel</button>}
          <button type="button" onClick={load} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><RefreshCw size={13} /> Refresh</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {[['ALL', 'All Items'], ['AVAILABLE', 'Available']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${filter === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}`}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search materials..." className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs w-56" />
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-[55vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-3 w-8"><input type="checkbox" disabled={!canAct} checked={mats.length > 0 && mats.every((m) => selected.includes(m.id))} onChange={(e) => setSelected(e.target.checked ? mats.map((m) => m.id) : [])} /></th>
                <th className="py-2.5 px-2">Material Name</th>
                <th className="py-2.5 px-2">Description</th>
                <th className="py-2.5 px-2">Unit</th>
                <th className="py-2.5 px-2 text-right">Physical Total</th>
                <th className="py-2.5 px-2 text-right">In Transit</th>
                <th className="py-2.5 px-2 text-right">Available</th>
                <th className="py-2.5 px-2 text-right">Gross Trf</th>
                <th className="py-2.5 px-2 text-right">Returned</th>
                <th className="py-2.5 px-2 text-right">Net Trf</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mats.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3"><input type="checkbox" disabled={!canAct} checked={selected.includes(m.id)} onChange={(e) => setSelected((p) => e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id))} /></td>
                  <td className="py-2 px-2">
                    <button type="button" onClick={() => setBreakdownId(m.id)} className="text-left font-semibold text-blue-700 hover:underline cursor-pointer">{m.name}</button>
                    <div className="mt-0.5"><WmStatusBadge status={m.status} /></div>
                  </td>
                  <td className="py-2 px-2 text-slate-500">{m.description || '—'}</td>
                  <td className="py-2 px-2 text-slate-600">{m.unit}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{m.w1CurrentQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-amber-700 font-semibold">{m.w1PendingTransferQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold text-emerald-700">{m.w1AvailableQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-700">{m.w1GrossTransferredQty ?? m.w1TransferredTotalQty}</td>
                  <td className="py-2 px-2 text-right tabular-nums text-violet-700">{m.w1ReturnedReceivedQty ?? 0}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-semibold text-blue-700">{m.w1NetTransferredQty ?? m.w1TransferredTotalQty}</td>
                  <td className="py-2 px-3 text-right space-x-2 whitespace-nowrap">
                    {canAct && (
                      <>
                        <button type="button" disabled={m.w1AvailableQty <= 0} onClick={() => openHandover([m])} className="font-bold text-blue-700 hover:underline disabled:opacity-40 cursor-pointer">Dispatch</button>
                        <button type="button" onClick={() => setDelModal([m])} className="font-bold text-red-600 hover:underline cursor-pointer">Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending Returns Confirmation */}
      {pendingReturns.length > 0 && (
        <div className="bg-white rounded-lg border border-amber-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900">Pending Material Returns ({pendingReturns.length})</span>
            {canAct && <button type="button" disabled={busy} onClick={() => confirmReturns(pendingReturns.map((r) => r.id))} className="px-3 py-1 rounded bg-emerald-700 text-white text-xs font-bold cursor-pointer">Confirm All Returns</button>}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2">Job No</th><th className="py-2 px-2 text-right">Return Qty</th><th className="py-2 px-2">Returned By</th><th className="py-2 px-3 text-right">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pendingReturns.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-semibold">{r.materialName}</td>
                  <td className="py-2 px-2 text-slate-600">{r.jobNumber}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{r.returnQty} {r.unit}</td>
                  <td className="py-2 px-2 text-slate-600">{r.returnedByName}</td>
                  <td className="py-2 px-3 text-right">{canAct && <button type="button" disabled={busy} onClick={() => confirmReturns([r.id])} className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer"><CheckCircle2 size={13} /> Confirm Return</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {handoverModal && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={submitHandover} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-bold">{handoverModal.length > 1 ? `Bulk Handover (${handoverModal.length})` : 'Handover Material'} — W1 → W2</h3>
              <button type="button" onClick={() => setHandoverModal(null)} className="text-slate-400 cursor-pointer"><X size={16} /></button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {handoverModal.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-3 py-2">
                    <div><div className="font-bold">{m.name}</div><div className="text-[10px] text-slate-500">Available: {m.w1AvailableQty} {m.unit}</div></div>
                    <input type="number" min="0.01" max={m.w1AvailableQty} step="any" required value={qtys[m.id] || ''} onChange={(e) => setQtys({ ...qtys, [m.id]: e.target.value })} className="w-24 px-2 py-1 text-right rounded border border-slate-300 bg-white tabular-nums font-bold" />
                  </div>
                ))}
              </div>
              <select value={recvName} onChange={(e) => setRecvName(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white">{(ws?.employees || []).map((e) => <option key={e.id} value={e.name}>{e.name} ({e.role})</option>)}</select>
              <input type="date" value={hDate} onChange={(e) => setHDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Remarks..." className="w-full px-2.5 py-1.5 rounded border border-slate-300" />
              {role === 'Warehouse Admin' && (
                <label className="flex items-center gap-2 rounded bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] text-blue-900 font-medium cursor-pointer">
                  <input type="checkbox" checked={directTransfer} onChange={(e) => setDirectTransfer(e.target.checked)} />
                  <span>Direct Dispatch (skip In Transit — deduct W1 and credit W2 immediately)</span>
                </label>
              )}
              {!directTransfer && (
                <div className="rounded bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 font-medium">
                  Two-Step Dispatch: Stock is locked as In Transit until Warehouse 2 confirms partial or full receipt.
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs">
              <button type="button" onClick={() => setHandoverModal(null)} className="px-3 py-1.5 rounded border border-slate-300 bg-white cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-50">{busy ? 'Processing...' : (role === 'Warehouse Admin' && directTransfer ? 'Direct Transfer to W2' : 'Dispatch to Warehouse 2')}</button>
            </div>
          </form>
        </div>
      )}

      <DeleteConfirmModal
        open={Boolean(delModal)}
        title="Delete Warehouse 1 Material(s)"
        message="Materials with historical transfers, returns, or consumptions cannot be permanently deleted to protect audit history. Admin can deactivate them instead."
        itemNames={(delModal || []).map((m) => m.name)}
        busy={busy}
        onCancel={() => setDelModal(null)}
        onConfirm={confirmDelete}
      />

      <WmFormulaAuditModal open={auditOpen} warehouse="W1" onClose={() => setAuditOpen(false)} />
      <WmMaterialBreakdownDrawer materialId={breakdownId} onClose={() => setBreakdownId(null)} />

      <ExcelImportModal
        open={importOpen}
        defaultDest="Warehouse 1"
        allowW1={true}
        existingNames={(ws?.materials || []).map((m) => m.name)}
        onClose={() => setImportOpen(false)}
        onDone={(res) => { toast(`Imported into ${res.destination}: ${res.added} added, ${res.updated} updated.`); load(); }}
        onError={(m) => toast(m, 'error')}
      />
    </div>
  );
}
