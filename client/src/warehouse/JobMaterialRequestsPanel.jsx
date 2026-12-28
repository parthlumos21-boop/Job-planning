import { useEffect, useState } from 'react';
import { Plus, CheckCircle2, Send, X, Trash2 } from 'lucide-react';
import api from '../services/api';
import { warehouseApi } from '../services/warehouseApi';

const STATUS_CLS = {
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  APPROVED: 'bg-blue-50 text-blue-700 border-blue-200',
  PARTIALLY_ISSUED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ISSUED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-[#C8102E] border-rose-200',
};

export default function JobMaterialRequestsPanel({
  requests = [],
  warehouses = [],
  materials = [],
  isAdmin = false,
  onRefresh,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [jobQuery, setJobQuery] = useState('');
  const [jobResults, setJobResults] = useState([]);
  const [form, setForm] = useState({
    jobId: null,
    jobNumber: '',
    projectName: '',
    customerName: '',
    department: 'Production',
    warehouseId: warehouses[0]?.id || '',
    materialId: materials[0]?.id || '',
    requiredQty: 1,
  });
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [departments, setDepartments] = useState([]);

  useEffect(() => {
    api
      .get('/departments')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : (res.data?.departments || []);
        const names = list.map((d) => d?.name || d?.label || d).filter(Boolean);
        if (names.length > 0) setDepartments(names);
      })
      .catch(() => {});
  }, []);

  const handleJobSearch = async (q) => {
    setJobQuery(q);
    try {
      const list = await warehouseApi.lookupJobs(q);
      setJobResults(list);
    } catch {
      setJobResults([]);
    }
  };

  const openModal = () => {
    setError('');
    setForm({
      jobId: null,
      jobNumber: '',
      projectName: '',
      customerName: '',
      department: 'Production',
      warehouseId: warehouses[0]?.id || '',
      materialId: materials[0]?.id || '',
      requiredQty: 1,
    });
    handleJobSearch('');
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await warehouseApi.createRequest({
        jobId: form.jobId,
        jobNumber: form.jobNumber,
        projectName: form.projectName,
        customerName: form.customerName,
        department: form.department,
        warehouseId: Number(form.warehouseId),
        items: [{ materialId: Number(form.materialId), requiredQty: Number(form.requiredQty) }],
      });
      setModalOpen(false);
      onRefresh?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to create material request.');
    }
  };

  const handleApprove = async (id) => {
    setBusyId(id);
    try {
      await warehouseApi.approveRequest(id);
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Approval failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueAll = async (req) => {
    setBusyId(req.id);
    try {
      const items = (req.items || [])
        .filter((i) => Number(i.remainingQty) > 0)
        .map((i) => ({ materialId: i.materialId, issueQty: Number(i.remainingQty) }));
      await warehouseApi.issueRequest(req.id, { items });
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Issue failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (req) => {
    if (!window.confirm(`Delete material request ${req.requestNumber}?`)) return;
    setBusyId(req.id);
    try {
      await warehouseApi.deleteRequest(req.id);
      onRefresh?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Job Planning Material Requests &amp; Allocations
          </h2>
          <p className="text-[11px] text-slate-500">
            Job-wise material requests from Production, Design &amp; Engineering departments
          </p>
        </div>
        <button
          type="button"
          onClick={openModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-xs font-semibold cursor-pointer"
        >
          <Plus size={14} /> New Material Request
        </button>
      </div>

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Job / Project</th>
              <th className="py-2 px-2">Customer</th>
              <th className="py-2 px-2">Dept</th>
              <th className="py-2 px-2">Material</th>
              <th className="py-2 px-2 text-right">Req / Avail</th>
              <th className="py-2 px-2 text-right">Issued / Rem</th>
              <th className="py-2 px-2">Warehouse</th>
              <th className="py-2 px-2">By / Approved</th>
              <th className="py-2 pl-2 text-right">Status &amp; Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {requests.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-6 text-center text-slate-400">
                  No job material requests yet.
                </td>
              </tr>
            ) : (
              requests.map((r) => {
                const item = (r.items || [])[0] || {};
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-2">
                      <div className="font-bold text-slate-900">{r.jobNumber}</div>
                      <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                        {r.projectName || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-700 truncate max-w-[120px]">
                      {r.customerName || '—'}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600">{r.department}</td>
                    <td className="py-2.5 px-2 font-medium text-slate-900 truncate max-w-[160px]">
                      {item.materialName || '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <span className="font-bold">{item.requiredQty ?? 0}</span>
                      <span className="text-slate-400"> / {item.availableQtySnapshot ?? 0}</span>
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <span className="text-emerald-700 font-semibold">{item.issuedQty ?? 0}</span>
                      <span className="text-slate-400"> / {item.remainingQty ?? 0}</span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-700">{r.warehouseName}</td>
                    <td className="py-2.5 px-2">
                      <div className="text-slate-700">{r.requestedByName || '—'}</div>
                      <div className="text-[10px] text-slate-400">
                        {r.approvedByName ? `App: ${r.approvedByName}` : 'Pending approval'}
                      </div>
                    </td>
                    <td className="py-2.5 pl-2 text-right space-x-1.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          STATUS_CLS[r.status] || STATUS_CLS.PENDING
                        }`}
                      >
                        {r.status}
                      </span>
                      {isAdmin && r.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleApprove(r.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          <CheckCircle2 size={10} /> Approve
                        </button>
                      )}
                      {(r.status === 'APPROVED' || r.status === 'PARTIALLY_ISSUED') && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleIssueAll(r)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          <Send size={10} /> Issue
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => handleDelete(r)}
                          title="Delete Request"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#C8102E] text-[10px] font-semibold cursor-pointer"
                        >
                          <Trash2 size={10} /> Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900">New Job Material Request</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-3 text-xs">
              {error && <div className="p-2 rounded bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Search Existing Job</label>
                <input
                  type="text"
                  value={jobQuery}
                  onChange={(e) => handleJobSearch(e.target.value)}
                  placeholder="Type Job No, Project or Customer..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
                {jobResults.length > 0 && (
                  <select
                    className="w-full mt-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
                    value={form.jobId || ''}
                    onChange={(e) => {
                      const chosen = jobResults.find((j) => String(j.jobId) === e.target.value);
                      if (chosen) {
                        setForm((prev) => ({
                          ...prev,
                          jobId: chosen.jobId,
                          jobNumber: chosen.jobNumber,
                          projectName: chosen.projectName,
                          customerName: chosen.customerName,
                        }));
                      }
                    }}
                  >
                    <option value="">-- Select from Job Register --</option>
                    {jobResults.map((j) => (
                      <option key={j.jobId} value={j.jobId}>
                        {j.jobNumber} — {j.projectName} ({j.customerName})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Job Number *</label>
                  <input
                    required
                    value={form.jobNumber}
                    onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department *</label>
                  <select
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  >
                    {(departments.length > 0
                      ? departments
                      : ['Production', 'Design- Electrical', 'Design- Mechanical', 'QC', 'Dispatch']
                    ).map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Project Name</label>
                  <input
                    value={form.projectName}
                    onChange={(e) => setForm({ ...form, projectName: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Customer Name</label>
                  <input
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Warehouse *</label>
                  <select
                    required
                    value={form.warehouseId}
                    onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Required Qty *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={form.requiredQty}
                    onChange={(e) => setForm({ ...form, requiredQty: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Material *</label>
                  <select
                    required
                    value={form.materialId}
                    onChange={(e) => setForm({ ...form, materialId: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                  >
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.sku})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
