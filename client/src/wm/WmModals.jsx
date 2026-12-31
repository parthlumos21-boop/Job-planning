import { useState } from 'react';
import * as XLSX from 'xlsx';
import { X, AlertTriangle, Upload, Download, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { wmApi } from '../services/wmApi';

export function DeleteConfirmModal({ open, title, message, itemNames = [], busy = false, onCancel, onConfirm }) {
  if (!open) return null;
  const shown = itemNames.slice(0, 8);
  const extra = Math.max(0, itemNames.length - 8);
  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2 text-red-600">
            <AlertTriangle size={18} />
            <h3 className="text-sm font-bold text-slate-900">{title || 'Confirm Delete'}</h3>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          <p className="text-slate-700 leading-relaxed">{message}</p>
          {shown.length > 0 && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 space-y-1">
              {shown.map((nm, i) => (
                <div key={i} className="font-semibold text-rose-900">• {nm}</div>
              ))}
              {extra > 0 && <div className="text-[11px] text-rose-700 font-bold">+ {extra} more item(s)</div>}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onCancel} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer">Cancel</button>
          <button type="button" disabled={busy} onClick={onConfirm} className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Deleting...' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

function pickCell(arr, hdrMap, keys) {
  for (const k of keys) {
    const i = hdrMap[k];
    if (i !== undefined && arr[i] !== '' && arr[i] != null) return arr[i];
  }
  return '';
}

function num(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const n = Number(String(val ?? '').replace(/,/g, '').replace(/[^0-9.-]/g, '').trim());
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function ExcelImportModal({ open, defaultDest = 'Warehouse 1', allowW1 = true, existingNames = [], onClose, onDone, onError }) {
  const [destination, setDestination] = useState(defaultDest);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [localErr, setLocalErr] = useState('');

  if (!open) return null;

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Material Name', 'Material Description', 'Unit', 'Opening Quantity'],
      ['Copper Busbar', 'Copper strip 60x10mm', 'KG', 500],
      ['MCB', '3 Pole MCB 32A', 'PCS', 100],
      ['Power Cable', '4 Core Cable', 'MTR', 1000],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Materials');
    XLSX.writeFile(wb, 'Swati_Warehouse_Template.xlsx');
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalErr('');
    if (file.size > 5 * 1024 * 1024) {
      setLocalErr('File exceeds 5 MB limit.');
      e.target.value = '';
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      if (aoa.length < 2) {
        setLocalErr('File must contain a header row and at least one data row.');
        return;
      }
      const hdrMap = {};
      aoa[0].forEach((h, i) => { hdrMap[String(h || '').trim().toLowerCase()] = i; });
      const data = aoa.slice(1, 501).filter((r) => r.some((c) => String(c || '').trim() !== ''));
      setFileName(file.name);
      setRows(
        data.map((arr, i) => ({
          k: `${Date.now()}-${i}`,
          name: String(pickCell(arr, hdrMap, ['material name', 'material', 'item name', 'name'])).trim(),
          description: String(pickCell(arr, hdrMap, ['material description', 'description', 'spec', 'specification'])).trim(),
          unit: String(pickCell(arr, hdrMap, ['unit', 'uom']) || 'PCS').trim(),
          openingQty: num(pickCell(arr, hdrMap, ['opening quantity', 'opening qty', 'qty', 'quantity', 'total qty', 'stock'])),
        }))
      );
    } catch {
      setLocalErr('Failed to read Excel / CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const existingSet = new Set((existingNames || []).map((n) => String(n || '').toLowerCase()));
  const counts = rows.reduce((a, r) => {
    const k = r.name.trim().toLowerCase();
    if (k) a[k] = (a[k] || 0) + 1;
    return a;
  }, {});

  const handleConfirm = async () => {
    const bad = rows.some((r) => !r.name.trim() || !r.unit.trim() || Number(r.openingQty) <= 0);
    if (rows.length === 0 || bad) {
      setLocalErr('Every row requires Material Name, Unit, and Opening Quantity > 0.');
      return;
    }
    setBusy(true);
    setLocalErr('');
    try {
      const res = await wmApi.importMaterials({
        fileName: fileName || 'manual.xlsx',
        destination: allowW1 ? destination : 'Warehouse 2',
        remarks,
        rows: rows.map((r) => ({ name: r.name.trim(), description: r.description.trim(), unit: r.unit.trim(), openingQty: Number(r.openingQty) })),
      });
      setRows([]);
      setFileName('');
      setRemarks('');
      onDone?.(res);
      onClose?.();
    } catch (err) {
      const msg = err?.response?.data?.detail || 'Import failed.';
      setLocalErr(msg);
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Import Excel Material Sheet</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {localErr && <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-700 font-medium">{localErr}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Import Destination</label>
              <select value={allowW1 ? destination : 'Warehouse 2'} onChange={(e) => setDestination(e.target.value)} disabled={!allowW1} className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold">
                {allowW1 && <option value="Warehouse 1">Warehouse 1 (Main)</option>}
                <option value="Warehouse 2">Direct to Warehouse 2</option>
              </select>
            </div>
            <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer">
                <Upload size={13} /> Choose File
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" />
              </label>
              <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">
                <Download size={13} /> Download Template
              </button>
              <button type="button" onClick={() => setRows((p) => [...p, { k: `n-${Date.now()}`, name: '', description: '', unit: 'PCS', openingQty: 1 }])} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">
                <Plus size={13} /> Add Row
              </button>
            </div>
          </div>
          {rows.length > 0 && (
            <>
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto max-h-60 overflow-y-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Material Name</th>
                        <th className="py-2 px-2">Description</th>
                        <th className="py-2 px-2">Unit</th>
                        <th className="py-2 px-2 text-right">Opening Qty</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 px-2" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((r, i) => {
                        const nm = r.name.trim().toLowerCase();
                        const bad = !nm || !r.unit.trim() || Number(r.openingQty) <= 0;
                        const dup = nm && (counts[nm] || 0) > 1;
                        const ex = nm && existingSet.has(nm);
                        return (
                          <tr key={r.k} className={bad ? 'bg-rose-50/40' : ''}>
                            <td className="py-1.5 px-3"><input value={r.name} onChange={(e) => setRows((p) => p.map((x, idx) => idx === i ? { ...x, name: e.target.value } : x))} className="w-full min-w-[130px] px-2 py-1 rounded border border-slate-200 font-semibold" /></td>
                            <td className="py-1.5 px-2"><input value={r.description} onChange={(e) => setRows((p) => p.map((x, idx) => idx === i ? { ...x, description: e.target.value } : x))} className="w-full min-w-[120px] px-2 py-1 rounded border border-slate-200" /></td>
                            <td className="py-1.5 px-2"><input value={r.unit} onChange={(e) => setRows((p) => p.map((x, idx) => idx === i ? { ...x, unit: e.target.value } : x))} className="w-16 px-2 py-1 rounded border border-slate-200" /></td>
                            <td className="py-1.5 px-2 text-right"><input type="number" min="0" step="any" value={r.openingQty} onChange={(e) => setRows((p) => p.map((x, idx) => idx === i ? { ...x, openingQty: e.target.value } : x))} className="w-20 px-2 py-1 text-right rounded border border-slate-300 font-mono tabular-nums font-bold" /></td>
                            <td className="py-1.5 px-2 text-[11px] font-semibold whitespace-nowrap">{bad ? <span className="text-red-600">Invalid</span> : dup ? <span className="text-amber-700">Duplicate</span> : ex ? <span className="text-blue-700">Existing</span> : <span className="text-emerald-700">New</span>}</td>
                            <td className="py-1.5 px-2 text-right"><button type="button" onClick={() => setRows((p) => p.filter((_, idx) => idx !== i))} className="text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional import remarks..." className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="button" disabled={busy || rows.length === 0} onClick={handleConfirm} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer disabled:opacity-50">
            <CheckCircle2 size={14} /> {busy ? 'Importing...' : 'Confirm Import'}
          </button>
        </div>
      </div>
    </div>
  );
}
