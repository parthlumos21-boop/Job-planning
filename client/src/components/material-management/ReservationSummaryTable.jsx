import { useState } from 'react';
import {
  ClipboardList,
  Box,
  Warehouse,
  PackageCheck,
  CheckCircle2,
  AlertTriangle,
  ShoppingCart,
  RotateCcw,
  Download,
  Upload,
} from 'lucide-react';
import { materialManagementApi } from '../../services/materialManagementApi';
import { exportRowsToExcel } from '../../utils/excelExport';

const RES_BADGE = {
  RESERVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PARTIAL: 'bg-amber-50 text-amber-800 border-amber-200',
  SHORTAGE: 'bg-rose-50 text-[#C8102E] border-rose-200',
  RELEASED: 'bg-slate-100 text-slate-500 border-slate-200',
  ALLOCATED: 'bg-blue-50 text-blue-700 border-blue-200',
};

export default function ReservationSummaryTable({
  rows = [],
  jobs = [],
  warehouses = [],
  jobNumber = '',
  onJobChange,
  panelType = 'PCC Panel',
  onPanelTypeChange,
  warehouseId = '',
  onWarehouseChange,
  pendingPurchaseCount = 0,
  isAdmin = false,
  onChanged,
}) {
  const [releasingId, setReleasingId] = useState(null);

  const filtered = rows.filter((r) => {
    if (jobNumber && r.jobNumber && r.jobNumber !== jobNumber) return false;
    if (warehouseId && String(r.warehouseId) !== String(warehouseId)) return false;
    return true;
  });

  const displayRows = filtered.length > 0 ? filtered : jobNumber ? [] : rows;

  const totalRequired = displayRows.reduce((acc, r) => acc + Number(r.requiredQty || 0), 0);
  const totalReserved = displayRows.reduce((acc, r) => acc + Number(r.reservedQty || 0), 0);
  const totalShortage = displayRows.reduce((acc, r) => acc + Number(r.shortageQty || 0), 0);

  const handleRelease = async (row) => {
    const qtyStr = window.prompt(
      `Enter quantity to release for ${row.materialName} (Max: ${row.reservedQty} ${row.unit || 'pcs'}):`,
      String(row.reservedQty)
    );
    if (!qtyStr) return;
    const qty = Number(qtyStr);
    if (!Number.isFinite(qty) || qty <= 0 || qty > Number(row.reservedQty)) {
      window.alert(`Enter a valid quantity between 0.01 and ${row.reservedQty}.`);
      return;
    }
    setReleasingId(row.id);
    try {
      await materialManagementApi.releaseReservation(row.id, qty);
      onChanged?.();
    } catch (err) {
      window.alert(err?.response?.data?.detail || 'Failed to release reservation.');
    } finally {
      setReleasingId(null);
    }
  };

  const handleExport = () => {
    exportRowsToExcel(
      displayRows.map((r) => ({
        'Job No': r.jobNumber,
        'Panel Type': r.panelType,
        'Material Code': r.materialCode,
        'Material Name': r.materialName,
        Specification: r.specification,
        Warehouse: r.warehouseName,
        'Required Qty': r.requiredQty,
        'Available Stock': r.availableStock,
        'Reserved Qty': r.reservedQty,
        'Shortage Qty': r.shortageQty,
        Status: r.reservationStatus,
      })),
      'Reservations_Summary.xlsx',
      'Reservations'
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col h-full">
      {/* Header with Job Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardList size={18} className="text-blue-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 truncate">Reservation Summary</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => document.getElementById('bom-import-section')?.scrollIntoView({ behavior: 'smooth' })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold cursor-pointer"
          >
            <Upload size={11} /> Import BOM
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-semibold cursor-pointer"
          >
            <Download size={11} /> Export
          </button>
          <select
          value={jobNumber}
          onChange={(e) => onJobChange?.(e.target.value)}
          className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/40 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 max-w-[190px]"
        >
          <option value="">All Jobs</option>
          {jobs.map((j, idx) => {
            const jNo = j.jobNumber ?? j.jobNo ?? '';
            const jKey = j.jobId ?? j.id ?? (jNo || `job-${idx}`);
            return (
              <option key={jKey} value={jNo}>
                Job No: {jNo}
              </option>
            );
          })}
        </select>
        </div>
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col">
        {/* 3 Compact Info Pills */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-violet-50/80 border border-violet-200">
            <Box size={16} className="text-violet-700 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold text-violet-700">Panel Type</div>
              <input
                value={panelType}
                onChange={(e) => onPanelTypeChange?.(e.target.value)}
                className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
                placeholder="PCC Panel"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-blue-50/80 border border-blue-200">
            <Warehouse size={16} className="text-blue-700 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold text-blue-700">Warehouse</div>
              <select
                value={warehouseId}
                onChange={(e) => onWarehouseChange?.(e.target.value)}
                className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
              >
                {warehouses.length === 0 ? (
                  <option value="">No Warehouse</option>
                ) : (
                  warehouses.map((w) => (
                    <option key={w.id} value={String(w.id)}>
                      {w.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-emerald-50/80 border border-emerald-200">
            <PackageCheck size={16} className="text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-emerald-700">Total Required</div>
              <div className="text-xs font-bold text-slate-900 tabular-nums">
                {totalRequired.toLocaleString()} Nos.
              </div>
            </div>
          </div>
        </div>

        {/* Summary Table */}
        <div className="border border-slate-200 rounded-lg overflow-hidden flex-1">
          <div className="overflow-x-auto max-h-60 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  <th className="py-2 px-2.5">Material</th>
                  <th className="py-2 px-2 text-right">Required Qty</th>
                  <th className="py-2 px-2 text-right">Available Stock</th>
                  <th className="py-2 px-2 text-right">Reserved Qty</th>
                  <th className="py-2 px-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No reservations for this selection yet. Upload a BOM Excel on the left.
                    </td>
                  </tr>
                ) : (
                  displayRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 group">
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-slate-900 leading-tight">{r.materialName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {r.materialCode}
                          {r.panelType ? ` · ${r.panelType}` : ''}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold text-slate-800">
                        {r.requiredQty}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-emerald-700 font-semibold">
                        {r.availableStock}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums text-blue-700 font-bold">
                        {r.reservedQty}
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <div className="inline-flex items-center gap-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${RES_BADGE[r.reservationStatus] || RES_BADGE.ALLOCATED}`}
                          >
                            {r.reservationStatus}
                          </span>
                          {isAdmin && r.reservationStatus !== 'RELEASED' && r.reservedQty > 0 && (
                            <button
                              type="button"
                              title="Release reservation"
                              disabled={releasingId === r.id}
                              onClick={() => handleRelease(r)}
                              className="p-0.5 rounded text-slate-400 hover:text-[#C8102E] cursor-pointer disabled:opacity-40"
                            >
                              <RotateCcw size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3 Bottom Mini Summary Strips */}
        <div className="grid grid-cols-3 gap-2">
          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-emerald-800 truncate">Total Reserved</div>
              <div className="text-sm font-bold text-slate-900 tabular-nums">{totalReserved.toLocaleString()}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200">
            <AlertTriangle size={16} className="text-[#C8102E] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-[#C8102E] truncate">Shortage</div>
              <div className="text-sm font-bold text-[#C8102E] tabular-nums">{totalShortage.toLocaleString()}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-blue-50 border border-blue-200">
            <ShoppingCart size={16} className="text-blue-600 shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-blue-800 truncate">Pending Purchase</div>
              <div className="text-sm font-bold text-blue-700 tabular-nums">{pendingPurchaseCount}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
