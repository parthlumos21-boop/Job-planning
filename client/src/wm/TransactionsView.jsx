import { useCallback, useEffect, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';

export default function TransactionsView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('ALL');
  const [wh, setWh] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = useCallback(async () => {
    try { setWs(await wmApi.getWorkspace()); } catch (e) { toast(e?.response?.data?.detail || 'Load failed.', 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const rows = (ws?.transactions || []).filter((t) => {
    if (type !== 'ALL' && t.transactionType !== type) return false;
    if (wh && !`${t.fromWarehouse} ${t.toWarehouse}`.toLowerCase().includes(wh.toLowerCase())) return false;
    if (dateFrom && t.transactionDate < dateFrom) return false;
    if (dateTo && t.transactionDate > dateTo) return false;
    if (search.trim() && !`${t.materialName} ${t.sentByName} ${t.receivedByName} ${t.jobNumber} ${t.remarks}`.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const exportCsv = () => {
    const today = new Date().toISOString().slice(0, 10);
    const hdr = ['Date', 'Material Name', 'Transaction Type', 'From Warehouse', 'To Warehouse', 'Quantity', 'Unit', 'Sent By', 'Received By', 'Job Number', 'Status', 'Remarks'];
    const lines = rows.map((r) => [r.transactionDate, r.materialName, r.transactionType, r.fromWarehouse, r.toWarehouse, r.quantity, r.unit, r.sentByName, r.receivedByName, r.jobNumber, r.status, r.remarks].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    const blob = new Blob([[hdr.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `swati-warehouse-transactions-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('CSV exported.');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Transaction History</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => { setSearch(''); setType('ALL'); setWh(''); setDateFrom(''); setDateTo(''); }} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold cursor-pointer"><RotateCcw size={13} /> Reset Filters</button>
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"><Download size={13} /> Export CSV</button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." className="px-2.5 py-1.5 rounded border border-slate-300" />
        <select value={type} onChange={(e) => setType(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300 bg-white">
          <option value="ALL">All Types</option>
          <option value="Excel Import">Excel Import</option>
          <option value="Warehouse Transfer">Warehouse Transfer</option>
          <option value="Partial Receipt">Partial Receipt</option>
          <option value="Material Received">Material Received</option>
          <option value="Material Reserved">Material Reserved</option>
          <option value="Material Used">Material Used</option>
          <option value="Return Verified">Return Verified</option>
          <option value="Unused Material Return">Unused Material Return</option>
        </select>
        <input value={wh} onChange={(e) => setWh(e.target.value)} placeholder="Warehouse..." className="px-2.5 py-1.5 rounded border border-slate-300" />
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300" />
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto max-h-[65vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
              <tr><th className="py-2.5 px-3">Date / Ref</th><th className="py-2.5 px-2">Material</th><th className="py-2.5 px-2">Type</th><th className="py-2.5 px-2">From</th><th className="py-2.5 px-2">To</th><th className="py-2.5 px-2 text-right">Qty</th><th className="py-2.5 px-2">Sent By</th><th className="py-2.5 px-2">Received By</th><th className="py-2.5 px-2">Job No</th><th className="py-2.5 px-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? <tr><td colSpan={10} className="py-8 text-center text-slate-400">No transactions found.</td></tr> : rows.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 whitespace-nowrap">
                    <div className="tabular-nums text-slate-500">{t.transactionDate}</div>
                    {t.referenceNo && <div className="font-mono text-[10px] text-slate-400">{t.referenceNo}</div>}
                  </td>
                  <td className="py-2 px-2 font-semibold">{t.materialName}</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{t.transactionType}</td>
                  <td className="py-2 px-2 text-slate-600">{t.fromWarehouse}</td>
                  <td className="py-2 px-2 text-slate-600">{t.toWarehouse}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-bold">{t.quantity} {t.unit}</td>
                  <td className="py-2 px-2 text-slate-700 whitespace-nowrap">{t.sentByName}</td>
                  <td className="py-2 px-2 text-slate-700 whitespace-nowrap">{t.receivedByName}</td>
                  <td className="py-2 px-2 text-slate-600">{t.jobNumber}</td>
                  <td className="py-2 px-3 font-semibold text-slate-700 whitespace-nowrap">{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
