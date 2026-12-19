import React, { useEffect, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Upload,
  Download,
  CheckCircle2,
  RefreshCw,
  Trash2,
  Pencil,
  Check,
  AlertCircle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  downloadFixedJobTemplate,
  parseFixedJobExcel,
  formatFileSize,
  MAX_IMPORT_FILE_BYTES,
} from '../../utils/jobExcelImport';

export default function JobExcelImportCard({
  onImportRow,
  onPdfChange,
  onRowsChange,
  pdfFile = null,
}) {
  const fileInputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');

  // Excel state
  const [excelMeta, setExcelMeta] = useState(null);
  const [rows, setRows] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [activeRowId, setActiveRowId] = useState(null);

  // PDF preview URL
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
  useEffect(() => {
    if (!pdfFile) {
      setPdfPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(pdfFile);
    setPdfPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pdfFile]);

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    const lowerName = String(file.name || '').toLowerCase();

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setError('File size exceeds the 10 MB limit.');
      return;
    }

    if (lowerName.endsWith('.pdf')) {
      setExcelMeta(null);
      setRows([]);
      if (onRowsChange) onRowsChange([]);
      setIsEditing(false);
      setActiveRowId(null);
      if (onPdfChange) onPdfChange(file);
      return;
    }

    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      setParsing(true);
      try {
        const result = await parseFixedJobExcel(file);
        if (onPdfChange) onPdfChange(null);
        setExcelMeta({
          fileName: result.fileName,
          fileSize: result.fileSize,
          projectName: result.projectName,
          computedTotalQty: result.computedTotalQty,
          footerTotalQty: result.footerTotalQty,
        });
        setRows(result.records);
        if (onRowsChange) onRowsChange(result.records);
        setPreviewOpen(true);
        setIsEditing(false);
        const firstActive = result.records.find((r) => r.selected) || result.records[0];
        setActiveRowId(firstActive?.id || null);
      } catch (err) {
        setError(err?.message || 'Failed to parse Excel file.');
      } finally {
        setParsing(false);
      }
      return;
    }

    setError('Supported formats: .xlsx, .xls, or .pdf (max 10 MB).');
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  const handleRemoveFile = () => {
    setExcelMeta(null);
    setRows([]);
    if (onRowsChange) onRowsChange([]);
    setIsEditing(false);
    setActiveRowId(null);
    setError('');
    if (onPdfChange) onPdfChange(null);
  };

  const updateRowField = (id, field, value) => {
    setRows((prev) => {
      const next = prev.map((r) => {
        if (r.id !== id) return r;
        if (field === 'qty') {
          const num = Number(value);
          return { ...r, qty: Number.isFinite(num) ? Math.max(0, num) : 0 };
        }
        return { ...r, [field]: value };
      });
      if (onRowsChange) onRowsChange(next);
      return next;
    });
  };

  const handleImportSelected = () => {
    const target =
      rows.find((r) => r.id === activeRowId) ||
      rows.find((r) => r.selected) ||
      rows[0];
    if (!target || !onImportRow) return;
    onImportRow(target);
  };

  const liveTotalQty = rows.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  const hasUpload = Boolean(excelMeta || pdfFile);

  return (
    <section className="bg-white rounded-[9px] shadow-2xs border border-slate-200 overflow-hidden">
      {/* #C8102E Brand Header */}
      <div className="bg-[#C8102E] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileSpreadsheet size={15} className="text-white shrink-0" />
          <h3 className="text-xs sm:text-sm font-bold text-white truncate">
            Upload Excel / PDF
          </h3>
        </div>
        <button
          type="button"
          onClick={downloadFixedJobTemplate}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[10.5px] font-semibold transition-colors cursor-pointer shrink-0"
          title="Download Fixed Excel Template"
        >
          <Download size={11} />
          <span>Template</span>
        </button>
      </div>

      <div className="p-3.5 space-y-3">
        <p className="text-[11px] text-slate-500 leading-snug">
          Fill the form first, then optionally upload a fixed-format Excel (
          <strong className="text-slate-700">Job No. | Name of Panel | Qty.</strong>
          ) or a <strong className="text-slate-700">PDF</strong> document (max 10 MB).
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.pdf"
          onChange={handleInputChange}
          className="hidden"
        />

        {/* Dropzone */}
        {!hasUpload && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-[#C8102E] bg-red-50/50'
                : 'border-slate-200 hover:border-[#C8102E]/60 bg-slate-50/70'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-red-50 text-[#C8102E] flex items-center justify-center mx-auto mb-2">
              {parsing ? <RefreshCw size={18} className="animate-spin" /> : <Upload size={18} />}
            </div>
            <p className="text-xs font-bold text-slate-800">
              {parsing ? 'Reading file...' : 'Drop Excel or PDF here'}
            </p>
            <p className="text-[10.5px] text-slate-500 mt-0.5">
              or click to browse (.xlsx, .xls, .pdf)
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="mt-2.5 h-8 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Upload size={12} />
              <span>Choose File</span>
            </button>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700 flex items-start gap-2">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {/* Uploaded PDF Success & Preview */}
        {pdfFile && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
              <div className="flex items-start gap-2 min-w-0">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-emerald-900">PDF Ready to Attach</p>
                  <p className="text-[11px] text-emerald-800 truncate" title={pdfFile.name}>
                    {pdfFile.name} ({formatFileSize(pdfFile.size)})
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {pdfPreviewUrl && (
                  <a
                    href={pdfPreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <ExternalLink size={11} />
                    <span>Open</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  className="h-7 w-7 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer shrink-0"
                  title="Remove PDF"
                  aria-label="Remove PDF"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {pdfPreviewUrl && (
              <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-100 h-[260px]">
                <iframe
                  src={pdfPreviewUrl}
                  title="PDF Preview"
                  className="w-full h-full border-0"
                />
              </div>
            )}
            <p className="text-[10.5px] text-slate-500 flex items-center gap-1">
              <FileText size={11} className="shrink-0" />
              <span>This PDF will attach automatically when you create the job.</span>
            </p>
          </div>
        )}

        {/* Uploaded Excel Success & Data Preview Table */}
        {excelMeta && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
              <div className="flex items-start gap-2 min-w-0">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-emerald-900">Excel Uploaded Successfully</p>
                  <p className="text-[11px] text-emerald-800 truncate" title={excelMeta.fileName}>
                    {excelMeta.fileName} ({formatFileSize(excelMeta.fileSize)})
                  </p>
                  {excelMeta.projectName && (
                    <p className="text-[10.5px] font-semibold text-slate-700 truncate mt-0.5" title={excelMeta.projectName}>
                      Project: {excelMeta.projectName}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemoveFile}
                  className="h-7 px-2.5 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 size={11} />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            {/* Preview Header */}
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setPreviewOpen((v) => !v)}
                className="w-full px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {previewOpen ? <ChevronUp size={13} className="text-slate-500 shrink-0" /> : <ChevronDown size={13} className="text-slate-500 shrink-0" />}
                  <span className="text-[11px] font-bold text-slate-800 truncate">
                    Preview ({rows.length})
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold tabular-nums shrink-0">
                    Qty: {liveTotalQty}
                  </span>
                </div>
                <span className="text-[10px] font-semibold text-[#C8102E] shrink-0">
                  {previewOpen ? 'Hide' : 'Show'}
                </span>
              </button>

              {previewOpen && (
                <div className="space-y-2 p-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditing((v) => !v)}
                      className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        isEditing
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {isEditing ? <Check size={11} /> : <Pencil size={11} />}
                      <span>{isEditing ? 'Done' : 'Edit Data'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleImportSelected}
                      className="h-7 px-2.5 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Download size={11} />
                      <span>Import to Form</span>
                    </button>
                  </div>

                  <div className="max-h-[300px] overflow-auto border border-slate-100 rounded-lg">
                    <table className="w-full min-w-[290px] text-left border-collapse text-[10.5px]">
                      <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200 text-slate-500 font-bold uppercase text-[9.5px]">
                        <tr>
                          <th className="py-1.5 px-1.5 w-6 text-center">#</th>
                          <th className="py-1.5 px-1.5 whitespace-nowrap">Job No.</th>
                          <th className="py-1.5 px-1.5">Name of Panel</th>
                          <th className="py-1.5 px-1.5 text-center w-10">Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rows.map((row) => {
                          const isActive = activeRowId === row.id;
                          return (
                            <tr
                              key={row.id}
                              onClick={() => !isEditing && setActiveRowId(row.id)}
                              className={`transition-colors ${
                                isActive ? 'bg-red-50/70' : 'hover:bg-slate-50'
                              } ${row.qty === 0 ? 'opacity-65' : ''} ${!isEditing ? 'cursor-pointer' : ''}`}
                            >
                              <td className="py-1.5 px-1.5 text-center align-middle">
                                <input
                                  type="radio"
                                  name="excel-import-active-row"
                                  checked={isActive}
                                  onChange={() => setActiveRowId(row.id)}
                                  className="accent-[#C8102E] cursor-pointer"
                                  aria-label={`Select ${row.jobNo}`}
                                />
                              </td>
                              <td className="py-1.5 px-1.5 align-middle font-mono font-bold text-[#C8102E] whitespace-nowrap">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    value={row.jobNo}
                                    onChange={(e) => updateRowField(row.id, 'jobNo', e.target.value)}
                                    className="w-24 px-1 py-0.5 border border-slate-300 rounded text-[10.5px] font-mono text-slate-800 bg-white"
                                  />
                                ) : (
                                  row.jobNo || '—'
                                )}
                              </td>
                              <td className="py-1.5 px-1.5 align-middle text-slate-700">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    value={row.panelName}
                                    onChange={(e) => updateRowField(row.id, 'panelName', e.target.value)}
                                    className="w-full min-w-[110px] px-1 py-0.5 border border-slate-300 rounded text-[10.5px] text-slate-800 bg-white"
                                  />
                                ) : (
                                  <span className="line-clamp-2" title={row.panelName}>
                                    {row.panelName || '—'}
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 px-1.5 align-middle text-center tabular-nums font-bold">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min="0"
                                    value={row.qty}
                                    onChange={(e) => updateRowField(row.id, 'qty', e.target.value)}
                                    className="w-11 px-1 py-0.5 border border-slate-300 rounded text-[10.5px] text-center text-slate-800 bg-white"
                                  />
                                ) : (
                                  <span className={row.qty === 0 ? 'text-amber-600' : 'text-slate-900'}>
                                    {row.qty}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
