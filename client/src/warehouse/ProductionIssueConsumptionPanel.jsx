import { useEffect, useState } from 'react';
import { Factory, Send, ClipboardCheck } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function ProductionIssueConsumptionPanel({ materials = [], prodName = 'Production Warehouse 2', onRefresh }) {
  const [jobs, setJobs] = useState([]);
  const [mode, setMode] = useState('issue'); // 'issue' | 'consume'
  const [issueForm, setIssueForm] = useState({
    jobId: '',
    jobNumber: '',
    materialId: materials[0]?.id || '',
    issueQty: 1,
    notes: '',
  });
  const [consumeForm, setConsumeForm] = useState({
    jobId: '',
    jobNumber: '',
    materialId: materials[0]?.id || '',
    consumedQty: 0,
    unusedQty: 0,
    scrapQty: 0,
    additionalRequiredQty: 0,
    remarks: '',
  });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    warehouseApi.lookupJobs('').then(setJobs).catch(() => setJobs([]));
  }, []);

  const handleIssue = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await warehouseApi.productionIssue({
        jobId: Number(issueForm.jobId),
        jobNumber: issueForm.jobNumber,
        materialId: Number(issueForm.materialId),
        issueQty: Number(issueForm.issueQty),
        notes: issueForm.notes,
      });
      setMsg(`Issued ${issueForm.issueQty} units to Job ${issueForm.jobNumber}.`);
      setIssueForm({ ...issueForm, issueQty: 1, notes: '' });
      onRefresh?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Production issue failed.');
    }
  };

  const handleConsume = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const res = await warehouseApi.recordConsumption({
        jobId: Number(consumeForm.jobId),
        jobNumber: consumeForm.jobNumber,
        materialId: Number(consumeForm.materialId),
        consumedQty: Number(consumeForm.consumedQty),
        unusedQty: Number(consumeForm.unusedQty),
        scrapQty: Number(consumeForm.scrapQty),
        additionalRequiredQty: Number(consumeForm.additionalRequiredQty),
        remarks: consumeForm.remarks,
      });
      setMsg(`Consumption recorded for Job ${consumeForm.jobNumber}. Current Variance: ${res.varianceQty}`);
      onRefresh?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Consumption entry failed.');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Factory size={16} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Production Material Issue &amp; Consumption ({prodName})
            </h2>
            <p className="text-[11px] text-slate-500">
              Issue available stock from {prodName} to active jobs and record consumed, unused &amp; scrap quantities
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => { setMode('issue'); setError(''); setMsg(''); }}
            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
              mode === 'issue' ? 'bg-[#C8102E] text-white' : 'text-slate-600'
            }`}
          >
            Production Issue
          </button>
          <button
            type="button"
            onClick={() => { setMode('consume'); setError(''); setMsg(''); }}
            className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
              mode === 'consume' ? 'bg-[#C8102E] text-white' : 'text-slate-600'
            }`}
          >
            Record Consumption
          </button>
        </div>
      </div>

      {error && <div className="p-2 rounded bg-rose-50 text-[#C8102E] text-xs border border-rose-200">{error}</div>}
      {msg && <div className="p-2 rounded bg-emerald-50 text-emerald-700 text-xs border border-emerald-200">{msg}</div>}

      {mode === 'issue' ? (
        <form onSubmit={handleIssue} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
          <select
            required
            value={issueForm.jobId}
            onChange={(e) => {
              const j = jobs.find((x) => String(x.jobId) === e.target.value);
              setIssueForm({
                ...issueForm,
                jobId: e.target.value,
                jobNumber: j?.jobNumber || '',
              });
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          >
            <option value="">Select Job *</option>
            {jobs.map((j) => (
              <option key={j.jobId} value={j.jobId}>{j.jobNumber} — {j.projectName}</option>
            ))}
          </select>

          <select
            required
            value={issueForm.materialId}
            onChange={(e) => setIssueForm({ ...issueForm, materialId: e.target.value })}
            className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300"
          >
            <option value="">Select Material *</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
            ))}
          </select>

          <input
            type="number"
            min="0.01"
            step="any"
            required
            value={issueForm.issueQty}
            onChange={(e) => setIssueForm({ ...issueForm, issueQty: e.target.value })}
            placeholder="Issue Qty"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          />

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer"
          >
            <Send size={12} /> Issue to Job
          </button>
        </form>
      ) : (
        <form onSubmit={handleConsume} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
          <select
            required
            value={consumeForm.jobId}
            onChange={(e) => {
              const j = jobs.find((x) => String(x.jobId) === e.target.value);
              setConsumeForm({
                ...consumeForm,
                jobId: e.target.value,
                jobNumber: j?.jobNumber || '',
              });
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          >
            <option value="">Select Job *</option>
            {jobs.map((j) => (
              <option key={j.jobId} value={j.jobId}>{j.jobNumber}</option>
            ))}
          </select>

          <select
            required
            value={consumeForm.materialId}
            onChange={(e) => setConsumeForm({ ...consumeForm, materialId: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          >
            <option value="">Select Material *</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>

          <input
            type="number"
            min="0"
            step="any"
            value={consumeForm.consumedQty}
            onChange={(e) => setConsumeForm({ ...consumeForm, consumedQty: e.target.value })}
            placeholder="Consumed Qty"
            title="Consumed Qty"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          />

          <input
            type="number"
            min="0"
            step="any"
            value={consumeForm.unusedQty}
            onChange={(e) => setConsumeForm({ ...consumeForm, unusedQty: e.target.value })}
            placeholder="Unused Qty"
            title="Unused Qty"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          />

          <input
            type="number"
            min="0"
            step="any"
            value={consumeForm.scrapQty}
            onChange={(e) => setConsumeForm({ ...consumeForm, scrapQty: e.target.value })}
            placeholder="Scrap Qty"
            title="Scrap Qty"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300"
          />

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
          >
            <ClipboardCheck size={12} /> Save Consumption
          </button>
        </form>
      )}
    </div>
  );
}
