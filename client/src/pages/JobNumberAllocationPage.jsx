import React, { useEffect, useState, useCallback } from 'react';
import {
  Hash, Plus, Edit3, Loader2, AlertTriangle,
  CheckCircle2, RefreshCw, X, History, ShieldAlert
} from 'lucide-react';
import api from '../services/api';

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function formatPreview(prefix, series, serial, padding = 2) {
  const p = String(prefix || '').trim().toUpperCase();
  const s = String(series || '').trim().toUpperCase();
  const n = Number(serial);
  if (!p || !s || !Number.isFinite(n) || n < 1) return '-';
  return `${p}/${s}/${String(Math.floor(n)).padStart(Math.max(1, Number(padding) || 2), '0')}`;
}

const RESERVATION_STATUS_CLS = {
  COMMITTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RESERVED: 'bg-amber-50 text-amber-700 border-amber-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200'
};

export default function JobNumberAllocationPage() {
  const [tab, setTab] = useState('rules'); // 'rules' | 'ledger' | 'duplicates'
  const [allocations, setAllocations] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    username: '',
    userId: '',
    prefix: 'RA101',
    seriesCode: '0406',
    startSerial: '1',
    endSerial: '10',
    serialPadding: '2',
    isActive: true
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allocRes, resvRes, dupRes, usersRes] = await Promise.allSettled([
        api.get('/job-numbers/allocations'),
        api.get('/job-numbers/reservations?limit=200'),
        api.get('/job-numbers/audit/duplicates'),
        api.get('/users')
      ]);
      if (allocRes.status === 'fulfilled') {
        setAllocations(allocRes.value.data?.allocations || []);
      } else {
        setError(allocRes.reason?.response?.data?.detail || 'Failed to load allocation rules.');
      }
      if (resvRes.status === 'fulfilled') {
        setReservations(resvRes.value.data?.reservations || []);
      }
      if (dupRes.status === 'fulfilled') {
        setDuplicates(dupRes.value.data?.duplicates || []);
      }
      if (usersRes.status === 'fulfilled') {
        const list = Array.isArray(usersRes.value.data)
          ? usersRes.value.data
          : usersRes.value.data?.users || [];
        setUsers(list);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    setEditing(null);
    setFormError('');
    setForm({
      username: '',
      userId: '',
      prefix: 'RA101',
      seriesCode: '0406',
      startSerial: '1',
      endSerial: '10',
      serialPadding: '2',
      isActive: true
    });
    setModalOpen(true);
  };

  const openEditModal = (a) => {
    setEditing(a);
    setFormError('');
    setForm({
      username: a.username || '',
      userId: a.userId ?? '',
      prefix: a.prefix || 'RA101',
      seriesCode: a.seriesCode || '0406',
      startSerial: String(a.startSerial ?? 1),
      endSerial: String(a.endSerial ?? 10),
      serialPadding: String(a.serialPadding ?? 2),
      isActive: Boolean(a.isActive)
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    const payload = {
      username: form.username.trim(),
      userId: form.userId !== '' ? Number(form.userId) : null,
      prefix: form.prefix.trim().toUpperCase(),
      seriesCode: form.seriesCode.trim().toUpperCase(),
      startSerial: Number(form.startSerial),
      endSerial: Number(form.endSerial),
      serialPadding: Number(form.serialPadding || 2),
      isActive: Boolean(form.isActive)
    };
    try {
      if (editing) {
        await api.put(`/job-numbers/allocations/${editing.id}`, payload);
        showToast(`Updated serial range for ${payload.username}.`);
      } else {
        await api.post('/job-numbers/allocations', payload);
        showToast(`Created serial range for ${payload.username}.`);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(err.response?.data?.detail || 'Failed to save allocation rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (a) => {
    try {
      await api.put(`/job-numbers/allocations/${a.id}`, { isActive: !a.isActive });
      showToast(`${a.username}'s range marked ${!a.isActive ? 'Active' : 'Inactive'}.`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update status.');
    }
  };

  const inputCls =
    'mt-1 w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none';
  const labelCls = 'block text-[11px] font-semibold text-slate-600';

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#C8102E]/10 text-[#C8102E] flex items-center justify-center shrink-0">
            <Hash size={17} strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 leading-tight">
              Job Number Serial Allocation
            </h1>
            <p className="text-xs text-slate-500">
              Configure user-wise sequential job number ranges (e.g. RA101/0406/01 – 10)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="h-8 px-3.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} />
            <span>Add Allocation Rule</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
          <span className="font-medium">{toast}</span>
        </div>
      )}

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200">
        {[
          { id: 'rules', label: `Allocation Rules (${allocations.length})`, icon: Hash },
          { id: 'ledger', label: `Reservation History (${reservations.length})`, icon: History },
          { id: 'duplicates', label: `Duplicate Audit (${duplicates.length})`, icon: ShieldAlert }
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#C8102E] text-[#C8102E]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {loading && (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          <Loader2 size={15} className="animate-spin text-[#C8102E]" />
          <span>Loading job number configuration...</span>
        </div>
      )}

      {/* Rules Tab */}
      {!loading && tab === 'rules' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="px-3.5 py-2.5">User Name</th>
                  <th className="px-3.5 py-2.5">Prefix / Series</th>
                  <th className="px-3.5 py-2.5">Serial Range</th>
                  <th className="px-3.5 py-2.5">Next Available</th>
                  <th className="px-3.5 py-2.5 text-center">Used / Reserved / Left</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {allocations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No allocation rules configured yet. Click &ldquo;Add Allocation Rule&rdquo; to assign serial ranges.
                    </td>
                  </tr>
                ) : (
                  allocations.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                        {a.username}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {a.prefix}/{a.seriesCode}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-slate-700">
                        {a.startPreview} &ndash; {a.endPreview}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-bold text-[#C8102E]">
                        {a.nextPreview || 'Exhausted'}
                      </td>
                      <td className="px-3.5 py-2.5 text-center text-[11px] text-slate-600">
                        <span className="font-semibold text-emerald-700">{a.usedCount}</span>
                        {' / '}
                        <span className="font-semibold text-amber-700">{a.reservedCount}</span>
                        {' / '}
                        <span className="font-bold text-slate-800">{a.remaining}</span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(a)}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer ${
                            a.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {a.isActive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(a)}
                          className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 size={11} />
                          <span>Edit</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Permanent Reservation Ledger Tab */}
      {!loading && tab === 'ledger' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="px-3.5 py-2.5">Job Number</th>
                  <th className="px-3.5 py-2.5">Reserved By</th>
                  <th className="px-3.5 py-2.5">Project</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Reserved At</th>
                  <th className="px-3.5 py-2.5">Committed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {reservations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No job number reservations recorded yet.
                    </td>
                  </tr>
                ) : (
                  reservations.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-slate-900">{r.jobNo}</td>
                      <td className="px-3.5 py-2.5 text-slate-700">{r.reservedByUsername}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">{r.projectName || '-'}</td>
                      <td className="px-3.5 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${RESERVATION_STATUS_CLS[r.status] || RESERVATION_STATUS_CLS.CANCELLED}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500">{formatDateTime(r.reservedAt)}</td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-500">{formatDateTime(r.committedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Duplicate Historical Audit Tab */}
      {!loading && tab === 'duplicates' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          {duplicates.length === 0 ? (
            <div className="py-6 text-center text-xs text-emerald-700 flex flex-col items-center gap-1.5">
              <CheckCircle2 size={20} className="text-emerald-600" />
              <span className="font-semibold">No duplicate historical job numbers found.</span>
              <span className="text-slate-500">Database unique index uq_jobs_job_no_lower is protecting all new entries.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {duplicates.map((d) => (
                <div key={d.normalizedJobNo} className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-amber-900">{d.normalizedJobNo}</span>
                    <span className="ml-2 text-amber-700">({d.count} records)</span>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Projects: {(d.projects || []).filter(Boolean).join(', ') || '-'}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">IDs: {(d.jobIds || []).join(', ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Allocation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {editing ? 'Edit Serial Range' : 'Add Allocation Rule'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded hover:bg-slate-200/60 text-slate-500 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 space-y-3">
              {formError && (
                <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle size={13} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className={labelCls}>User Name *</label>
                <input
                  type="text"
                  list="alloc-user-options"
                  required
                  value={form.username}
                  onChange={(e) => {
                    const val = e.target.value;
                    const match = users.find((u) => (u.username || u.name || '').toLowerCase() === val.toLowerCase());
                    setForm((p) => ({ ...p, username: val, userId: match?.id ?? '' }));
                  }}
                  placeholder="Enter or pick username..."
                  className={inputCls}
                />
                <datalist id="alloc-user-options">
                  {users.map((u) => (
                    <option key={u.id} value={u.username || u.name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Job Prefix *</label>
                  <input
                    type="text"
                    required
                    value={form.prefix}
                    onChange={(e) => setForm((p) => ({ ...p, prefix: e.target.value }))}
                    placeholder="RA101"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Project / Series Code *</label>
                  <input
                    type="text"
                    required
                    value={form.seriesCode}
                    onChange={(e) => setForm((p) => ({ ...p, seriesCode: e.target.value }))}
                    placeholder="0406"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>Start Serial *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.startSerial}
                    onChange={(e) => setForm((p) => ({ ...p, startSerial: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>End Serial *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.endSerial}
                    onChange={(e) => setForm((p) => ({ ...p, endSerial: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Digits</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={form.serialPadding}
                    onChange={(e) => setForm((p) => ({ ...p, serialPadding: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                Range Preview:{' '}
                <strong className="font-mono text-[#C8102E]">
                  {formatPreview(form.prefix, form.seriesCode, form.startSerial, form.serialPadding)}
                </strong>
                {' → '}
                <strong className="font-mono text-[#C8102E]">
                  {formatPreview(form.prefix, form.seriesCode, form.endSerial, form.serialPadding)}
                </strong>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Active allocation rule</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-8 px-3.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-8 px-4 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 size={12} className="animate-spin" />}
                  <span>{editing ? 'Update Range' : 'Create Range'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
