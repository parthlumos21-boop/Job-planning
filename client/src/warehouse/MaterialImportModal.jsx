import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { X, Upload, Download, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function MaterialImportModal({ open, isAdmin = false, onClose, onApproved }) {
  const [preview, setPreview] = useState(null);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setError('');
    warehouseApi.getImportHistory().then(setHistory).catch(() => setHistory([]));
  }, [open]);

  if (!open) return null;

  const downloadTemplate = () => {
    const ws = XLSX.utils.json_to_sheet([
      {
        'Material Code': 'MAT-001',
        'Material Name': 'Copper Busbar 60x10mm',
        Category: 'Electrical',
        Unit: 'KG',
        Warehouse: 'Main Warehouse 1',
        Rack: 'A-01',
        Shelf: 'S-01',
        Bin: 'B-01',
        'Opening Qty': 100,
      },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Materials');
    XLSX.writeFile(wb, 'Warehouse_Material_Import_Template.xlsx');
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const rows = raw.map((r) => ({
        materialCode: String(r['Material Code'] || r.materialCode || r.SKU || '').trim(),
        materialName: String(r['Material Name'] || r.materialName || r.Name || '').trim(),
        category: String(r.Category || r.category || 'Others').trim(),
        unit: String(r.Unit || r.unit || 'pcs').trim(),
        warehouse: String(r.Warehouse || r.warehouse || '').trim(),
        rack: String(r.Rack || r.rack || '').trim(),
        shelf: String(r.Shelf || r.shelf || '').trim(),
        bin: String(r.Bin || r.bin || '').trim(),
        openingQty: Number(r['Opening Qty'] ?? r.openingQty ?? r.Qty ?? 0) || 0,
      }));
      const res = await warehouseApi.previewImport({ fileName: file.name, rows });
      setPreview(res);
      warehouseApi.getImportHistory().then(setHistory).catch(() => {});
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to parse or preview Excel file.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!preview?.importId) return;
    setBusy(true);
    setError('');
    try {
      await warehouseApi.approveImport(preview.importId);
      onApproved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Approval failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadFailed = (rows, fileName = 'failed_rows.xlsx') => {
    const ws = XLSX.utils.json_to_sheet(
      rows.map((r) => ({
        Row: r.rowNo,
        'Material Code': r.materialCode,
        'Material Name': r.materialName,
        'Opening Qty': r.openingQty,
        Errors: (r.errors || []).join('; '),
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Failed');
    XLSX.writeFile(wb, fileName);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-[#C8102E]" />
            <h3 className="text-sm font-bold text-slate-900">Direct Material Excel / CSV Import (Main Warehouse 1)</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}

          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer">
                <Upload size={13} /> {busy ? 'Processing...' : 'Upload Excel / CSV'}
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                <Download size={13} /> Download Template
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              Workflow: Upload → Validate → Duplicate Check → Preview → Admin Approval
            </span>
          </div>

          {preview && (
            <div className="space-y-3 border border-slate-200 rounded-lg p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-900">{preview.fileName}</span>
                  <span className="ml-2 text-emerald-700 font-semibold">{preview.validCount} Valid</span>
                  <span className="ml-2 text-[#C8102E] font-semibold">{preview.failedCount} Invalid</span>
                </div>
                <div className="flex items-center gap-2">
                  {preview.failedRows?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => downloadFailed(preview.failedRows)}
                      className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 text-[#C8102E] font-semibold cursor-pointer"
                    >
                      Download Failed Rows
                    </button>
                  )}
                  {isAdmin && preview.validCount > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleApprove}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                    >
                      <CheckCircle2 size={13} /> Approve &amp; Import Stock
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto max-h-52 border border-slate-200 rounded">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-1.5 px-2">Code</th>
                      <th className="py-1.5 px-2">Material</th>
                      <th className="py-1.5 px-2">Warehouse</th>
                      <th className="py-1.5 px-2">Rack / Shelf / Bin</th>
                      <th className="py-1.5 px-2 text-right">Opening Qty</th>
                      <th className="py-1.5 px-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...(preview.failedRows || []), ...(preview.validRows || [])].slice(0, 50).map((r, i) => (
                      <tr key={i} className={r.errors?.length ? 'bg-rose-50/50' : ''}>
                        <td className="py-1.5 px-2 font-mono">{r.materialCode}</td>
                        <td className="py-1.5 px-2">{r.materialName}</td>
                        <td className="py-1.5 px-2">{r.warehouseName}</td>
                        <td className="py-1.5 px-2">{r.rack || '—'} / {r.shelf || '—'} / {r.bin || '—'}</td>
                        <td className="py-1.5 px-2 text-right font-bold">{r.openingQty}</td>
                        <td className="py-1.5 px-2">
                          {r.errors?.length ? (
                            <span className="text-[#C8102E] font-semibold">{r.errors.join(', ')}</span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">{r.matchedExisting ? 'Matched' : 'New SKU'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h4 className="font-bold text-slate-900 mb-2">Import History</h4>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">File</th>
                    <th className="py-2 px-3">Uploaded By</th>
                    <th className="py-2 px-3 text-right">Success / Failed</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.length === 0 ? (
                    <tr><td colSpan={5} className="py-4 text-center text-slate-400">No imports yet.</td></tr>
                  ) : (
                    history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 px-3 font-medium text-slate-800">{h.fileName}</td>
                        <td className="py-2 px-3 text-slate-600">{h.uploadedByName}</td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          <span className="text-emerald-700 font-semibold">{h.successRows}</span> / <span className="text-[#C8102E]">{h.failedRows}</span>
                        </td>
                        <td className="py-2 px-3 font-semibold">{h.status}</td>
                        <td className="py-2 px-3 text-right text-slate-400">
                          {h.createdAt ? new Date(h.createdAt).toLocaleDateString() : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
