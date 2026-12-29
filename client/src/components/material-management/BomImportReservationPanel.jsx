import { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CloudUpload,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Check,
  AlertTriangle,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import { materialManagementApi } from '../../services/materialManagementApi';

const STATUS_BADGE = {
  EXISTING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NEW: 'bg-blue-50 text-blue-700 border-blue-200',
  DUPLICATE: 'bg-amber-50 text-amber-800 border-amber-200',
  INVALID: 'bg-rose-50 text-[#C8102E] border-rose-200',
  SKIPPED: 'bg-slate-100 text-slate-500 border-slate-200',
};

const STATUS_LABEL = {
  EXISTING: 'OK',
  NEW: 'NEW',
  DUPLICATE: 'DUP',
  INVALID: 'ERR',
  SKIPPED: 'SKIP',
};

function pickField(row, keys) {
  const entries = Object.entries(row || {});
  for (const key of keys) {
    const match = entries.find(([k]) => String(k || '').trim().toLowerCase() === key);
    if (match && match[1] !== '' && match[1] != null) return match[1];
  }
  return '';
}

async function computeSha256Hex(arrayBuffer) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return undefined;
}

export default function BomImportReservationPanel({
  jobNumber = '',
  panelType = 'PCC Panel',
  warehouseId = '',
  isAdmin = false,
  onStepChange,
  onSuccess,
}) {
  const [preview, setPreview] = useState(null);
  const [editRows, setEditRows] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resultMsg, setResultMsg] = useState('');

  const processFile = async (file) => {
    if (!file) return;
    if (!isAdmin) {
      setError('Only authorized Admin users can upload and reserve BOM materials.');
      return;
    }
    setError('');
    setResultMsg('');
    setBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const fileHash = await computeSha256Hex(buf);
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      const rows = raw.map((r) => ({
        materialCode: String(pickField(r, ['material code', 'code', 'sku', 'item code'])).trim(),
        materialName: String(pickField(r, ['material name', 'material', 'item name', 'description', 'name'])).trim(),
        category: String(pickField(r, ['category', 'type', 'group']) || 'Others').trim(),
        specification: String(pickField(r, ['specification', 'spec', 'specs', 'rating'])).trim(),
        unit: String(pickField(r, ['unit', 'uom']) || 'pcs').trim(),
        requiredQty: pickField(r, ['required qty', 'required quantity', 'qty', 'quantity', 'req qty', 'total qty']),
        panelType: String(pickField(r, ['panel type', 'panel', 'panel name']) || panelType || 'GENERAL').trim(),
        jobNumber: String(pickField(r, ['job no', 'job number', 'jobno', 'job']) || jobNumber || '').trim(),
        skip: false,
      }));

      const res = await materialManagementApi.previewBomImport({
        fileName: file.name,
        fileHash,
        jobNumber: jobNumber.trim(),
        panelType: panelType.trim() || 'GENERAL',
        warehouseId: warehouseId ? Number(warehouseId) : null,
        rows,
      });

      setPreview(res);
      setEditRows(res.rows || []);
      onStepChange?.(3);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to parse or preview BOM Excel file.');
      setPreview(null);
      setEditRows([]);
      onStepChange?.(1);
    } finally {
      setBusy(false);
    }
  };

  const handleFileInput = (e) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) processFile(file);
  };

  const updateRow = (idx, field, val) => {
    setEditRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const handlePreviewOnly = async () => {
    if (!preview?.importId) return;
    setBusy(true);
    setError('');
    try {
      const res = await materialManagementApi.updatePreviewRows(preview.importId, {
        jobNumber: jobNumber.trim(),
        panelType: panelType.trim() || 'GENERAL',
        warehouseId: warehouseId ? Number(warehouseId) : null,
        rows: editRows.map((r) => ({
          materialCode: r.materialCode,
          materialName: r.materialName,
          category: r.category,
          specification: r.specification,
          unit: r.unit,
          requiredQty: r.requiredQty,
          panelType: r.panelType,
          jobNumber: r.jobNumber,
          skip: Boolean(r.skip),
        })),
      });
      setPreview(res);
      setEditRows(res.rows || []);
      onStepChange?.(2);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to revalidate preview.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportAndReserve = async () => {
    if (!preview?.importId) return;
    if (!warehouseId) {
      setError('Please select a Warehouse in Reservation Summary first.');
      return;
    }
    setBusy(true);
    setError('');
    setResultMsg('');
    try {
      await materialManagementApi.updatePreviewRows(preview.importId, {
        jobNumber: jobNumber.trim(),
        panelType: panelType.trim() || 'GENERAL',
        warehouseId: Number(warehouseId),
        rows: editRows.map((r) => ({
          materialCode: r.materialCode,
          materialName: r.materialName,
          category: r.category,
          specification: r.specification,
          unit: r.unit,
          requiredQty: r.requiredQty,
          panelType: r.panelType,
          jobNumber: r.jobNumber,
          skip: Boolean(r.skip),
        })),
      });

      const res = await materialManagementApi.approveAndReserve(preview.importId, {
        jobNumber: jobNumber.trim(),
        panelType: panelType.trim() || 'GENERAL',
        warehouseId: Number(warehouseId),
        allowIncremental: false,
      });

      const protectedNote =
        res.skippedExistingReservations?.length > 0
          ? ` (${res.skippedExistingReservations.length} existing reservation(s) protected)`
          : '';

      setResultMsg(
        `Done: ${res.createdMaterials} new material(s), ${res.reservedCount} reserved, ${res.shortageCount} shortage(s)${protectedNote}.`
      );
      setPreview(null);
      setEditRows([]);
      onStepChange?.(5);
      onSuccess?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to import and reserve materials.');
    } finally {
      setBusy(false);
    }
  };

  const blockingCount = editRows.filter(
    (r) => !r.skip && (r.status === 'INVALID' || r.status === 'DUPLICATE')
  ).length;

  return (
    <div
      id="bom-import-section"
      className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col h-full"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <CloudUpload size={18} className="text-blue-600 shrink-0" />
          <h3 className="text-sm font-bold text-slate-900 truncate">Import Material from Excel</h3>
        </div>
        <button
          type="button"
          onClick={() => materialManagementApi.downloadTemplate()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-blue-700 text-[11px] font-semibold cursor-pointer shrink-0"
        >
          <Download size={13} /> Download Template
        </button>
      </div>

      <div className="p-4 space-y-3.5 flex-1 flex flex-col">
        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed px-4 py-5 flex flex-col sm:flex-row items-center justify-center gap-4 text-center transition-colors ${
            dragOver
              ? 'border-blue-500 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-blue-300'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <FileSpreadsheet size={28} className="text-emerald-700" />
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <p className="text-sm font-bold text-slate-800">Drag &amp; Drop Excel File Here</p>
            <div className="flex items-center gap-2 w-32">
              <span className="h-px flex-1 bg-slate-300" />
              <span className="text-[10px] font-medium text-slate-400">or</span>
              <span className="h-px flex-1 bg-slate-300" />
            </div>
            <label className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs">
              <FolderOpen size={14} />
              {busy ? 'Reading File...' : 'Choose File'}
              <input
                id="bom-file-input"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileInput}
                disabled={busy || !isAdmin}
                className="hidden"
              />
            </label>
            <span className="text-[10px] text-slate-400">Supports .xlsx, .csv</span>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 text-[11px] text-[#C8102E] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {resultMsg && (
          <div className="flex items-start gap-2 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 size={13} className="shrink-0 mt-0.5" />
            <span>{resultMsg}</span>
          </div>
        )}

        {/* Inline Import Preview Table */}
        <div className="flex-1 flex flex-col space-y-2 min-h-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-slate-900">Import Preview</h4>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                {editRows.length} Rows Found
              </span>
            </div>
            {preview?.fileName && (
              <span className="text-[10px] text-slate-400 truncate max-w-[160px]">{preview.fileName}</span>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden flex-1">
            <div className="overflow-x-auto max-h-52 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                  <tr>
                    <th className="py-1.5 px-2.5">Material Code</th>
                    <th className="py-1.5 px-2.5">Material Name</th>
                    <th className="py-1.5 px-2.5">Specification</th>
                    <th className="py-1.5 px-2.5 text-right">Qty</th>
                    <th className="py-1.5 px-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {editRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Upload an Excel (.xlsx) or CSV file above to preview material rows.
                      </td>
                    </tr>
                  ) : (
                    editRows.map((r, idx) => (
                      <tr key={`${r.rowNo}-${idx}`} className="hover:bg-slate-50">
                        <td className="py-1 px-2 font-mono text-[10px] text-slate-700">
                          <input
                            value={r.materialCode}
                            onChange={(e) => updateRow(idx, 'materialCode', e.target.value)}
                            placeholder="Auto"
                            className="w-24 px-1 py-0.5 rounded border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none bg-transparent"
                          />
                        </td>
                        <td className="py-1 px-2 font-semibold text-slate-900">
                          <input
                            value={r.materialName}
                            onChange={(e) => updateRow(idx, 'materialName', e.target.value)}
                            className="w-full min-w-[110px] px-1 py-0.5 rounded border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none bg-transparent"
                          />
                        </td>
                        <td className="py-1 px-2 text-slate-500">
                          <input
                            value={r.specification}
                            onChange={(e) => updateRow(idx, 'specification', e.target.value)}
                            className="w-full min-w-[90px] px-1 py-0.5 rounded border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none bg-transparent"
                          />
                        </td>
                        <td className="py-1 px-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={r.requiredQty}
                            onChange={(e) => updateRow(idx, 'requiredQty', e.target.value)}
                            className="w-14 px-1 py-0.5 text-right rounded border border-slate-200 font-bold tabular-nums focus:border-blue-400 focus:outline-none"
                          />
                        </td>
                        <td className="py-1 px-2 text-center">
                          <span
                            title={(r.errors || []).join(', ')}
                            className={`inline-block px-2 py-0.5 rounded-full border text-[9px] font-bold ${STATUS_BADGE[r.status] || STATUS_BADGE.EXISTING}`}
                          >
                            {STATUS_LABEL[r.status] || r.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy || !preview || blockingCount > 0 || !isAdmin}
              onClick={handleImportAndReserve}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Check size={14} /> Import &amp; Reserve
            </button>
            <button
              type="button"
              disabled={busy || !preview}
              onClick={handlePreviewOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Eye size={14} /> Preview Only
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
