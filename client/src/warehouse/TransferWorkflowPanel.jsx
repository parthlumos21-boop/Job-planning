import { useState } from 'react';
import { ArrowRightLeft, Send, CheckCircle2, Search, Download } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';
import { exportRowsToExcel } from '../utils/excelExport';

const BADGE = {
  REQUESTED: 'bg-amber-50 text-amber-700 border-amber-200',
  IN_TRANSIT: 'bg-blue-50 text-blue-700 border-blue-200',
  RECEIVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PARTIAL: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export default function TransferWorkflowPanel({ transfers = [], materials = [], mainName, prodName, onRefresh }) {
  const [form, setForm] = useState({ jobNumber: '', materialId: materials[0]?.id || '', requestedQty: 1, notes: '' });
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const filteredTransfers = transfers.filter((t) => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${t.jobNumber || ''} ${t.materialName || ''} ${t.dispatchedBy || ''} ${t.requestedBy || ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await warehouseApi.requestTransfer({
        jobNumber: form.jobNumber,
        materialId: Number(form.materialId),
        requestedQty: Number(form.requestedQty),
        notes: form.notes,
      });
      setForm({ ...form, jobNumber: '', requestedQty: 1, notes: '' });
      onRefresh?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to create transfer request');
    }
  };

  const handleDispatch = async (id) => {
    try {
      await warehouseApi.approveDispatchTransfer(id);
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Dispatch failed');
    }
  };

  const handleReceive = async (t) => {
    const qtyStr = window.prompt(`Confirm received quantity for ${t.materialName} (Dispatched: ${t.dispatchedQty}):`, String(t.dispatchedQty - t.receivedQty));
    if (!qtyStr) return;
    const loc = window.prompt('Enter storage Rack / Shelf / Bin in Production Warehouse:', 'P-01 / S-01 / B-01') || '';
    try {
      await warehouseApi.receiveTransfer(t.id, { receivedQty: Number(qtyStr), storageLocation: loc });
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Receive failed');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <ArrowRightLeft size={16} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Transfers: {mainName} → {prodName}</h2>
            <p className="text-[11px] text-slate-500">Request → Approve &amp; Dispatch (In-Transit) → Confirm Receipt at Warehouse 2</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job, material..."
              className="pl-6 pr-2 py-1 rounded-lg border border-slate-200 text-xs w-40"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="ALL">All Status</option>
            <option value="DRAFT">DRAFT</option>
            <option value="REQUESTED">REQUESTED</option>
            <option value="IN_TRANSIT">IN_TRANSIT</option>
            <option value="RECEIVED">RECEIVED</option>
          </select>
          <button
            type="button"
            onClick={() => exportRowsToExcel(filteredTransfers, 'Production_Transfers.xlsx', 'Transfers')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
          >
            <Download size={12} /> Export
          </button>
        </div>
      </div>

      {error && <div className="p-2 rounded bg-rose-50 text-[#C8102E] text-xs border border-rose-200">{error}</div>}

      <form onSubmit={handleRequest} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input
          value={form.jobNumber}
          onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
          placeholder="Job No (optional)"
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        />
        <select
          required
          value={form.materialId}
          onChange={(e) => setForm({ ...form, materialId: e.target.value })}
          className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300"
        >
          <option value="">Select Material...</option>
          {materials.map((m) => (
            <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
          ))}
        </select>
        <input
          type="number"
          min="0.01"
          step="any"
          required
          value={form.requestedQty}
          onChange={(e) => setForm({ ...form, requestedQty: e.target.value })}
          placeholder="Qty"
          className="px-2.5 py-1.5 rounded-lg border border-slate-300"
        />
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer">
          Request Transfer
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Job No</th>
              <th className="py-2 px-2">Material</th>
              <th className="py-2 px-2">Sent By</th>
              <th className="py-2 px-2 text-right">Req / Disp / Rec</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 pl-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredTransfers.length === 0 ? (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">No transfers match current filters.</td></tr>
            ) : (
              filteredTransfers.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="py-2 pr-2 font-mono font-semibold text-slate-800">{t.jobNumber || '—'}</td>
                  <td className="py-2 px-2 font-medium text-slate-900">{t.materialName}</td>
                  <td className="py-2 px-2 text-slate-600 whitespace-nowrap">{t.dispatchedBy || t.requestedBy || '—'}</td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {t.requestedQty} / {t.dispatchedQty} / <strong>{t.receivedQty}</strong>
                  </td>
                  <td className="py-2 px-2">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${BADGE[t.status] || BADGE.REQUESTED}`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="py-2 pl-2 text-right space-x-1">
                    {t.status === 'REQUESTED' && (
                      <button
                        type="button"
                        onClick={() => handleDispatch(t.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <Send size={10} /> Approve &amp; Dispatch
                      </button>
                    )}
                    {(t.status === 'IN_TRANSIT' || t.status === 'PARTIAL') && (
                      <button
                        type="button"
                        onClick={() => handleReceive(t)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <CheckCircle2 size={10} /> Confirm Receipt (WH2)
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
