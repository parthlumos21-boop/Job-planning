import { BarChart2, CheckCircle2, Save, Send, Check } from 'lucide-react';

export default function BulkTransferSummaryCard({
  selectedRows = [],
  isAdmin = false,
  busy = false,
  onSaveDraft,
  onSubmitApproval,
  onApproveDispatch,
}) {
  const totalTypes = selectedRows.length;
  const totalQty = selectedRows.reduce((acc, r) => acc + Math.max(0, Number(r.transferQty || 0)), 0);
  const reservedQty = selectedRows.reduce(
    (acc, r) => acc + Math.min(Math.max(0, Number(r.reservedQty || 0)), Math.max(0, Number(r.transferQty || 0))),
    0
  );
  const availableQty = Math.max(0, totalQty - reservedQty);
  const linkedJobs = new Set(selectedRows.map((r) => r.jobNumber).filter(Boolean)).size;
  const linkedPanels = new Set(
    selectedRows.map((r) => (r.panelType ? `${r.jobNumber || ''}:${r.panelType}` : '')).filter(Boolean)
  ).size;

  const stats = [
    { label: 'Total Material Types', value: String(totalTypes) },
    { label: 'Total Transfer Qty', value: `${totalQty.toLocaleString()} Nos.` },
    { label: 'Reserved Quantity', value: `${reservedQty.toLocaleString()} Nos.` },
    { label: 'Available Quantity', value: `${availableQty.toLocaleString()} Nos.` },
    { label: 'Linked Jobs', value: String(linkedJobs) },
    { label: 'Panels', value: String(linkedPanels) },
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-3 bg-[#1E3A5F] text-white">
        <BarChart2 size={17} />
        <h3 className="text-sm font-bold">Transfer Summary</h3>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2 text-xs">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-2">
              <span className="text-slate-600 font-medium">{s.label}</span>
              <span className="font-bold text-slate-900 tabular-nums">: {s.value}</span>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
          <span className="leading-snug font-medium">
            Reservations are preserved; no duplicate reservation is created.
          </span>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={busy || totalTypes === 0}
            onClick={onSaveDraft}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save size={14} /> Save Draft
          </button>

          <button
            type="button"
            disabled={busy || totalTypes === 0}
            onClick={onSubmitApproval}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Send size={14} /> Submit for Approval
          </button>

          {isAdmin && (
            <button
              type="button"
              disabled={busy || totalTypes === 0}
              onClick={onApproveDispatch}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Check size={14} /> Approve &amp; Dispatch
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
