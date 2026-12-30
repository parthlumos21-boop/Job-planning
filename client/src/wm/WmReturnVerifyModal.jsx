import { useEffect, useState } from 'react';
import { X, ClipboardCheck } from 'lucide-react';

export default function WmReturnVerifyModal({ open, item, busy = false, onClose, onSubmit }) {
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) setNotes('');
  }, [open]);

  if (!open || !item) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ notes });
        }}
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <div className="flex items-center gap-2 text-indigo-700">
            <ClipboardCheck size={17} />
            <h3 className="text-sm font-bold text-slate-900">Physical Return Verification</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-semibold text-slate-900">{item.materialName}</div>
            <div className="text-slate-600">Job: <strong>{item.jobNumber}</strong> · Return Qty: <strong>{item.returnQty} {item.unit}</strong></div>
            <div className="text-slate-500">Requested by: {item.returnedByName}</div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Verification Remarks</label>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Condition checked, quantity verified physically..." className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Verifying...' : 'Mark Physically Verified'}
          </button>
        </div>
      </form>
    </div>
  );
}
