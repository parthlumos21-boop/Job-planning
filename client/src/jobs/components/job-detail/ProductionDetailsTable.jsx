import { useState } from 'react';
import { Pencil, Check, X } from 'lucide-react';
import api from '../../../services/api';
import { formatDateDMY } from '../../../utils/dateFormat';

const PROCESS_ROWS = [
  { key: 'design', label: 'Design', statusKey: 'design', deptMatch: ['design', 'electrical'] },
  { key: 'mechanical', label: 'Mechanical', statusKey: 'mechanical', deptMatch: ['mechanical'] },
  { key: 'production', label: 'Production', statusKey: 'production', deptMatch: ['production'] },
  { key: 'qc', label: 'Testing', statusKey: 'qc', deptMatch: ['qc', 'testing', 'production'] },
  { key: 'dispatch', label: 'Dispatch', statusKey: 'dispatch', deptMatch: ['dispatch', 'production'] },
];

const STATUS_OPTIONS = [
  { value: 'not_started', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'paused', label: 'On Hold' },
  { value: 'completed', label: 'Completed' },
];

function getStatusBadge(raw) {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed' || s === 'done' || s === 'dispatched') {
    return { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (s === 'in_progress' || s === 'active') {
    return { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border-blue-200' };
  }
  if (s.includes('hold') || s === 'paused') {
    return { label: 'On Hold', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
  }
  return { label: 'Pending', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
}

function getAssignedLabel(job, statusKey) {
  const engs = job?.engineers?.[statusKey];
  if (Array.isArray(engs) && engs.filter(Boolean).length > 0) {
    return engs.filter(Boolean).join(', ');
  }
  if (typeof engs === 'string' && engs.trim()) return engs.trim();
  if (statusKey === 'design' && job?.responsibleEnggName) return job.responsibleEnggName;
  return '—';
}

export default function ProductionDetailsTable({
  job,
  isAdmin = false,
  userDepartments = [],
  onJobUpdated,
}) {
  const [editingKey, setEditingKey] = useState(null);
  const [statusVal, setStatusVal] = useState('not_started');
  const [remarksVal, setRemarksVal] = useState('');
  const [saving, setSaving] = useState(false);

  const normalizedUserDepts = (Array.isArray(userDepartments) ? userDepartments : [])
    .map((d) => String(d || '').toLowerCase().trim())
    .filter(Boolean);

  const canEditRow = (row) => {
    if (isAdmin) return true;
    return normalizedUserDepts.some((ud) => row.deptMatch.some((m) => ud.includes(m)));
  };

  const startEdit = (row) => {
    const currentRaw = String(job?.departmentStatus?.[row.statusKey] || 'not_started').toLowerCase();
    const mapped = STATUS_OPTIONS.some((o) => o.value === currentRaw) ? currentRaw : 'not_started';
    setEditingKey(row.key);
    setStatusVal(mapped);
    setRemarksVal(String(job?.departmentRemarks?.[row.statusKey] || ''));
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setRemarksVal('');
  };

  const saveEdit = async (row) => {
    const jobId = job?.id ?? job?._id;
    if (!jobId) return;
    try {
      setSaving(true);
      const res = await api.patch(`/jobs/${jobId}/status`, {
        department: row.statusKey,
        status: statusVal,
        remarks: remarksVal.trim(),
      });
      if (res?.data && onJobUpdated) {
        onJobUpdated(res.data?.job || res.data);
      }
      setEditingKey(null);
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to update department status.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white truncate">Production Details</h3>
        <span className="text-[11px] text-white/85 shrink-0 hidden sm:inline">
          Design · Mechanical · Production · Testing · Dispatch
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10.5px]">
              <th className="py-2.5 px-3 whitespace-nowrap">Process</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Assigned To</th>
              <th className="py-2.5 px-3 whitespace-nowrap">Start Date</th>
              <th className="py-2.5 px-3 whitespace-nowrap">End Date</th>
              <th className="py-2.5 px-3">Remarks</th>
              <th className="py-2.5 px-3 text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {PROCESS_ROWS.map((row) => {
              const rawStatus = job?.departmentStatus?.[row.statusKey];
              const badge = getStatusBadge(rawStatus);
              const sched = job?.schedulesByDept?.[row.statusKey] || null;
              const startDate = formatDateDMY(sched?.planned_start_date || sched?.actual_start_date, '—');
              const endDate = formatDateDMY(sched?.actual_completion_date || sched?.approved_target_date || sched?.original_target_date, '—');
              const assigned = getAssignedLabel(job, row.statusKey);
              const remarks = String(job?.departmentRemarks?.[row.statusKey] || sched?.remarks || '').trim() || '—';
              const isEditing = editingKey === row.key;
              const editable = canEditRow(row);

              return (
                <tr key={row.key} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {isEditing ? (
                      <select
                        value={statusVal}
                        onChange={(e) => setStatusVal(e.target.value)}
                        className="h-7 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
                      >
                        {STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 max-w-[140px] truncate" title={assigned}>
                    {assigned}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                    {startDate}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                    {endDate}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 min-w-[120px] max-w-[200px]">
                    {isEditing ? (
                      <input
                        type="text"
                        value={remarksVal}
                        onChange={(e) => setRemarksVal(e.target.value)}
                        placeholder="Add remarks..."
                        className="w-full h-7 px-2 rounded border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
                      />
                    ) : (
                      <span className="truncate block" title={remarks}>{remarks}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    {isEditing ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => saveEdit(row)}
                          disabled={saving}
                          title="Save"
                          className="p-1 rounded bg-[#C8102E] hover:bg-[#9E0B22] text-white cursor-pointer disabled:opacity-60"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          disabled={saving}
                          title="Cancel"
                          className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : editable ? (
                      <button
                        type="button"
                        onClick={() => startEdit(row)}
                        title={`Edit ${row.label}`}
                        className="p-1 rounded border border-slate-200 hover:border-[#C8102E] text-slate-500 hover:text-[#C8102E] bg-white cursor-pointer"
                      >
                        <Pencil size={12} />
                      </button>
                    ) : (
                      <span className="text-[10.5px] text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
