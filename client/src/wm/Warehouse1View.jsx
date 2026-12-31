import { useCallback, useEffect, useState } from 'react';
import { Upload, Send, Trash2, Search, CheckCircle2, RefreshCw } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import { ExcelImportModal } from './WmModals';
import {
  BulkDeleteModal,
  BulkReserveW1Modal,
  BulkTransferModal,
  BulkUsedModal,
} from './WmConsolidatedModals';
import WmStatusBadge from './WmStatusBadge';

const fmtQty = (v) => {
  const n = Math.round(Number(v || 0) * 1000) / 1000;
  return Number.isFinite(n) ? String(n) : '0';
};

export default function Warehouse1View() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [filter, setFilter] = useState('ALL'); // ALL | AVAILABLE | IN_TRANSIT
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);
  const [retFilter, setRetFilter] = useState('ALL'); // ALL | Return Pending | Returned
  const [retSearch, setRetSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [reserveModalItems, setReserveModalItems] = useState(null);
  const [usedModalItems, setUsedModalItems] = useState(null);
  const [transferModalItems, setTransferModalItems] = useState(null);
  const [deleteModalItems, setDeleteModalItems] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
      window.dispatchEvent(new Event('wm:refresh-badges'));
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to load Warehouse 1.', 'error');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const isAdmin = role === 'Warehouse Admin';
  const canAct = role === 'Warehouse Admin' || role === 'Warehouse 1 User';
  const canImport = isAdmin;

  const allMats = ws?.materials || [];
  const mats = allMats.filter((m) => {
    if (filter === 'AVAILABLE' && Number(m.w1AvailableQty || 0) <= 0) return false;
    if (filter === 'IN_TRANSIT' && Number(m.w1PendingTransferQty || 0) <= 0) return false;
    if (search.trim() && !`${m.name} ${m.description}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const selectedMats = allMats.filter((m) => selected.includes(m.id));
  const selectedAvailMats = selectedMats.filter((m) => Number(m.w1AvailableQty || 0) > 0);

  const allReturns = ws?.returns || [];
  const filteredReturns = allReturns.filter((r) => {
    if (retFilter !== 'ALL' && r.status !== retFilter) return false;
    if (
      retSearch.trim() &&
      !`${r.materialName} ${r.jobNumber} ${r.returnedByName} ${r.receivedByName} ${r.remarks}`
        .toLowerCase()
        .includes(retSearch.trim().toLowerCase())
    ) return false;
    return true;
  });
  const pendingReturns = allReturns.filter((r) => r.status === 'Return Pending' || r.status === 'Verified');

  const handleBulkReserve = async (payload) => {
    setBusy(true);
    try {
      await wmApi.reserveW1Bulk(payload);
      toast(`Reserved ${payload.items.length} material(s) in Warehouse 1.`);
      setReserveModalItems(null);
      setSelected([]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleBulkUsed = async (payload) => {
    setBusy(true);
    try {
      await wmApi.recordW1UsageBulk(payload);
      toast(`Recorded usage for ${payload.items.length} material(s).`);
      setUsedModalItems(null);
      setSelected([]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleTransferW1 = async ({ resItems, useItems, jobName, projectName, date, remarks }) => {
    setBusy(true);
    try {
      if (resItems.length > 0) {
        await wmApi.reserveW1Bulk({ items: resItems, jobName, projectName, reservationDate: date, remarks });
      }
      if (useItems.length > 0) {
        await wmApi.recordW1UsageBulk({ items: useItems, jobName, projectName, usageDate: date, remarks });
      }
      toast('Saved Warehouse 1 reservation / usage changes.');
      setTransferModalItems(null);
      setSelected([]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleTransferW2 = async ({ items, receivedByName, handoverDate, remarks }) => {
    setBusy(true);
    try {
      await wmApi.createHandoverBulk({
        items,
        receivedByName,
        handoverDate,
        remarks,
        confirmImmediately: false,
      });
      toast(`Sent ${items.length} material(s) In Transit to Warehouse 2.`);
      setTransferModalItems(null);
      setSelected([]);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async (ids) => {
    setBusy(true);
    try {
      await wmApi.deleteW1Materials(ids);
      toast(`Deleted ${ids.length} material(s). Audit transaction history preserved.`);
      setDeleteModalItems(null);
      setSelected([]);
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Delete failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmReturns = async (ids) => {
    if (!ids.length) return;
    setBusy(true);
    try {
      await wmApi.confirmReturnsBulk(ids);
      toast(`Confirmed ${ids.length} return(s) into Warehouse 1.`);
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Confirm return failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Toolbar */}
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Warehouse 1 — Main Warehouse</h1>
          <p className="text-xs text-slate-500">Manage main stock, direct Job/Project reservations, usage, transfers &amp; W2 → W1 returns</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAct && selectedAvailMats.length > 0 && (
            <button type="button" onClick={() => setTransferModalItems(selectedAvailMats)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer">
              <Send size={13} /> Bulk Transfer ({selectedAvailMats.length})
            </button>
          )}
          {isAdmin && selectedMats.length > 0 && (
            <button type="button" onClick={() => setDeleteModalItems(selectedMats)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer">
              <Trash2 size={13} /> Bulk Delete ({selectedMats.length})
            </button>
          )}
          {canImport && (
            <button type="button" onClick={() => setImportOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer">
              <Upload size={13} /> Import Excel
            </button>
          )}
          <button type="button" onClick={load} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {[
            ['ALL', 'All Items'],
            ['AVAILABLE', 'Available'],
            ['IN_TRANSIT', 'In Transit'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                filter === k ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search materials..." className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs w-56" />
        </div>
      </div>

      {/* Stock Table (NO Available Qty col, NO Min: edit pencil) */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-[55vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-3 w-8">
                  <input
                    type="checkbox"
                    disabled={!canAct}
                    checked={mats.length > 0 && mats.every((m) => selected.includes(m.id))}
                    onChange={(e) => setSelected(e.target.checked ? mats.map((m) => m.id) : [])}
                  />
                </th>
                <th className="py-2.5 px-2">Material Name</th>
                <th className="py-2.5 px-2">Description</th>
                <th className="py-2.5 px-2 text-right">W-1 Total Qty</th>
                <th className="py-2.5 px-2 text-right">W-1 Reserved Qty</th>
                <th className="py-2.5 px-2 text-right">W-1 Used Qty</th>
                <th className="py-2.5 px-2 text-right">W-1 Unused Qty</th>
                <th className="py-2.5 px-2 text-right">W-2 Return</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mats.length === 0 ? (
                <tr><td colSpan={9} className="py-8 text-center text-slate-400">No materials found in Warehouse 1.</td></tr>
              ) : mats.map((m) => {
                const isLow = m.lowStockStatus === 'LOW';
                const rowBg = isLow ? 'bg-amber-50/50 hover:bg-amber-50' : 'hover:bg-slate-50';
                const selectable = isAdmin || Number(m.w1AvailableQty || 0) > 0;
                const resAll = Number(m.w1ReservedQty || 0) + Number(m.w2ReservedQty || 0);
                const usedAll = Number(m.w1UsedQty || 0) + Number(m.w2UsedQty || 0);
                const unusedAll = Math.max(0, Math.round((resAll - usedAll) * 1000) / 1000);
                const w1TotalDyn = Math.max(
                  0,
                  Math.round(
                    (Number(m.w1CurrentQty || 0) -
                      Number(m.w1ReservedQty || 0) -
                      Number(m.w1UsedQty || 0) -
                      Number(m.w1DispatchedQty || 0) -
                      Number(m.w1GrossTransferredQty ?? m.w1TransferredTotalQty ?? 0) -
                      Number(m.w1PendingTransferQty || 0)) *
                      1000
                  ) / 1000
                );
                return (
                  <tr key={m.id} className={rowBg}>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        disabled={!canAct || !selectable}
                        checked={selected.includes(m.id)}
                        onChange={(e) => setSelected((p) => (e.target.checked ? [...p, m.id] : p.filter((x) => x !== m.id)))}
                      />
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">{m.name}</span>
                        <span className="text-[10px] text-slate-400 font-medium">{m.unit}</span>
                        {isLow && <WmStatusBadge status="Low Stock" />}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-500">{m.description || '—'}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-900">{fmtQty(w1TotalDyn)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-blue-700">{fmtQty(resAll)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-emerald-700">{fmtQty(usedAll)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-violet-700">{fmtQty(unusedAll)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-amber-700">{fmtQty(m.w1ReturnedReceivedQty ?? 0)}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      {canAct && (
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" disabled={Number(m.w1AvailableQty || 0) <= 0} onClick={() => setReserveModalItems([m])} className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer">Reserve</button>
                          <button type="button" disabled={Number(m.w1AvailableQty || 0) <= 0} onClick={() => setUsedModalItems([m])} className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer">Used</button>
                          <button type="button" disabled={Number(m.w1AvailableQty || 0) <= 0} onClick={() => setTransferModalItems([m])} className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer">Transfer</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Always-Visible Returns from Warehouse 2 to Warehouse 1 (W2 → W1) */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Returns from Warehouse 2 to Warehouse 1</h2>
            <p className="text-[11px] text-slate-500">Warehouse 1 stock increases only after receipt is confirmed</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={retSearch} onChange={(e) => setRetSearch(e.target.value)} placeholder="Search returns..." className="pl-7 pr-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs w-40" />
            </div>
            {['ALL', 'Return Pending', 'Returned'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setRetFilter(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                  retFilter === s ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {s === 'ALL' ? 'All Returns' : s}
              </button>
            ))}
            {canAct && pendingReturns.length > 0 && (
              <button type="button" disabled={busy} onClick={() => confirmReturns(pendingReturns.map((r) => r.id))} className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
                Confirm All ({pendingReturns.length})
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2 px-3">Return Date</th>
                <th className="py-2 px-2">Material</th>
                <th className="py-2 px-2">Route</th>
                <th className="py-2 px-2">Job</th>
                <th className="py-2 px-2 text-right">Return Qty</th>
                <th className="py-2 px-2">Returned By</th>
                <th className="py-2 px-2">Received By</th>
                <th className="py-2 px-2">Confirmed Date</th>
                <th className="py-2 px-2">Remarks</th>
                <th className="py-2 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReturns.length === 0 ? (
                <tr><td colSpan={10} className="py-8 text-center text-slate-400">No material returns recorded yet.</td></tr>
              ) : filteredReturns.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">{r.returnDate}</td>
                  <td className="py-2 px-2 font-semibold text-slate-900">{r.materialName}</td>
                  <td className="py-2 px-2 whitespace-nowrap"><span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">{r.route || 'W2 → W1'}</span></td>
                  <td className="py-2 px-2 text-slate-600">{r.jobNumber}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">{fmtQty(r.returnQty)} {r.unit}</td>
                  <td className="py-2 px-2 text-slate-700">{r.returnedByName}</td>
                  <td className="py-2 px-2 text-slate-700">{r.receivedByName}</td>
                  <td className="py-2 px-2 font-mono tabular-nums text-slate-500">{r.confirmedDate || '—'}</td>
                  <td className="py-2 px-2 text-slate-500">{r.remarks || '—'}</td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    {r.status !== 'Returned' && canAct ? (
                      <button type="button" disabled={busy} onClick={() => confirmReturns([r.id])} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50">
                        <CheckCircle2 size={13} /> Confirm Receipt
                      </button>
                    ) : (
                      <WmStatusBadge status={r.status} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <BulkReserveW1Modal open={Boolean(reserveModalItems)} items={reserveModalItems || []} jobs={ws?.jobs || []} busy={busy} onClose={() => setReserveModalItems(null)} onSubmit={handleBulkReserve} />
      <BulkUsedModal open={Boolean(usedModalItems)} items={usedModalItems || []} jobs={ws?.jobs || []} busy={busy} onClose={() => setUsedModalItems(null)} onSubmit={handleBulkUsed} />
      <BulkTransferModal
        open={Boolean(transferModalItems)}
        initialItems={transferModalItems || []}
        jobs={ws?.jobs || []}
        employees={ws?.employees || []}
        currentUserName={ws?.me?.name || ''}
        busy={busy}
        onClose={() => setTransferModalItems(null)}
        onSubmitW1={handleTransferW1}
        onSubmitW2={handleTransferW2}
      />
      <BulkDeleteModal open={Boolean(deleteModalItems)} initialItems={deleteModalItems || []} busy={busy} onCancel={() => setDeleteModalItems(null)} onConfirm={handleConfirmDelete} />
      <ExcelImportModal
        open={importOpen}
        defaultDest="Warehouse 1"
        allowW1={isAdmin}
        existingNames={allMats.map((m) => m.name)}
        onClose={() => setImportOpen(false)}
        onDone={(res) => { toast(`Imported into ${res.destination}: ${res.added} added, ${res.updated} updated.`); load(); }}
        onError={(m) => toast(m, 'error')}
      />
    </div>
  );
}
