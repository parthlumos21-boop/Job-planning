import { useCallback, useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { useWmToast } from './WmToast';

export default function JobsView() {
  const toast = useWmToast();
  const [ws, setWs] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ jobNumber: '', panelName: '', clientName: '', status: 'Planned', targetDate: '' });

  const load = useCallback(async () => {
    try { setWs(await wmApi.getWorkspace()); } catch (e) { toast(e?.response?.data?.detail || 'Load failed.', 'error'); }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const role = ws?.me?.warehouseRole || 'Management';

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await wmApi.createJob(form);
      toast(`Created job ${form.jobNumber}.`);
      setForm({ jobNumber: '', panelName: '', clientName: '', status: 'Planned', targetDate: '' });
      setOpen(false);
      await load();
    } catch (err) { toast(err?.response?.data?.detail || 'Failed to create job.', 'error'); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Job Planning</h1>
        {role === 'Warehouse Admin' && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"><Plus size={14} /> Add Job Order</button>
        )}
      </div>

      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr><th className="py-2.5 px-3">Job Number</th><th className="py-2.5 px-2">Panel Name</th><th className="py-2.5 px-2">Client Name</th><th className="py-2.5 px-2">Target Date</th><th className="py-2.5 px-3">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(ws?.jobs || []).map((j) => (
              <tr key={j.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{j.jobNumber}</td>
                <td className="py-2.5 px-2 font-medium text-slate-800">{j.panelName}</td>
                <td className="py-2.5 px-2 text-slate-600">{j.clientName}</td>
                <td className="py-2.5 px-2 tabular-nums text-slate-500">{j.targetDate || '—'}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-700">{j.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200"><h3 className="text-sm font-bold">Add Job Order</h3><button type="button" onClick={() => setOpen(false)} className="text-slate-400 cursor-pointer"><X size={16} /></button></div>
            <div className="p-4 space-y-3 text-xs">
              <input required placeholder="Job Number" value={form.jobNumber} onChange={(e) => setForm({ ...form, jobNumber: e.target.value })} className="w-full px-3 py-1.5 rounded border border-slate-300" />
              <input placeholder="Panel Name" value={form.panelName} onChange={(e) => setForm({ ...form, panelName: e.target.value })} className="w-full px-3 py-1.5 rounded border border-slate-300" />
              <input placeholder="Client Name" value={form.clientName} onChange={(e) => setForm({ ...form, clientName: e.target.value })} className="w-full px-3 py-1.5 rounded border border-slate-300" />
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white"><option value="Planned">Planned</option><option value="In Production">In Production</option><option value="Completed">Completed</option></select>
              <input type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} className="w-full px-3 py-1.5 rounded border border-slate-300" />
            </div>
            <div className="flex justify-end gap-2 px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs">
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded border border-slate-300 bg-white cursor-pointer">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded bg-blue-700 text-white font-bold cursor-pointer">Create Job</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
