import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, RefreshCw, CheckCircle2, ArrowRight } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';
import { ExcelImportModal } from './WmModals';
import { WmMapProvider } from './WmMapProvider';
import WmTrackingMapCard from './WmTrackingMapCard';
import WmExpandMapModal from './WmExpandMapModal';
import WmEditLocationsModal from './WmEditLocationsModal';

export default function DashboardView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mapLayer, setMapLayer] = useState('all');
  const [selectedPin, setSelectedPin] = useState(null);
  const [expandMapOpen, setExpandMapOpen] = useState(false);
  const [editLocOpen, setEditLocOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setWs(await wmApi.getWorkspace());
      window.dispatchEvent(new Event('wm:refresh-badges'));
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to load workspace.', 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        load();
      }
    }, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';
  const k = ws?.kpis || {};
  const canImport = role === 'Warehouse Admin';
  const canConfirmR = role === 'Warehouse Admin' || role === 'Warehouse 1 User';
  const pendingR = (ws?.returns || []).filter((r) => r.status === 'Return Pending');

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
    ['W1 Physical Stock', (k.totalInWh1 ?? 0).toLocaleString()],
    ['W1 Available', (k.totalWh1Available ?? 0).toLocaleString()],
    ['W2 Received', (k.totalInWh2 ?? 0).toLocaleString()],
    ['W2 Available', (k.totalWh2Available ?? 0).toLocaleString()],
    ['Total Reserved', (k.totalReservedQty ?? 0).toLocaleString()],
    ['Total Used', (k.totalUsedQty ?? 0).toLocaleString()],
    ['Total Unused', (k.totalUnusedQty ?? 0).toLocaleString()],
    ['In-Transit Qty', (k.inTransitQty ?? 0).toLocaleString()],
    ['Pending Returns', k.pendingReturnsCount ?? 0],
    ['Low-Stock Alerts', k.lowStockAlertsCount ?? 0],
  ];
  const lowStockItems = ws?.lowStockItems || [];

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

      <div className="grid grid-cols-2 sm:grid-cols-5 xl:grid-cols-10 gap-2">
        {cards.map(([label, val]) => (
          <div key={label} className="bg-white rounded-lg border border-slate-200 px-3 py-2.5">
            <div className="text-[10px] font-semibold text-slate-500 leading-tight truncate" title={label}>{label}</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">{val}</div>
          </div>
        ))}
      </div>

      <WmMapProvider>
        <WmTrackingMapCard
          ws={ws}
          isAdmin={role === 'Warehouse Admin'}
          onOpenExpand={() => setExpandMapOpen(true)}
          onOpenEdit={() => setEditLocOpen(true)}
          layer={mapLayer}
          onChangeLayer={setMapLayer}
          selectedPin={selectedPin}
          onSelectPin={setSelectedPin}
        />
        <WmExpandMapModal
          open={expandMapOpen}
          onClose={() => setExpandMapOpen(false)}
          ws={ws}
          layer={mapLayer}
          onChangeLayer={setMapLayer}
          selectedPin={selectedPin}
          onSelectPin={setSelectedPin}
        />
        {role === 'Warehouse Admin' && (
          <WmEditLocationsModal
            open={editLocOpen}
            onClose={() => setEditLocOpen(false)}
            ws={ws}
            onSaved={load}
          />
        )}
      </WmMapProvider>

      {lowStockItems.length > 0 && (
        <div className="bg-white rounded-lg border border-rose-200 overflow-hidden">
          <div className="px-4 py-2.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-rose-900">Low-Stock Alerts ({lowStockItems.length})</h2>
            <Link to="/wm/warehouse-1" className="text-xs font-semibold text-rose-700 hover:underline">Manage Stock</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2 text-right">Min Stock</th><th className="py-2 px-2 text-right">W1 Avail</th><th className="py-2 px-2 text-right">W2 Avail</th><th className="py-2 px-3 text-right">Severity</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockItems.slice(0, 8).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">{item.name}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-slate-600">{item.minimumStock} {item.unit}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-amber-700">{item.w1AvailableQty}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-slate-700">{item.w2AvailableQty}</td>
                    <td className="py-2 px-3 text-right font-bold text-rose-700">{item.severity === 'OUT_OF_STOCK' ? 'Out of Stock' : 'Low'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
