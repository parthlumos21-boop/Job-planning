import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Search, PackageCheck } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import WmPartialReceiveModal from './WmPartialReceiveModal';
import WmStatusBadge from './WmStatusBadge';

export default function HandoversView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [receiveTarget, setReceiveTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
      window.dispatchEvent(new Event('wm:refresh-badges'));
    } catch (e) {
      toast(e?.response?.data?.detail || 'Load failed.', 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const canConfirm = role === 'Warehouse Admin' || role === 'Warehouse 2 User';
  const allHandovers = useMemo(() => ws?.handovers || [], [ws?.handovers]);

  const counts = useMemo(() => {
    let inTransit = 0;
    let partial = 0;
    let inTransitQty = 0;
    let received = 0;
    for (const h of allHandovers) {
      if (h.status === 'In Transit') {
        inTransit += 1;
        inTransitQty += Number(h.remainingQty ?? h.quantity ?? 0);
      } else if (h.status === 'Partially Received') {
        partial += 1;
        inTransitQty += Number(h.remainingQty ?? 0);
      } else {
        received += 1;
      }
    }
    return { all: allHandovers.length, inTransit, partial, inTransitQty, received };
  }, [allHandovers]);

  const rows = useMemo(
    () =>
      allHandovers.filter((h) => {
        if (status !== 'ALL' && h.status !== status) return false;
        if (
          search.trim() &&
          !`${h.materialName} ${h.transferRef || ''} ${h.sentByName} ${h.receivedByName} ${h.remarks}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [allHandovers, status, search]
  );

  const selectableIds = useMemo(
    () => rows.filter((h) => h.status === 'In Transit' || h.status === 'Partially Received').map((h) => h.id),
    [rows]
  );

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllVisible = () => {
    if (selectableIds.length === 0) return;
    const allChecked = selectableIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allChecked ? [] : selectableIds);
  };

  const handleConfirm = async (id) => {
    setBusy(true);
    try {
      await wmApi.confirmHandover(id);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      toast('Handover receipt confirmed.');
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Confirm failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkConfirm = async () => {
    const validIds = selectedIds.filter((id) => selectableIds.includes(id));
    if (validIds.length === 0) return;
    setBusy(true);
    try {
      const res = await wmApi.confirmHandoversBulk(validIds);
      setSelectedIds([]);
      toast(`Confirmed ${res?.confirmedCount ?? validIds.length} handover(s).`);
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Bulk confirm failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePartialReceive = async (payload) => {
    setBusy(true);
    try {
      await wmApi.receiveHandover(receiveTarget.id, payload);
      toast('Transfer receipt recorded.');
      setReceiveTarget(null);
      await load();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Receive failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const filterTabs = [
    ['ALL', `All (${counts.all})`],
    ['In Transit', `In Transit (${counts.inTransit}${counts.inTransitQty > 0 ? ` · ${counts.inTransitQty} rem` : ''})`],
    ['Partially Received', `Partially Received (${counts.partial})`],
    ['Received', `Received (${counts.received})`],
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Material Handovers (W1 → W2)</h1>
          <p className="text-[11px] text-slate-500">All In Transit and Received handover history is preserved below</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filterTabs.map(([s, label]) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                status === s ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search material, ref, user..."
              className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-48"
            />
          </div>
          {canConfirm && selectedIds.some((id) => selectableIds.includes(id)) && (
            <button
              type="button"
              disabled={busy}
              onClick={handleBulkConfirm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <CheckCircle2 size={13} /> Confirm Selected ({selectedIds.filter((id) => selectableIds.includes(id)).length})
            </button>
          )}
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                {canConfirm && (
                  <th className="py-2.5 px-3 w-8">
                    <input
                      type="checkbox"
                      disabled={selectableIds.length === 0}
                      checked={selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id))}
                      onChange={toggleAllVisible}
                      aria-label="Select all In Transit handovers"
                    />
                  </th>
                )}
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-2">Material</th>
                <th className="py-2.5 px-2 text-right">Dispatched</th>
                <th className="py-2.5 px-2 text-right">Received</th>
                <th className="py-2.5 px-2 text-right">Remaining</th>
                <th className="py-2.5 px-2">From → To</th>
                <th className="py-2.5 px-2">Sent By</th>
                <th className="py-2.5 px-2">Received By</th>
                <th className="py-2.5 px-2">Received Date</th>
                <th className="py-2.5 px-3 text-right">Status / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={canConfirm ? 11 : 10} className="py-8 text-center text-slate-400">
                    No handovers found.
                  </td>
                </tr>
              ) : (
                rows.map((h) => {
                  const isOpen = h.status === 'In Transit' || h.status === 'Partially Received';
                  return (
                  <tr key={h.id} className="hover:bg-slate-50">
                    {canConfirm && (
                      <td className="py-2 px-3">
                        {isOpen ? (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(h.id)}
                            onChange={() => toggleSelect(h.id)}
                            aria-label={`Select handover ${h.materialName}`}
                          />
                        ) : null}
                      </td>
                    )}
                    <td className="py-2 px-3 tabular-nums text-slate-500">{h.handoverDate}</td>
                    <td className="py-2 px-2 font-semibold text-slate-900">
                      <div>{h.materialName}</div>
                      {h.transferRef && <div className="text-[10px] font-mono text-slate-400">{h.transferRef}</div>}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold">{h.dispatchedQty ?? h.quantity} {h.unit}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-emerald-700 font-semibold">{h.receivedQty ?? 0}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-amber-700 font-bold">{h.remainingQty ?? (h.status === 'Received' ? 0 : h.quantity)}</td>
                    <td className="py-2 px-2 text-slate-600">{h.fromWarehouse} → {h.toWarehouse}</td>
                    <td className="py-2 px-2 text-slate-700">{h.sentByName}</td>
                    <td className="py-2 px-2 text-slate-700">{h.receivedByName}</td>
                    <td className="py-2 px-2 tabular-nums text-slate-500">{h.receivedDate || '—'}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <WmStatusBadge status={h.status} />
                        {isOpen && canConfirm && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setReceiveTarget(h)}
                              className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              <PackageCheck size={13} /> Receive
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleConfirm(h.id)}
                              className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 size={13} /> Full
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <WmPartialReceiveModal open={Boolean(receiveTarget)} handover={receiveTarget} busy={busy} onClose={() => setReceiveTarget(null)} onSubmit={handlePartialReceive} />
    </div>
  );
}
