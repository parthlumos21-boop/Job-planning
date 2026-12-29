import { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  User,
  Phone,
  Trash2,
  FileSpreadsheet,
  Upload,
  Search,
  Check,
  Send,
  Loader2,
} from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

const QTY_KEYS = [
  'opening qty',
  'opening stock',
  'total qty',
  'total quantity',
  'available qty',
  'available stock',
  'available',
  'current stock',
  'qty',
  'qty.',
  'quantity',
  'stock',
  'balance',
  'count',
  'total',
  'pcs',
  'nos',
];

function parseNumericQty(rawVal) {
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) return Math.max(0, rawVal);
  const cleaned = String(rawVal ?? '').replace(/,/g, '').replace(/[^0-9.-]/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function getNormalizedField(rowObj, candidateKeys) {
  const entries = Object.entries(rowObj || {});
  for (const key of candidateKeys) {
    const found = entries.find(([k]) => String(k || '').trim().toLowerCase() === key);
    if (found && found[1] !== '' && found[1] != null) return found[1];
  }
  return '';
}

export default function WarehouseDetailModal({
  warehouseId,
  warehouses = [],
  isAdmin = false,
  onDelete,
  onUpdated,
  onClose,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [excelRows, setExcelRows] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [qtyEdits, setQtyEdits] = useState({});
  const [reservedEdits, setReservedEdits] = useState({});
  const [reservedStatus, setReservedStatus] = useState({}); // { [materialId]: 'saving' | 'saved' }
  const [qtyStatus, setQtyStatus] = useState({}); // { [materialId]: 'saving' | 'saved' }
  const resTimersRef = useRef({});
  const qtyTimersRef = useRef({});
  const savedTimersRef = useRef({});
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    const resTimers = resTimersRef.current;
    const qtyTimers = qtyTimersRef.current;
    const savedTimers = savedTimersRef.current;
    return () => {
      Object.values(resTimers).forEach((t) => clearTimeout(t));
      Object.values(qtyTimers).forEach((t) => clearTimeout(t));
      Object.values(savedTimers).forEach((t) => clearTimeout(t));
    };
  }, []);

  const loadDetails = useCallback(async () => {
    if (!warehouseId) return;
    setLoading(true);
    try {
      const res = await warehouseApi.getLocationDetails(warehouseId);
      setData(res);
      const edits = {};
      const resEdits = {};
      (res?.materials || []).forEach((m) => {
        edits[m.materialId] = String(m.totalQty ?? 0);
        resEdits[m.materialId] = String(m.reservedQty ?? 0);
      });
      setQtyEdits(edits);
      setReservedEdits(resEdits);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [warehouseId]);

  useEffect(() => {
    if (!warehouseId) return;
    setSearch('');
    setExcelRows([]);
    setExcelFileName('');
    setError('');
    setSuccessMsg('');
    loadDetails();
  }, [warehouseId, loadDetails]);

  if (!warehouseId) return null;

  const wh = data?.warehouse;
  const sum = data?.summary;
  const materials = data?.materials || [];

  const wh2 =
    warehouses.find(
      (w) => (w.isDefaultProduction || w.warehouseRole === 'PRODUCTION') && String(w.id) !== String(warehouseId)
    ) ||
    warehouses.find((w) => String(w.id) !== String(warehouseId)) ||
    null;
  const isSourceWh1 = Boolean(wh && !wh.isDefaultProduction && wh.warehouseRole !== 'PRODUCTION' && wh2);

  const filteredMaterials = materials.filter((m) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return `${m.materialName || ''} ${m.sentBy || ''} ${m.category || ''}`.toLowerCase().includes(q);
  });

  const handleExcelSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setSuccessMsg('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const parsed = raw
        .map((r) => {
          const jobNo = String(getNormalizedField(r, ['job no', 'job number', 'jobnumber', 'jobno'])).trim();
          const name = String(
            getNormalizedField(r, ['material name', 'materialname', 'item name', 'item', 'description', 'name']) ||
              jobNo
          ).trim();
          const rawQty = getNormalizedField(r, QTY_KEYS);
          return {
            sku: String(getNormalizedField(r, ['sku', 'material code', 'materialcode', 'code'])).trim() || null,
            name,
            jobNumber: jobNo,
            category: String(getNormalizedField(r, ['category', 'type']) || 'Others').trim(),
            unit: String(getNormalizedField(r, ['unit', 'uom']) || 'pcs').trim(),
            openingQty: parseNumericQty(rawQty),
            minimumStock: parseNumericQty(getNormalizedField(r, ['minimum stock', 'min stock', 'minstock'])),
            defaultPurchaseLocation: String(
              getNormalizedField(r, ['purchase location', 'defaultpurchaselocation', 'location', 'vendor']) ||
                wh?.address ||
                wh?.city ||
                ''
            ).trim(),
          };
        })
        .filter((r) => r.name || r.jobNumber);

      if (parsed.length === 0) {
        setError('No valid rows found in Excel file. Include a "Material Name", "Name", or "Job No" column.');
        setExcelRows([]);
        setExcelFileName('');
        return;
      }
      setExcelRows(parsed);
      setExcelFileName(file.name);
    } catch {
      setError('Failed to parse Excel / CSV file.');
      setExcelRows([]);
      setExcelFileName('');
    }
    e.target.value = '';
  };

  const updateExcelRowQty = (idx, val) => {
    setExcelRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, openingQty: Math.max(0, Number(val) || 0) } : row))
    );
  };

  const removeExcelRow = (idx) => {
    setExcelRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleImport = async () => {
    if (!warehouseId || excelRows.length === 0) return;
    setImporting(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await warehouseApi.bulkCreateMaterials({
        warehouseId: Number(warehouseId),
        rows: excelRows,
      });
      setSuccessMsg(`Imported into ${res.warehouseName || wh?.name}: ${res.added} added, ${res.updated} updated.`);
      setExcelRows([]);
      setExcelFileName('');
      await loadDetails();
      onUpdated?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to import Excel materials.');
    } finally {
      setImporting(false);
    }
  };

  const handleSendToWh2 = async () => {
    if (!wh2) {
      setError('Warehouse 2 is not configured yet.');
      return;
    }
    setImporting(true);
    setError('');
    setSuccessMsg('');
    try {
      if (excelRows.length > 0) {
        const res1 = await warehouseApi.bulkCreateMaterials({
          warehouseId: Number(warehouseId),
          rows: excelRows,
        });
        const details = await warehouseApi.getLocationDetails(warehouseId);
        const byName = {};
        (details?.materials || []).forEach((m) => {
          byName[String(m.materialName || '').trim().toLowerCase()] = m;
        });
        let sentCount = 0;
        for (const r of excelRows) {
          const qty = Number(r.openingQty || 0);
          const match = byName[String(r.name || '').trim().toLowerCase()];
          if (match && qty > 0 && qty <= Number(match.availableQty)) {
            await warehouseApi.recordTransfer({
              fromWarehouseId: Number(warehouseId),
              toWarehouseId: Number(wh2.id),
              materialId: match.materialId,
              quantity: qty,
              jobNumber: r.jobNumber || '',
              notes: `Sent from ${wh?.name || 'Warehouse 1'} to ${wh2.name}`,
            });
            sentCount += 1;
          }
        }
        setExcelRows([]);
        setExcelFileName('');
        setSuccessMsg(`Imported ${res1.added + res1.updated} row(s) and sent ${sentCount} material(s) → ${wh2.name}.`);
      } else {
        const sendable = materials.filter((m) => Number(m.availableQty) > 0);
        if (sendable.length === 0) {
          setError('No available stock or Excel rows to send.');
          setImporting(false);
          return;
        }
        let sentCount = 0;
        for (const m of sendable) {
          await warehouseApi.recordTransfer({
            fromWarehouseId: Number(warehouseId),
            toWarehouseId: Number(wh2.id),
            materialId: m.materialId,
            quantity: Number(m.availableQty),
            jobNumber: m.jobNumber || '',
            notes: `Sent from ${wh?.name || 'Warehouse 1'} to ${wh2.name}`,
          });
          sentCount += 1;
        }
        setSuccessMsg(`Sent ${sentCount} material(s) → ${wh2.name}.`);
      }
      await loadDetails();
      onUpdated?.();
    } catch (err) {
      setError(err?.response?.data?.detail || `Failed to send materials to ${wh2.name}.`);
    } finally {
      setImporting(false);
    }
  };

  const saveRowAdjustmentNow = async (m, nextTotalRaw, nextResRaw, field) => {
    const totalStr = String(nextTotalRaw ?? '').trim();
    const resStr = String(nextResRaw ?? '').trim();
    if (totalStr === '' || resStr === '') return;

    const newTotal = Number(totalStr);
    const newRes = Number(resStr);
    if (Number.isNaN(newTotal) || newTotal < 0) {
      setError('Total quantity must be 0 or greater.');
      return;
    }
    if (Number.isNaN(newRes) || newRes < 0) {
      setError('Reserved quantity must be 0 or greater.');
      return;
    }
    if (newRes > newTotal) {
      setError(`Reserved quantity (${newRes}) cannot exceed total qty (${newTotal}) for ${m.materialName}.`);
      return;
    }
    if (newTotal === Number(m.totalQty) && newRes === Number(m.reservedQty)) return;

    const setStatusFn = field === 'qty' ? setQtyStatus : setReservedStatus;
    const timerKey = `${field}-${m.materialId}`;
    setStatusFn((prev) => ({ ...prev, [m.materialId]: 'saving' }));
    setError('');
    try {
      await warehouseApi.recordAdjustment({
        warehouseId: Number(warehouseId),
        materialId: m.materialId,
        newQuantity: newTotal,
        newReservedQuantity: newRes,
        notes: `Auto-saved from ${wh?.name || 'Warehouse'} Details popup`,
      });
      setStatusFn((prev) => ({ ...prev, [m.materialId]: 'saved' }));
      if (savedTimersRef.current[timerKey]) clearTimeout(savedTimersRef.current[timerKey]);
      savedTimersRef.current[timerKey] = setTimeout(() => {
        setStatusFn((prev) => {
          const next = { ...prev };
          delete next[m.materialId];
          return next;
        });
      }, 1500);
      await loadDetails();
      onUpdated?.();
    } catch (err) {
      setStatusFn((prev) => {
        const next = { ...prev };
        delete next[m.materialId];
        return next;
      });
      setError(err?.response?.data?.detail || 'Failed to auto-save stock quantity.');
    }
  };

  const handleReservedChange = (m, rawVal) => {
    setReservedEdits((prev) => ({ ...prev, [m.materialId]: rawVal }));
    const curTotal = qtyEdits[m.materialId] ?? m.totalQty ?? 0;
    if (resTimersRef.current[m.materialId]) clearTimeout(resTimersRef.current[m.materialId]);
    resTimersRef.current[m.materialId] = setTimeout(() => {
      saveRowAdjustmentNow(m, curTotal, rawVal, 'res');
    }, 500);
  };

  const handleReservedImmediateSave = (m, rawVal) => {
    const curTotal = qtyEdits[m.materialId] ?? m.totalQty ?? 0;
    if (resTimersRef.current[m.materialId]) {
      clearTimeout(resTimersRef.current[m.materialId]);
      delete resTimersRef.current[m.materialId];
    }
    saveRowAdjustmentNow(m, curTotal, rawVal, 'res');
  };

  const handleQtyChange = (m, rawVal) => {
    setQtyEdits((prev) => ({ ...prev, [m.materialId]: rawVal }));
    const curRes = reservedEdits[m.materialId] ?? m.reservedQty ?? 0;
    if (qtyTimersRef.current[m.materialId]) clearTimeout(qtyTimersRef.current[m.materialId]);
    qtyTimersRef.current[m.materialId] = setTimeout(() => {
      saveRowAdjustmentNow(m, rawVal, curRes, 'qty');
    }, 500);
  };

  const handleQtyImmediateSave = (m, rawVal) => {
    const curRes = reservedEdits[m.materialId] ?? m.reservedQty ?? 0;
    if (qtyTimersRef.current[m.materialId]) {
      clearTimeout(qtyTimersRef.current[m.materialId]);
      delete qtyTimersRef.current[m.materialId];
    }
    saveRowAdjustmentNow(m, rawVal, curRes, 'qty');
  };

  // Live summary strip calculated from current inline inputs (Available = Total - Reserved)
  const liveSummary = materials.reduce(
    (acc, m) => {
      const t = Number(qtyEdits[m.materialId] ?? m.totalQty ?? 0);
      const r = Number(reservedEdits[m.materialId] ?? m.reservedQty ?? 0);
      const safeT = Number.isFinite(t) ? Math.max(0, t) : 0;
      const safeR = Number.isFinite(r) ? Math.max(0, r) : 0;
      acc.available += Math.max(0, safeT - safeR);
      acc.reserved += safeR;
      return acc;
    },
    { available: 0, reserved: 0 }
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4 overflow-hidden">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-[95vw] sm:max-w-4xl max-h-[88vh] flex flex-col overflow-hidden min-w-0">
        {/* Pinned Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 shrink-0 min-w-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {wh ? wh.name : 'Warehouse Details'}
            </h3>
            {wh && (wh.managerName || wh.contactPhone) && (
              <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-3 mt-0.5">
                {wh.managerName && (
                  <span className="inline-flex items-center gap-1">
                    <User size={11} /> {wh.managerName}
                  </span>
                )}
                {wh.contactPhone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone size={11} /> {wh.contactPhone}
                  </span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs min-w-0">
          {error && <div className="p-2 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}
          {successMsg && <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">{successMsg}</div>}

          {loading || !data ? (
            <p className="text-slate-400 py-8 text-center">Loading warehouse inventory details...</p>
          ) : (
            <>
              {/* Compact Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
                <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-semibold uppercase text-slate-500 truncate">Material Types</span>
                  <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">{sum.totalMaterialTypes}</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-semibold uppercase text-emerald-700 truncate">Available</span>
                  <span className="text-sm font-bold text-emerald-800 tabular-nums shrink-0">{liveSummary.available.toLocaleString()}</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-semibold uppercase text-blue-700 truncate">Reserved</span>
                  <span className="text-sm font-bold text-blue-800 tabular-nums shrink-0">{liveSummary.reserved.toLocaleString()}</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-semibold uppercase text-[#C8102E] truncate">Low Stock</span>
                  <span className="text-sm font-bold text-[#C8102E] tabular-nums shrink-0">{sum.lowStockMaterials}</span>
                </div>
              </div>

              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <h4 className="font-bold text-slate-900 shrink-0">
                  Stored Materials ({filteredMaterials.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <div className="relative flex-1 sm:flex-none">
                    <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search material..."
                      className="pl-6 pr-2.5 py-1 rounded-lg border border-slate-200 text-[11px] w-full sm:w-44 focus:outline-none focus:border-[#C8102E]"
                    />
                  </div>

                  {isAdmin && (
                    <label
                      title="Import Excel / CSV"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <FileSpreadsheet size={13} />
                      <Upload size={12} />
                      Import Excel
                      <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelSelect} className="hidden" />
                    </label>
                  )}

                  {isSourceWh1 && (excelRows.length > 0 || materials.some((m) => Number(m.availableQty) > 0)) && (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={handleSendToWh2}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
                    >
                      <Send size={12} />
                      {importing ? 'Sending...' : `Send to ${wh2.name}`}
                    </button>
                  )}
                </div>
              </div>

              {/* Full Excel Preview Table (All Rows with Editable Qty) */}
              {excelRows.length > 0 && (
                <div className="border border-emerald-200 rounded-lg bg-emerald-50/40 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-900">
                    <span className="text-[11px] font-semibold truncate">
                      <FileSpreadsheet size={12} className="inline mr-1 text-emerald-700" />
                      {excelFileName} — {excelRows.length} rows
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={importing}
                        onClick={handleImport}
                        className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-60"
                      >
                        {importing ? 'Importing...' : `Import All to ${wh?.name || 'Warehouse'}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExcelRows([]);
                          setExcelFileName('');
                        }}
                        className="px-2 py-1 rounded border border-emerald-300 bg-white text-slate-600 text-[10px] font-semibold cursor-pointer hover:text-rose-600"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto overflow-y-auto max-h-48 bg-white">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          <th className="py-1.5 px-2">#</th>
                          <th className="py-1.5 px-2">Material Name</th>
                          <th className="py-1.5 px-2">Category</th>
                          <th className="py-1.5 px-2">Unit</th>
                          <th className="py-1.5 px-2 text-right">Qty (Editable)</th>
                          <th className="py-1.5 px-2 text-right">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {excelRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="py-1 px-2 text-slate-400">{idx + 1}</td>
                            <td className="py-1 px-2 font-semibold text-slate-900">{row.name}</td>
                            <td className="py-1 px-2 text-slate-600">{row.category}</td>
                            <td className="py-1 px-2 text-slate-500">{row.unit}</td>
                            <td className="py-1 px-2 text-right">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={row.openingQty}
                                onChange={(e) => updateExcelRowQty(idx, e.target.value)}
                                className="w-20 px-1.5 py-0.5 text-right rounded border border-slate-300 font-semibold tabular-nums"
                              />
                            </td>
                            <td className="py-1 px-2 text-right">
                              <button
                                type="button"
                                onClick={() => removeExcelRow(idx)}
                                className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Stored Materials Table — Fixed-Height Scrollable Box with Sticky Header (hidden when empty) */}
              {filteredMaterials.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto overflow-y-auto max-h-[48vh]">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase border-b border-slate-200 sticky top-0 z-10">
                        <tr>
                          <th className="py-2 px-2.5">Material Name</th>
                          <th className="py-2 px-2.5">Sent By</th>
                          <th className="py-2 px-2.5 text-right">Available</th>
                          <th className="py-2 px-2.5 text-right">Reserved</th>
                          <th className="py-2 px-2.5 text-right">Total Qty</th>
                          <th className="py-2 px-2.5">Unit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredMaterials.map((m) => {
                          const editedVal = qtyEdits[m.materialId] ?? String(m.totalQty ?? 0);
                          const editedResVal = reservedEdits[m.materialId] ?? String(m.reservedQty ?? 0);
                          const liveTotal = Number.isFinite(Number(editedVal)) ? Math.max(0, Number(editedVal)) : 0;
                          const liveRes = Number.isFinite(Number(editedResVal)) ? Math.max(0, Number(editedResVal)) : 0;
                          const liveAvailable = Math.max(0, liveTotal - liveRes);
                          const resState = reservedStatus[m.materialId];
                          const qtyState = qtyStatus[m.materialId];
                          return (
                            <tr key={m.materialId} className="hover:bg-slate-50">
                              <td className="py-1.5 px-2.5 font-semibold text-slate-900">{m.materialName}</td>
                              <td className="py-1.5 px-2.5 text-slate-600 whitespace-nowrap">{m.sentBy || '—'}</td>
                              <td className="py-1.5 px-2.5 text-right font-semibold text-emerald-700 tabular-nums">
                                {liveAvailable}
                              </td>
                              <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                                {isAdmin ? (
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      max={liveTotal}
                                      step="any"
                                      value={editedResVal}
                                      onChange={(e) => handleReservedChange(m, e.target.value)}
                                      onBlur={(e) => handleReservedImmediateSave(m, e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleReservedImmediateSave(m, e.currentTarget.value);
                                        }
                                      }}
                                      title="Auto-saves as you type"
                                      className="w-16 px-1.5 py-0.5 text-right rounded border border-blue-200 text-blue-700 font-semibold tabular-nums text-[11px] focus:outline-none focus:border-blue-500"
                                    />
                                    <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
                                      {resState === 'saving' ? (
                                        <Loader2 size={12} className="animate-spin text-blue-600" />
                                      ) : resState === 'saved' ? (
                                        <Check size={12} className="text-emerald-600" />
                                      ) : null}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-blue-700 tabular-nums">{m.reservedQty}</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                                {isAdmin ? (
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={editedVal}
                                      onChange={(e) => handleQtyChange(m, e.target.value)}
                                      onBlur={(e) => handleQtyImmediateSave(m, e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          handleQtyImmediateSave(m, e.currentTarget.value);
                                        }
                                      }}
                                      title="Auto-saves as you type"
                                      className="w-16 px-1.5 py-0.5 text-right rounded border border-slate-300 font-bold tabular-nums text-[11px] focus:outline-none focus:border-emerald-500"
                                    />
                                    <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
                                      {qtyState === 'saving' ? (
                                        <Loader2 size={12} className="animate-spin text-emerald-600" />
                                      ) : qtyState === 'saved' ? (
                                        <Check size={12} className="text-emerald-600" />
                                      ) : null}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="font-bold text-slate-900 tabular-nums">{m.totalQty}</span>
                                )}
                              </td>
                              <td className="py-1.5 px-2.5 text-slate-500">{m.unit || 'pcs'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 bg-slate-50 text-xs shrink-0">
          {isAdmin && wh ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete?.(wh);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#C8102E] font-semibold cursor-pointer shrink-0"
            >
              <Trash2 size={13} /> Delete Warehouse
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
