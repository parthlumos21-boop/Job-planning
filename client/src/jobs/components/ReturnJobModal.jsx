import React, { useState } from 'react';
import api from '../../services/api';
import { cleanJobNo } from '../../config/marketingFormConfig';

const RETURN_REASONS = [
  'Missing Customer Drawing',
  'Missing Technical Information',
  'Drawing Discrepancy',
  'Commercial Conflict',
  'Infeasible Delivery Date'
];

export default function ReturnJobModal({ isOpen, jobId, jobNo, onClose, onSuccess }) {
  const [returnReason, setReturnReason] = useState('Missing Technical Information');
  const [returnRemarks, setReturnRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !jobId) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!returnRemarks.trim()) {
      alert('Please provide clarification remarks detailing what needs correction.');
      return;
    }
    try {
      setSubmitting(true);
      await api.post(`/jobs/${jobId}/incoming/return`, {
        reasonCategory: returnReason,
        remarks: returnRemarks.trim()
      });
      setReturnRemarks('');
      if (onSuccess) await onSuccess();
      if (onClose) onClose();
    } catch (err) {
      alert('Failed to return job: ' + (err.response?.data?.detail || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
        <div>
          <h3 className="text-base font-black text-slate-900">
            Return Job #{cleanJobNo(jobNo)} for Clarification
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Explain what information or drawing is missing. The existing task will be preserved as Blocked.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">Reason Category</label>
            <select
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
            >
              {RETURN_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">Clarification Remarks *</label>
            <textarea
              rows={3}
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              placeholder="Detail exact missing drawings, specifications, or clarifications needed..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 resize-none"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 border border-slate-200 text-xs font-bold text-slate-600 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Returning...' : 'Confirm Return'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
