import { useEffect, useState } from 'react';
import { X, PackageCheck } from 'lucide-react';

export default function WmPartialReceiveModal({ open, handover, busy = false, onClose, onSubmit }) {
  const [qty, setQty] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open && handover) {
      setQty(String(handover.remainingQty ?? handover.quantity ?? ''));
      setLocation(handover.storageLocation || '');
      setNotes('');
    }
  }, [open, handover]);

  if (!open || !handover) return null;

  const remaining = Number(handover.remainingQty ?? handover.quantity ?? 0);

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ receivedQty: Number(qty), storageLocation: location, notes });
        }}
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <div className="flex items-center gap-2 text-emerald-700">
            <PackageCheck size={17} />
            <h3 className="text-sm font-bold text-slate-900">Receive Transfer (Partial / Full)</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
            <div className="font-mono font-bold text-slate-700">{handover.transferRef}</div>
            <div className="font-semibold text-slate-900">{handover.materialName}</div>
            <div className="text-slate-600">
              Dispatched: <strong>{handover.dispatchedQty ?? handover.quantity}</strong> · Received: <strong>{handover.receivedQty ?? 0}</strong> · Remaining: <strong className="text-amber-700">{remaining} {handover.unit}</strong>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Quantity Receiving Now ({handover.unit})</label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              max={remaining}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Storage Location / Rack (optional)</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Rack A2 / Bin 4" className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes (optional)</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Receipt remarks..." className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || Number(qty) <= 0 || Number(qty) > remaining} className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Receiving...' : 'Confirm Receipt'}
          </button>
        </div>
      </form>
    </div>
  );
}
