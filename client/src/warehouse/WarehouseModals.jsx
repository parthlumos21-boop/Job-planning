import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { X, Upload, FileSpreadsheet, FileText, MapPin, Trash2 } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export function StockTransactionModal({ mode, warehouses = [], materials = [], onClose, onSaved }) {
  const [form, setForm] = useState({
    warehouseId: warehouses[0]?.id || '',
    fromWarehouseId: warehouses[0]?.id || '',
    toWarehouseId: warehouses[1]?.id || warehouses[0]?.id || '',
    materialId: materials[0]?.id || '',
    quantity: 1,
    jobNumber: '',
    department: '',
    purchaseLocation: '',
    vendorName: '',
    referenceNo: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!mode) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (mode === 'INWARD') {
        await warehouseApi.recordInward({
          warehouseId: Number(form.warehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          purchaseLocation: form.purchaseLocation,
          vendorName: form.vendorName,
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      } else if (mode === 'OUTWARD') {
        await warehouseApi.recordOutward({
          warehouseId: Number(form.warehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          jobNumber: form.jobNumber,
          department: form.department,
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      } else if (mode === 'TRANSFER') {
        await warehouseApi.recordTransfer({
          fromWarehouseId: Number(form.fromWarehouseId),
          toWarehouseId: Number(form.toWarehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      }
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Transaction failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            {mode === 'INWARD' ? 'Record Material Inward' : mode === 'OUTWARD' ? 'Record Material Outward' : 'Stock Transfer'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Material *</label>
            <select
              required
              value={form.materialId}
              onChange={(e) => setForm({ ...form, materialId: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
              ))}
            </select>
          </div>

          {mode === 'TRANSFER' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Warehouse *</label>
                <select
                  required
                  value={form.fromWarehouseId}
                  onChange={(e) => setForm({ ...form, fromWarehouseId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                >
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To Warehouse *</label>
                <select
                  required
                  value={form.toWarehouseId}
                  onChange={(e) => setForm({ ...form, toWarehouseId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                >
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Warehouse *</label>
              <select
                required
                value={form.warehouseId}
                onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              >
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reference / Challan No</label>
              <input
                value={form.referenceNo}
                onChange={(e) => setForm({ ...form, referenceNo: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          {mode === 'INWARD' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Location</label>
                <input
                  value={form.purchaseLocation}
                  onChange={(e) => setForm({ ...form, purchaseLocation: e.target.value })}
                  placeholder="e.g. GIDC Naroda, Ahmedabad"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vendor / Supplier</label>
                <input
                  value={form.vendorName}
                  onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
                  placeholder="Supplier name"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          )}

          {mode === 'OUTWARD' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Job Number</label>
                <input
                  value={form.jobNumber}
                  onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Department</label>
                <input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="Production / Design"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Processing...' : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function formatWarehouseLocation(wh) {
  if (!wh) return '';
  if (wh.address && wh.city && !wh.address.toLowerCase().includes(wh.city.toLowerCase())) {
    return `${wh.address}, ${wh.city}`;
  }
  return wh.address || wh.city || wh.name || '';
}

export function MaterialCreateModal({ open, warehouses = [], defaultWarehouseId = null, onClose, onSaved }) {
  const [jobsList, setJobsList] = useState([]);
  const [form, setForm] = useState({
    jobNumber: '',
    warehouseId: defaultWarehouseId || warehouses[0]?.id || '',
    defaultPurchaseLocation: '',
  });
  const [excelRows, setExcelRows] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    warehouseApi
      .lookupJobs('')
      .then((res) => setJobsList(Array.isArray(res) ? res : []))
      .catch(() => setJobsList([]));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const initWhId = defaultWarehouseId || warehouses[0]?.id || '';
    const initWh = warehouses.find((w) => String(w.id) === String(initWhId)) || null;
    setError('');
    setSuccessMsg('');
    setExcelRows([]);
    setExcelFileName('');
    setPdfFile(null);
    setForm({
      jobNumber: '',
      warehouseId: initWhId,
      defaultPurchaseLocation: formatWarehouseLocation(initWh),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultWarehouseId]);

  if (!open) return null;

  const wh1 = warehouses.find((w) => w.isDefaultMain || w.warehouseRole === 'MAIN') || warehouses[0] || null;
  const wh2 =
    warehouses.find((w) => (w.isDefaultProduction || w.warehouseRole === 'PRODUCTION') && w.id !== wh1?.id) ||
    warehouses.find((w) => w.id !== wh1?.id) ||
    null;

  const dropdownWarehouses = [
    {
      value: wh1 ? String(wh1.id) : 'WH1',
      id: wh1?.id ?? null,
      slotLabel: 'Warehouse 1',
      name: wh1?.name || 'Warehouse 1',
      city: wh1?.city || '',
      address: wh1?.address || '',
      isConfigured: Boolean(wh1),
    },
    {
      value: wh2 ? String(wh2.id) : 'WH2',
      id: wh2?.id ?? null,
      slotLabel: 'Warehouse 2',
      name: wh2?.name || 'Warehouse 2',
      city: wh2?.city || '',
      address: wh2?.address || '',
      isConfigured: Boolean(wh2),
    },
  ];

  // Auto-sync default to Warehouse 1 when warehouses finish loading asynchronously
  const resolvedDefaultVal = defaultWarehouseId
    ? String(defaultWarehouseId)
    : wh1
      ? String(wh1.id)
      : 'WH1';
  const effectiveWhValue = form.warehouseId || resolvedDefaultVal;

  const selectedWh =
    dropdownWarehouses.find((w) => String(w.value) === String(effectiveWhValue)) ||
    warehouses.find((w) => String(w.id) === String(effectiveWhValue)) ||
    null;

  const handleWarehouseChange = (newWhId) => {
    const wh =
      dropdownWarehouses.find((w) => String(w.value) === String(newWhId)) ||
      warehouses.find((w) => String(w.id) === String(newWhId)) ||
      null;
    setError('');
    setForm((prev) => ({
      ...prev,
      warehouseId: newWhId,
      defaultPurchaseLocation: wh?.isConfigured !== false ? formatWarehouseLocation(wh) : prev.defaultPurchaseLocation,
    }));
  };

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
          const rowJob = String(
            r['Job No'] || r['Job Number'] || r.jobNumber || r.jobNo || form.jobNumber || ''
          ).trim();
          const rowName = String(
            r['Material Name'] || r.materialName || r.Name || r.name || rowJob || ''
          ).trim();
          return {
            sku: String(r.SKU || r.sku || r['Material Code'] || r.materialCode || '').trim() || null,
            name: rowName,
            jobNumber: rowJob,
            category: String(r.Category || r.category || 'Others').trim(),
            unit: String(r.Unit || r.unit || 'pcs').trim(),
            openingQty: Number(r['Opening Qty'] ?? r.openingQty ?? r.Qty ?? r.qty ?? r.Quantity ?? 0) || 0,
            minimumStock: Number(r['Minimum Stock'] ?? r.minimumStock ?? r.MinStock ?? 0) || 0,
            defaultPurchaseLocation: String(
              r['Purchase Location'] || r.defaultPurchaseLocation || r.Location || form.defaultPurchaseLocation || ''
            ).trim(),
          };
        })
        .filter((r) => r.name || r.jobNumber);

      if (parsed.length === 0) {
        setError('No valid rows found in Excel file. Make sure there is a "Job No" or "Material Name" column.');
        setExcelRows([]);
        setExcelFileName('');
        return;
      }
      setExcelRows(parsed);
      setExcelFileName(file.name);
    } catch {
      setError('Failed to read Excel / CSV file.');
      setExcelRows([]);
      setExcelFileName('');
    }
    e.target.value = '';
  };

  const handlePdfSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files are allowed for the optional document.');
      return;
    }
    setError('');
    setPdfFile(file);
    e.target.value = '';
  };

  const handleImportExcel = async () => {
    const targetWhId = selectedWh?.id ?? (Number.isFinite(Number(form.warehouseId)) ? Number(form.warehouseId) : null);
    if (!targetWhId) {
      setError(`${selectedWh?.slotLabel || 'Selected warehouse'} is not configured yet. Please add it in Warehouse Settings first.`);
      return;
    }
    if (excelRows.length === 0) return;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await warehouseApi.bulkCreateMaterials({
        warehouseId: Number(targetWhId),
        rows: excelRows,
      });
      setSuccessMsg(
        `Imported into ${res.warehouseName || 'warehouse'}: ${res.added} added, ${res.updated} updated.`
      );
      setExcelRows([]);
      setExcelFileName('');
      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to import Excel materials.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.jobNumber.trim()) {
      setError('Please select a Job No.');
      return;
    }
    const targetWhId = selectedWh?.id ?? (Number.isFinite(Number(form.warehouseId)) ? Number(form.warehouseId) : null);
    if (!targetWhId) {
      setError(`${selectedWh?.slotLabel || 'Selected warehouse'} is not configured yet. Please add it in Warehouse Settings first.`);
      return;
    }
    const chosenJob = jobsList.find((j) => j.jobNumber === form.jobNumber);
    const displayName = chosenJob?.projectName
      ? `${form.jobNumber} - ${chosenJob.projectName}`
      : form.jobNumber;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const created = await warehouseApi.createMaterial({
        name: displayName,
        jobNumber: form.jobNumber.trim(),
        category: 'Others',
        unit: 'pcs',
        minimumStock: 0,
        reorderQuantity: 25,
        unitCost: 0,
        defaultPurchaseLocation: form.defaultPurchaseLocation,
        warehouseId: Number(targetWhId),
        openingQty: 0,
      });
      if (pdfFile && created?.id) {
        await warehouseApi.uploadMaterialPdf(created.id, pdfFile);
      }
      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to add material.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Add New Material</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}
          {successMsg && (
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">{successMsg}</div>
          )}

          {/* Top Row: Job No Dropdown (left) | Upload Options (right) */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-7">
              <label className="block font-semibold text-slate-700 mb-1">Job No *</label>
              <select
                required
                value={form.jobNumber}
                onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Select Job No --</option>
                {jobsList.map((j) => (
                  <option key={j.jobId} value={j.jobNumber}>
                    {j.jobNumber}{j.projectName ? ` — ${j.projectName}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5 flex flex-wrap items-center sm:justify-end gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold cursor-pointer">
                <FileSpreadsheet size={13} className="text-emerald-600" />
                Upload Excel
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelSelect} className="hidden" />
              </label>

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold cursor-pointer">
                <FileText size={13} className="text-[#C8102E]" />
                PDF (Optional)
                <input type="file" accept=".pdf,application/pdf" onChange={handlePdfSelect} className="hidden" />
              </label>
            </div>
          </div>

          {/* Attached Upload Preview Bars */}
          {excelRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
              <span className="text-[11px] font-medium truncate">
                <Upload size={11} className="inline mr-1" />
                <strong>{excelFileName}</strong> — {excelRows.length} material(s) ready
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleImportExcel}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Importing...' : 'Import to Warehouse'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExcelRows([]);
                    setExcelFileName('');
                  }}
                  className="p-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          )}

          {pdfFile && (
            <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
              <span className="text-[11px] truncate">
                <FileText size={11} className="inline mr-1 text-[#C8102E]" />
                PDF attached: <strong>{pdfFile.name}</strong>
              </span>
              <button
                type="button"
                onClick={() => setPdfFile(null)}
                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}

          {/* Live Warehouse Dropdown + Live Location Preview */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-slate-700">Warehouse *</label>
            <select
              required
              value={form.warehouseId || resolvedDefaultVal}
              onChange={(e) => handleWarehouseChange(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
            >
              {dropdownWarehouses.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.isConfigured && w.name !== w.slotLabel
                    ? `${w.slotLabel} — ${w.name}`
                    : w.slotLabel}
                </option>
              ))}
            </select>
            {selectedWh && (
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-1.5">
                <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                <span className="min-w-0">
                  <strong className="text-slate-800">{selectedWh.name}</strong>
                  {selectedWh.city ? ` — ${selectedWh.city}` : ''}
                  {selectedWh.address ? ` • ${selectedWh.address}` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Default Purchase Location (auto-filled from selected Warehouse) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Default Purchase Location</label>
            <input
              value={form.defaultPurchaseLocation}
              onChange={(e) => setForm({ ...form, defaultPurchaseLocation: e.target.value })}
              placeholder="Auto-filled from selected warehouse location"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Material'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MaterialDetailDrawer({ materialId, onClose }) {
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!materialId) return;
    setDetail(null);
    warehouseApi.getMaterialDetail(materialId).then(setDetail).catch(() => setDetail(null));
  }, [materialId]);

  if (!materialId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
      <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {detail?.material?.name || 'Material Stock Detail'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {detail?.material?.sku} • {detail?.material?.category} • Min Stock: {detail?.material?.minimumStock}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {!detail ? (
            <p className="text-slate-400">Loading material details...</p>
          ) : (() => {
            const stockRows = detail.stockByWarehouse || [];
            const txRows = detail.recentTransactions || [];
            const totalStock = stockRows.reduce((sum, s) => sum + Number(s.quantity || 0), 0);
            const totalAvail = stockRows.reduce((sum, s) => sum + Number(s.availableQuantity || 0), 0);
            const totalReserved = stockRows.reduce((sum, s) => sum + Number(s.reservedQuantity || 0), 0);
            return (
              <>
                {/* Overall Stock Summary Strip */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
                    <div className="text-[10px] font-semibold uppercase text-slate-500">Total</div>
                    <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {totalStock.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
                    <div className="text-[10px] font-semibold uppercase text-emerald-700">Available</div>
                    <div className="text-base font-bold text-emerald-800 tabular-nums mt-0.5">
                      {totalAvail.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-center">
                    <div className="text-[10px] font-semibold uppercase text-blue-700">Reserved</div>
                    <div className="text-base font-bold text-blue-800 tabular-nums mt-0.5">
                      {totalReserved.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <span className="text-slate-500">Purchase Origin:</span>{' '}
                    <strong className="text-slate-900">
                      {detail.lastInward?.purchaseLocation || detail.material?.defaultPurchaseLocation || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Last Inward:</span>{' '}
                    <span className="text-slate-800">
                      {detail.lastInward ? `${detail.lastInward.quantity} → ${detail.lastInward.toWarehouse}` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Last Outward:</span>{' '}
                    <span className="text-slate-800">
                      {detail.lastOutward ? `${detail.lastOutward.quantity} from ${detail.lastOutward.fromWarehouse}` : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Last Transfer:</span>{' '}
                    <span className="text-slate-800">
                      {detail.lastTransfer ? `${detail.lastTransfer.fromWarehouse} → ${detail.lastTransfer.toWarehouse} (${detail.lastTransfer.quantity})` : '—'}
                    </span>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Stock by Warehouse</h4>
                  {stockRows.length === 0 ? (
                    <p className="text-slate-400 text-[11px] py-2">No warehouse stock records yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {stockRows.map((s) => (
                        <div key={s.warehouseId} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                          <div>
                            <div className="font-semibold text-slate-900">{s.warehouseName}</div>
                            <div className="text-[10px] text-slate-500">{s.city} • Rack {s.rackLocation || '—'}</div>
                          </div>
                          <div className="text-right tabular-nums">
                            <div className="font-bold text-emerald-700">{s.availableQuantity} avail</div>
                            <div className="text-[10px] text-slate-400">
                              Total: {s.quantity} | Res: {s.reservedQuantity}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Recent Transactions</h4>
                  {txRows.length === 0 ? (
                    <p className="text-slate-400 text-[11px] py-2">No transactions yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {txRows.map((t) => (
                        <div key={t.id} className="p-2 rounded border border-slate-100 flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-slate-800">{t.transactionType}</div>
                            <div className="text-[10px] text-slate-500">
                              {t.fromWarehouse || 'External'} → {t.toWarehouse || 'Job'} • {t.performedByName}
                            </div>
                          </div>
                          <span className="font-bold text-slate-900 tabular-nums">{t.quantity}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
