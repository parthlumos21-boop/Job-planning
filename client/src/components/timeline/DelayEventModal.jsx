import React, { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Upload, FileText } from 'lucide-react';
import api from '../../services/api';

const FALLBACK_DELAY_REASONS = [
  { id: 'TECHNICAL_ISSUE', code: 'TECHNICAL_ISSUE', label: 'Technical Issue', delay_type: 'INTERNAL' },
  { id: 'DRAWING_DOC_PENDING', code: 'DRAWING_DOC_PENDING', label: 'Drawing / Document Pending', delay_type: 'INTERNAL' },
  { id: 'MATERIAL_NOT_AVAILABLE', code: 'MATERIAL_NOT_AVAILABLE', label: 'Material Not Available', delay_type: 'EXTERNAL' },
  { id: 'DEPENDENCY_OTHER_DEPT', code: 'DEPENDENCY_OTHER_DEPT', label: 'Dependency on Other Department', delay_type: 'INTERNAL' },
  { id: 'MANPOWER_SHORTAGE', code: 'MANPOWER_SHORTAGE', label: 'Manpower Shortage', delay_type: 'INTERNAL' },
  { id: 'CUSTOMER_APPROVAL_PENDING', code: 'CUSTOMER_APPROVAL_PENDING', label: 'Customer Approval Pending', delay_type: 'CLIENT' },
  { id: 'DESIGN_CHANGES', code: 'DESIGN_CHANGES', label: 'Design Changes', delay_type: 'CLIENT' },
  { id: 'OTHER', code: 'OTHER', label: 'Other', delay_type: 'INTERNAL' },
];

export default function DelayEventModal({
  activeDelayModal,
  delayReasons = [],
  jobId,
  currentUser,
  onClose,
  onSubmit,
  submitting
}) {
  const [selectedReasonId, setSelectedReasonId] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [delayDays, setDelayDays] = useState(1);
  const [delayRemarks, setDelayRemarks] = useState('');
  const [revisedEndDate, setRevisedEndDate] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [supportingFiles, setSupportingFiles] = useState([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef(null);

  const activeDept = (activeDelayModal?.department || '').toLowerCase().trim();
  const relevantReasons = delayReasons.filter((r) => {
    const rDept = (r.department || 'ALL').toLowerCase().trim();
    return rDept === 'all' || rDept === activeDept;
  });
  const reasonsToDisplay =
    relevantReasons.length > 0
      ? relevantReasons
      : delayReasons.length > 0
        ? delayReasons
        : FALLBACK_DELAY_REASONS;

  const selectedReasonObj = reasonsToDisplay.find(
    (r) => String(r.id) === String(selectedReasonId) || String(r.code) === String(selectedReasonId)
  );
  const isOtherSelected =
    selectedReasonObj &&
    ((selectedReasonObj.label || '').toLowerCase().trim() === 'other' ||
      (selectedReasonObj.code || '').toUpperCase() === 'OTHER');

  useEffect(() => {
    if (!activeDelayModal) return;
    setSelectedReasonId('');
    setCustomReason('');
    const computedOverdue = Number(activeDelayModal?.overdue_days || activeDelayModal?.raw_delay_days || 1);
    setDelayDays(Math.max(1, computedOverdue));
    setDelayRemarks('');
    setRevisedEndDate('');
    setCorrectiveAction('');
    setSupportingFiles([]);
    setErrorMsg('');
    setResponsiblePerson(currentUser?.name || currentUser?.username || 'Department Owner');
  }, [activeDelayModal, currentUser]);

  if (!activeDelayModal) return null;

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const effectiveJobId = jobId || activeDelayModal.job_id;
    if (!effectiveJobId) {
      setSupportingFiles((prev) => [...prev, ...files.map((f) => ({ name: f.name }))]);
      return;
    }
    try {
      setUploadingFile(true);
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('category', 'delay_supporting');
        const res = await api.post(`/jobs/${effectiveJobId}/documents/upload`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setSupportingFiles((prev) => [
          ...prev,
          { id: res.data?.document?.id || res.data?.id, name: file.name },
        ]);
      }
    } catch (err) {
      setErrorMsg(err?.response?.data?.detail || 'Could not upload supporting document');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedReasonId) {
      setErrorMsg('Please select a Reason for Delay.');
      return;
    }
    if (isOtherSelected && !customReason.trim()) {
      setErrorMsg('Please enter your custom delay reason.');
      return;
    }
    if (!delayRemarks.trim()) {
      setErrorMsg('Please explain the delay reason.');
      return;
    }

    const numericId = /^\d+$/.test(String(selectedReasonId)) ? parseInt(selectedReasonId, 10) : null;
    onSubmit({
      scheduleId: activeDelayModal.id,
      delayReasonId: numericId,
      delayReasonCode: selectedReasonObj?.code || '',
      delayReasonLabel: selectedReasonObj?.label || '',
      customReason: isOtherSelected ? customReason.trim() : '',
      delayDays: Math.max(1, parseInt(delayDays, 10) || 1),
      delayRemarks: delayRemarks.trim(),
      revisedEndDate: revisedEndDate || null,
      correctiveAction: correctiveAction.trim(),
      responsiblePerson: responsiblePerson || currentUser?.name || currentUser?.username || '',
      supportingFiles,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/40 backdrop-blur-2xs">
      <div className="bg-white rounded-[8px] border border-slate-200 w-full max-w-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="text-[#C8102E] shrink-0" />
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              Submit Delay Reason — {(activeDelayModal.department || '').toUpperCase()}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs overflow-y-auto">
          {errorMsg && (
            <div className="p-2.5 rounded-[4px] bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-[6px] bg-slate-50 border border-slate-200 text-[11px]">
            <div>
              <span className="text-slate-500">Original End Date: </span>
              <span className="font-bold text-slate-900">
                {activeDelayModal.original_target_date || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Overdue Days: </span>
              <span className="font-bold text-[#C8102E]">
                {activeDelayModal.overdue_days ?? activeDelayModal.raw_delay_days ?? 0} day(s)
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Reason for Delay <span className="text-[#C8102E]">*</span>
            </label>
            <select
              value={selectedReasonId}
              onChange={(e) => setSelectedReasonId(e.target.value)}
              required
              className="w-full h-[34px] px-2.5 rounded-[5px] border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
            >
              <option value="">Select Reason for Delay...</option>
              {reasonsToDisplay.map((r) => {
                const labelText = r.label || r.reason_name || r.description || r.code;
                return (
                  <option key={r.id || r.code} value={r.id || r.code}>
                    {labelText}
                  </option>
                );
              })}
            </select>
          </div>

          {isOtherSelected && (
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Specify Custom Delay Reason <span className="text-[#C8102E]">*</span>
              </label>
              <input
                type="text"
                required
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Enter specific delay reason..."
                className="w-full h-[34px] px-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Explain Delay Reason <span className="text-[#C8102E]">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={delayRemarks}
              onChange={(e) => setDelayRemarks(e.target.value)}
              placeholder="Explain why the delay occurred without blaming other departments..."
              className="w-full p-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Expected Completion Date (Revised Date)
              </label>
              <input
                type="date"
                value={revisedEndDate}
                onChange={(e) => setRevisedEndDate(e.target.value)}
                className="w-full h-[34px] px-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Original End Date remains preserved for audit.
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Overdue / Delay Days
              </label>
              <input
                type="number"
                min="1"
                max="365"
                value={delayDays}
                onChange={(e) => setDelayDays(e.target.value)}
                className="w-full h-[34px] px-2.5 rounded-[5px] border border-slate-300 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Corrective Action / Remarks
            </label>
            <textarea
              rows={2}
              value={correctiveAction}
              onChange={(e) => setCorrectiveAction(e.target.value)}
              placeholder="Steps being taken to recover schedule or mitigate further delay..."
              className="w-full p-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E] resize-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-bold text-slate-700">
                Supporting Documents (Optional)
              </label>
              <button
                type="button"
                disabled={uploadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] border border-[#C8102E] text-[#C8102E] bg-white hover:bg-red-50 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                <Upload size={12} />
                <span>{uploadingFile ? 'Uploading...' : '+ Upload Doc'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
            {supportingFiles.length > 0 && (
              <div className="space-y-1 mt-1">
                {supportingFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-[4px] border border-slate-200 bg-slate-50 text-[11px]"
                  >
                    <span className="flex items-center gap-1.5 text-slate-700 truncate">
                      <FileText size={12} className="text-[#C8102E] shrink-0" />
                      {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSupportingFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-[32px] px-3.5 rounded-[5px] bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingFile}
              className="h-[32px] px-4 rounded-[5px] bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <span>{submitting ? 'Saving...' : 'Submit Delay Reason'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
