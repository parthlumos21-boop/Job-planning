import React from 'react';
import { Upload, Loader2, FileCheck, Eye, Download } from 'lucide-react';

export default function JobDocumentsSection({
  job,
  uploadingFile,
  onFileUpload,
  onPreviewFile,
  compact = false
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!compact && (
          <p className="text-xs text-slate-500">
            Commercial Purchase Orders, Single Line Diagrams (SLD), and technical specifications.
          </p>
        )}

        <label className={`inline-flex items-center justify-center gap-1.5 ${compact ? 'w-full px-3 py-1.5' : 'px-3.5 py-2'} bg-[#C8102E] hover:bg-[#9E0B22] text-white font-semibold text-xs rounded-lg cursor-pointer transition-colors shrink-0`}>
          {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          <span>{uploadingFile ? 'Uploading...' : 'Upload Document'}</span>
          <input type="file" onChange={onFileUpload} className="hidden" disabled={uploadingFile} />
        </label>
      </div>

      {!job.attachments || job.attachments.length === 0 ? (
        <div className={`${compact ? 'p-4' : 'p-8'} text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg`}>
          No documents attached yet.
        </div>
      ) : (
        <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'}>
          {job.attachments.map((file, i) => (
            <div
              key={i}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck size={16} className="text-[#C8102E] shrink-0" />
                <div className="min-w-0">
                  <span className="font-semibold text-xs text-slate-800 block truncate">
                    {file.name || file.originalName || file.storedName || `Attachment #${i + 1}`}
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    {file.uploadedAt ? new Date(file.uploadedAt).toLocaleDateString() : 'Uploaded'}
                  </span>
                </div>
              </div>
              {file.url && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewFile(file)}
                    className="p-1.5 bg-[#F8FAFC] text-[#C8102E] hover:bg-red-100 rounded-lg border border-[#C8102E]/20 transition-colors cursor-pointer"
                    title="View document"
                  >
                    <Eye size={13} />
                  </button>
                  <a
                    href={file.url}
                    download={file.name || file.originalName || file.storedName}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 bg-white rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0"
                    title="Download file"
                  >
                    <Download size={13} />
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
