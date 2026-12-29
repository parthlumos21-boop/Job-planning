import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, RefreshCw, ShoppingCart } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';
import { materialManagementApi } from '../services/materialManagementApi';
import { exportRowsToExcel } from '../utils/excelExport';

export default function AlertsReportsPage() {
  const [alerts, setAlerts] = useState([]);
  const [shortages, setShortages] = useState([]);
  const [belowMinOnly, setBelowMinOnly] = useState(true);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [al, sh] = await Promise.allSettled([
        warehouseApi.getLowStockAlerts(200),
        materialManagementApi.getShortages('ALL'),
      ]);
      if (al.status === 'fulfilled' && Array.isArray(al.value)) setAlerts(al.value);
      if (sh.status === 'fulfilled' && Array.isArray(sh.value)) setShortages(sh.value);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const displayedAlerts = belowMinOnly
    ? alerts.filter((a) => Number(a.currentStock ?? 0) < Number(a.minimumStock ?? 0))
    : alerts;

  const exportAllReports = async (kind) => {
    if (kind === 'alerts') {
      exportRowsToExcel(displayedAlerts, 'Low_Stock_Alerts.xlsx', 'Low Stock Alerts');
    } else if (kind === 'shortages') {
      exportRowsToExcel(shortages, 'Purchase_Shortages_Report.xlsx', 'Shortages');
    } else if (kind === 'ledger') {
      const data = await warehouseApi.getTransactions({ limit: 500 });
      exportRowsToExcel(data || [], 'Stock_Ledger_Report.xlsx', 'Stock Ledger');
    } else if (kind === 'materials') {
      const data = await warehouseApi.getInventoryLocations({});
      exportRowsToExcel(data || [], 'Material_Master_Report.xlsx', 'Materials');
    } else if (kind === 'reservations') {
      const data = await materialManagementApi.getReservations({ status: 'ALL' });
      exportRowsToExcel(data || [], 'Reservations_Report.xlsx', 'Reservations');
    } else if (kind === 'transfers') {
      const data = await warehouseApi.getTransfers();
      exportRowsToExcel(data || [], 'Warehouse_Transfer_History.xlsx', 'Transfers');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <AlertTriangle size={18} />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">Alerts &amp; Reports</h1>
            <p className="text-[11px] text-slate-500">Below Min Stock monitoring, pending shortages &amp; Excel export hub</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={belowMinOnly}
              onChange={(e) => setBelowMinOnly(e.target.checked)}
            />
            Below Min Stock Only
          </label>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Excel Export Hub */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Excel Export Hub</h2>
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'ledger', label: 'Stock Ledger' },
            { key: 'materials', label: 'Material Master' },
            { key: 'reservations', label: 'Reservations' },
            { key: 'transfers', label: 'Warehouse History' },
            { key: 'alerts', label: 'Alerts Report' },
            { key: 'shortages', label: 'Shortages / PO' },
          ].map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => exportAllReports(btn.key)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
            >
              <Download size={13} /> {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Low Stock Alerts Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Low Stock Alerts ({displayedAlerts.length})</h3>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2 px-3">Material</th>
                <th className="py-2 px-2">Warehouse</th>
                <th className="py-2 px-2 text-right">Current</th>
                <th className="py-2 px-2 text-right">Minimum</th>
                <th className="py-2 px-3">Severity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedAlerts.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-slate-400">All materials are above minimum stock levels.</td></tr>
              ) : (
                displayedAlerts.map((a, i) => (
                  <tr key={a.id || i} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-semibold text-slate-900">{a.materialName}</td>
                    <td className="py-2 px-2 text-slate-600">{a.warehouseName}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-[#C8102E]">{a.currentStock}</td>
                    <td className="py-2 px-2 text-right tabular-nums text-slate-600">{a.minimumStock}</td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[#C8102E] text-[10px] font-bold">
                        {a.severity || 'LOW'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Purchase Shortages */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2">
          <ShoppingCart size={16} className="text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Pending Purchase Requirements ({shortages.length})</h3>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2 px-3">Ref</th>
                <th className="py-2 px-2">Job / Panel</th>
                <th className="py-2 px-2">Material</th>
                <th className="py-2 px-2 text-right">Shortage</th>
                <th className="py-2 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shortages.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-slate-400">No shortage purchase requirements yet.</td></tr>
              ) : (
                shortages.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono text-[11px] font-semibold">{s.reqRef}</td>
                    <td className="py-2 px-2">{s.jobNumber} · {s.panelType}</td>
                    <td className="py-2 px-2 font-semibold text-slate-900">{s.materialName}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-[#C8102E]">{s.shortageQty} {s.unit}</td>
                    <td className="py-2 px-3 font-semibold text-amber-700">{s.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
