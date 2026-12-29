import { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, Search, RefreshCw, Download } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';
import { exportRowsToExcel } from '../utils/excelExport';

const TYPES = ['ALL', 'INWARD', 'OUTWARD', 'TRANSFER', 'ADJUSTMENT', 'ALLOCATION_ISSUE'];

const TYPE_BADGE = {
  INWARD: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OUTWARD: 'bg-rose-50 text-[#C8102E] border-rose-200',
  TRANSFER: 'bg-blue-50 text-blue-700 border-blue-200',
  ADJUSTMENT: 'bg-amber-50 text-amber-800 border-amber-200',
  ALLOCATION_ISSUE: 'bg-violet-50 text-violet-700 border-violet-200',
};

export default function StockLedgerPage() {
  const [rows, setRows] = useState([]);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await warehouseApi.getTransactions({ limit: 300 });
      setRows(Array.isArray(data) ? data : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = rows.filter((t) => {
    if (typeFilter !== 'ALL' && t.transactionType !== typeFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${t.materialName || ''} ${t.sku || ''} ${t.jobNumber || ''} ${t.referenceNo || ''} ${t.fromWarehouseName || ''} ${t.toWarehouseName || ''} ${t.performedByName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleExport = () => {
    exportRowsToExcel(
      filtered.map((t) => ({
        'Date & Time': t.createdAt ? new Date(t.createdAt).toLocaleString() : '',
        Type: t.transactionType,
        Ref: t.referenceNo || '',
        'Job No': t.jobNumber || '',
        Material: t.materialName || '',
        From: t.fromWarehouseName || '',
        To: t.toWarehouseName || '',
        Quantity: t.quantity,
        'Performed By': t.performedByName || '',
        Notes: t.notes || '',
      })),
      'Stock_Ledger.xlsx',
      'Stock Ledger'
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
            <FileSpreadsheet size={18} />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">Stock Ledger</h1>
            <p className="text-[11px] text-slate-500">Complete PostgreSQL material movement audit ledger</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <Download size={13} /> Export Excel
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
          <div className="flex flex-wrap gap-1.5">
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                  typeFilter === t
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search material, job, ref..."
              className="pl-7 pr-3 py-1 rounded-lg border border-slate-300 bg-white text-xs w-56 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-3">Date &amp; Time</th>
                <th className="py-2.5 px-2">Type</th>
                <th className="py-2.5 px-2">Ref / Job</th>
                <th className="py-2.5 px-2">Material</th>
                <th className="py-2.5 px-2">From → To</th>
                <th className="py-2.5 px-2 text-right">Qty</th>
                <th className="py-2.5 px-3">Performed By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="py-10 text-center text-slate-400">Loading stock ledger...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-slate-400">No ledger entries found.</td></tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                      {t.createdAt ? new Date(t.createdAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-2 px-2">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${TYPE_BADGE[t.transactionType] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {t.transactionType}
                      </span>
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px]">
                      <div className="text-slate-800 font-semibold">{t.referenceNo || '—'}</div>
                      {t.jobNumber && <div className="text-[10px] text-slate-400">{t.jobNumber}</div>}
                    </td>
                    <td className="py-2 px-2 font-semibold text-slate-900">{t.materialName || '—'}</td>
                    <td className="py-2 px-2 text-slate-600">
                      {t.fromWarehouseName || 'Vendor'} → {t.toWarehouseName || 'Issued'}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-slate-900">{t.quantity}</td>
                    <td className="py-2 px-3 text-slate-600">{t.performedByName || '—'}</td>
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
