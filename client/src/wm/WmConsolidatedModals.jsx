import { useEffect, useState } from 'react';
import { X, AlertTriangle, Trash2 } from 'lucide-react';

const fmtQty = (v) => {
  const n = Math.round(Number(v || 0) * 1000) / 1000;
  return Number.isFinite(n) ? String(n) : '0';
};

export function BulkTransferModal({
  open,
  initialItems = [],
  jobs = [],
  employees = [],
  currentUserName = '',
  busy = false,
  onClose,
  onSubmitW1,
  onSubmitW2,
}) {
  const [destination, setDestination] = useState('Warehouse 2');
  const [rows, setRows] = useState([]);
  const [jobName, setJobName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [receivedByName, setReceivedByName] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      setDestination('Warehouse 2');
      setRows(
        initialItems.map((m) => ({
          ...m,
          transferQty: String(m.w1AvailableQty > 0 ? fmtQty(m.w1AvailableQty) : ''),
          reservedQty: '',
          usedQty: '',
        }))
      );
      setJobName('');
      setProjectName('');
      setReceivedByName(employees[0]?.name || '');
      setDate(new Date().toISOString().slice(0, 10));
      setRemarks('');
      setErr('');
    }
  }, [open, initialItems, employees]);

  if (!open) return null;

  const isW1 = destination === 'Warehouse 1';
  const showW1AvailCol = isW1 && rows.some(
    (r) =>
      Number(r.w1ReservedQty || 0) > 0 ||
      Number(r.w1UsedQty || 0) > 0 ||
      Number(r.reservedQty || 0) > 0 ||
      Number(r.usedQty || 0) > 0
  );
  const updateRow = (id, key, value) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  const removeRow = (id) => setRows((prev) => prev.filter((r) => r.id !== id));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    if (rows.length === 0) {
      setErr('At least one material row is required.');
      return;
    }
    try {
      if (isW1) {
        const resItems = rows
          .map((r) => ({ materialId: r.id, reservedQty: Number(r.reservedQty || 0) }))
          .filter((x) => x.reservedQty > 0);
        const useItems = rows
          .map((r) => ({ materialId: r.id, usedQty: Number(r.usedQty || 0) }))
          .filter((x) => x.usedQty > 0);
        if (resItems.length === 0 && useItems.length === 0) {
          setErr('Enter Reserved Qty and/or Used Qty for at least one material.');
          return;
        }
        if (resItems.length > 0 && !jobName.trim()) {
          setErr('Job Name is required when reserving stock in Warehouse 1.');
          return;
        }
        await onSubmitW1({ resItems, useItems, jobName: jobName.trim(), projectName: projectName.trim(), date, remarks });
      } else {
        const items = rows
          .map((r) => ({ materialId: r.id, quantity: Number(r.transferQty || 0) }))
          .filter((x) => x.quantity > 0);
        if (items.length === 0) {
          setErr('Enter a positive Transfer Qty for at least one material.');
          return;
        }
        await onSubmitW2({ items, receivedByName, handoverDate: date, remarks });
      }
    } catch (error) {
      setErr(error?.response?.data?.detail || error?.message || 'Action failed.');
    }
  };

  const jobSuggestions = [...new Set(jobs.map((j) => j.jobNumber).filter(Boolean))];
  const projectSuggestions = [...new Set(jobs.map((j) => j.panelName).filter((x) => x && x !== '—'))];

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            Bulk Transfer — {isW1 ? 'Warehouse 1 (Direct Reserve / Use)' : 'Warehouse 1 to Warehouse 2'} ({rows.length})
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-700">Destination:</span>
            {['Warehouse 1', 'Warehouse 2'].map((opt) => (
              <label
                key={opt}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                  destination === opt ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                <input type="radio" name="btDest" checked={destination === opt} onChange={() => { setDestination(opt); setErr(''); }} className="sr-only" />
                <span>{opt}</span>
              </label>
            ))}
          </div>

          {err && <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800 font-medium">{err}</div>}

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3">Material</th>
                  {isW1 ? (
                    <>
                      <th className="py-2 px-2 text-right">Total Qty</th>
                      {showW1AvailCol && <th className="py-2 px-2 text-right">Available Qty</th>}
                      <th className="py-2 px-2 text-right">Reserved Qty</th>
                      <th className="py-2 px-2 text-right">Used Qty</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2 px-2 text-right">W1 Qty</th>
                      <th className="py-2 px-2 text-right">Available Qty</th>
                      <th className="py-2 px-2 text-right">Transfer Qty</th>
                    </>
                  )}
                  <th className="py-2 px-2 w-9" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 ? (
                  <tr><td colSpan={isW1 ? (showW1AvailCol ? 6 : 5) : 5} className="py-6 text-center text-slate-400">No materials selected.</td></tr>
                ) : rows.map((r) => {
                  const liveW1Avail = Math.max(
                    0,
                    Math.round((Number(r.w1AvailableQty || 0) - Number(r.reservedQty || 0) - Number(r.usedQty || 0)) * 1000) / 1000
                  );
                  return (
                  <tr key={r.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">
                      {r.name} <span className="text-slate-400 font-normal">({r.unit})</span>
                    </td>
                    {isW1 ? (
                      <>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-800">{fmtQty(r.w1CurrentQty)}</td>
                        {showW1AvailCol && (
                          <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-emerald-700">{fmtQty(liveW1Avail)}</td>
                        )}
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number" min="0" step="any" placeholder="0"
                            value={r.reservedQty}
                            onChange={(e) => updateRow(r.id, 'reservedQty', e.target.value)}
                            className="w-24 px-2 py-1 text-right rounded border border-blue-300 font-mono tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number" min="0" step="any" placeholder="0"
                            value={r.usedQty}
                            onChange={(e) => updateRow(r.id, 'usedQty', e.target.value)}
                            className="w-24 px-2 py-1 text-right rounded border border-emerald-300 font-mono tabular-nums"
                          />
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-slate-800">{fmtQty(r.w1CurrentQty)}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-emerald-700">{fmtQty(r.w1AvailableQty)}</td>
                        <td className="py-1.5 px-2 text-right">
                          <input
                            type="number" min="0" max={r.w1AvailableQty} step="any" placeholder="0"
                            value={r.transferQty}
                            onChange={(e) => updateRow(r.id, 'transferQty', e.target.value)}
                            className="w-28 px-2 py-1 text-right rounded border border-slate-300 font-mono tabular-nums font-bold"
                          />
                        </td>
                      </>
                    )}
                    <td className="py-2 px-2 text-right">
                      <button type="button" onClick={() => removeRow(r.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer" title="Remove row"><Trash2 size={13} /></button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <datalist id="wm-job-suggestions">{jobSuggestions.map((j) => <option key={j} value={j} />)}</datalist>
          <datalist id="wm-project-suggestions">{projectSuggestions.map((p) => <option key={p} value={p} />)}</datalist>

          {isW1 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Job Name {rows.some((r) => Number(r.reservedQty || 0) > 0) && <span className="text-rose-600">*</span>}</label>
                <input list="wm-job-suggestions" value={jobName} onChange={(e) => setJobName(e.target.value)} placeholder="Type or pick Job Name" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Project Name (optional)</label>
                <input list="wm-project-suggestions" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Type or pick Project Name" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Sent By</label>
                <input readOnly value={currentUserName || 'Logged-in Admin'} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Received By</label>
                <select value={receivedByName} onChange={(e) => setReceivedByName(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white">
                  {employees.map((em) => <option key={em.id} value={em.name}>{em.name} ({em.role})</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">{isW1 ? 'Date' : 'Handover Date'}</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Remarks</label>
              <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks..." className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || rows.length === 0} className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Processing...' : isW1 ? 'Save W1 Reserve / Use' : 'Send to Warehouse 2'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function BulkReserveW1Modal({ open, items = [], jobs = [], busy = false, onClose, onSubmit }) {
  const [qtys, setQtys] = useState({});
  const [jobName, setJobName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      const q = {};
      items.forEach((m) => { q[m.id] = ''; });
      setQtys(q);
      setJobName('');
      setProjectName('');
      setDate(new Date().toISOString().slice(0, 10));
      setRemarks('');
      setErr('');
    }
  }, [open, items]);

  if (!open) return null;

  const jobSuggestions = [...new Set(jobs.map((j) => j.jobNumber).filter(Boolean))];
  const projectSuggestions = [...new Set(jobs.map((j) => j.panelName).filter((x) => x && x !== '—'))];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!jobName.trim()) {
      setErr('Job Name is required.');
      return;
    }
    const payloadItems = items
      .map((m) => ({ materialId: m.id, reservedQty: Number(qtys[m.id] || 0) }))
      .filter((x) => x.reservedQty > 0);
    if (payloadItems.length === 0) {
      setErr('Enter a positive Reserve Qty for at least one material.');
      return;
    }
    try {
      await onSubmit({ items: payloadItems, jobName: jobName.trim(), projectName: projectName.trim(), reservationDate: date, remarks });
    } catch (error) {
      setErr(error?.response?.data?.detail || 'Reservation failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Reserve in Warehouse 1 ({items.length})</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          {err && <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800 font-medium">{err}</div>}
          <datalist id="w1-res-jobs">{jobSuggestions.map((j) => <option key={j} value={j} />)}</datalist>
          <datalist id="w1-res-projects">{projectSuggestions.map((p) => <option key={p} value={p} />)}</datalist>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Job Name <span className="text-rose-600">*</span></label>
              <input required list="w1-res-jobs" value={jobName} onChange={(e) => setJobName(e.target.value)} placeholder="Type or select Job Name" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Project Name (optional)</label>
              <input list="w1-res-projects" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Type or select Project Name" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300" />
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2 text-right">W1 Total</th><th className="py-2 px-3 text-right">Reserve Qty</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">{m.name} <span className="text-slate-400 font-normal">({m.unit})</span></td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">{fmtQty(m.w1CurrentQty)}</td>
                    <td className="py-1.5 px-3 text-right">
                      <input type="number" min="0" step="any" placeholder="0" value={qtys[m.id] || ''} onChange={(e) => setQtys({ ...qtys, [m.id]: e.target.value })} className="w-28 px-2 py-1 text-right rounded border border-blue-300 font-mono tabular-nums" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks..." className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer disabled:opacity-50">{busy ? 'Saving...' : 'Confirm Reserve'}</button>
        </div>
      </form>
    </div>
  );
}

export function BulkUsedModal({ open, items = [], jobs = [], busy = false, onClose, onSubmit }) {
  const [qtys, setQtys] = useState({});
  const [jobName, setJobName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (open) {
      const q = {};
      items.forEach((m) => { q[m.id] = ''; });
      setQtys(q);
      setJobName('');
      setProjectName('');
      setDate(new Date().toISOString().slice(0, 10));
      setRemarks('');
      setErr('');
    }
  }, [open, items]);

  if (!open) return null;

  const jobSuggestions = [...new Set(jobs.map((j) => j.jobNumber).filter(Boolean))];
  const projectSuggestions = [...new Set(jobs.map((j) => j.panelName).filter((x) => x && x !== '—'))];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    const payloadItems = items
      .map((m) => ({ materialId: m.id, usedQty: Number(qtys[m.id] || 0) }))
      .filter((x) => x.usedQty > 0);
    if (payloadItems.length === 0) {
      setErr('Enter a positive Used Qty for at least one material.');
      return;
    }
    try {
      await onSubmit({ items: payloadItems, jobName: jobName.trim(), projectName: projectName.trim(), usageDate: date, remarks });
    } catch (error) {
      setErr(error?.response?.data?.detail || 'Failed to record usage.');
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Record Used Qty — Warehouse 1 ({items.length})</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          {err && <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800 font-medium">{err}</div>}
          <datalist id="w1-use-jobs">{jobSuggestions.map((j) => <option key={j} value={j} />)}</datalist>
          <datalist id="w1-use-projects">{projectSuggestions.map((p) => <option key={p} value={p} />)}</datalist>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input list="w1-use-jobs" value={jobName} onChange={(e) => setJobName(e.target.value)} placeholder="Job Name (optional)" className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
            <input list="w1-use-projects" value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Project Name (optional)" className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-56 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2 text-right">W1 Total</th><th className="py-2 px-3 text-right">Used Qty</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">{m.name} <span className="text-slate-400 font-normal">({m.unit})</span></td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">{fmtQty(m.w1CurrentQty)}</td>
                    <td className="py-1.5 px-3 text-right">
                      <input type="number" min="0" step="any" placeholder="0" value={qtys[m.id] || ''} onChange={(e) => setQtys({ ...qtys, [m.id]: e.target.value })} className="w-28 px-2 py-1 text-right rounded border border-emerald-300 font-mono tabular-nums" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks..." className="px-2.5 py-1.5 rounded-lg border border-slate-300" />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer disabled:opacity-50">{busy ? 'Saving...' : 'Record Used Qty'}</button>
        </div>
      </form>
    </div>
  );
}

export function BulkDeleteModal({ open, initialItems = [], busy = false, onCancel, onConfirm }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    if (open) setItems(initialItems);
  }, [open, initialItems]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2 text-red-600">
            <AlertTriangle size={18} />
            <h3 className="text-sm font-bold text-slate-900">Bulk Delete Materials ({items.length})</h3>
          </div>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3 text-xs">
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900 font-medium">
            Admin-only action. Past immutable transaction history stays preserved in the audit log.
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                <tr><th className="py-2 px-3">Material</th><th className="py-2 px-2 text-right">W1 Qty</th><th className="py-2 px-2 text-right">W2 Qty</th><th className="py-2 px-2 w-8" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 px-3 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{fmtQty(m.w1CurrentQty)}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{fmtQty(m.w2ReceivedQty)}</td>
                    <td className="py-2 px-2 text-right">
                      <button type="button" onClick={() => setItems((prev) => prev.filter((x) => x.id !== m.id))} className="text-slate-400 hover:text-red-600 cursor-pointer" title="Remove from selection"><X size={13} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs">
          <button type="button" onClick={onCancel} className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer">Cancel</button>
          <button type="button" disabled={busy || items.length === 0} onClick={() => onConfirm(items.map((x) => x.id))} className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Deleting...' : `Delete Selected (${items.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
