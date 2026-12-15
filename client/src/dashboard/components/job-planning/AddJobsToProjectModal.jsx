import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  X, Save, Loader2, Plus, Briefcase, History,
  Search, AlertTriangle, Trash2, CheckCircle2, Edit3
} from 'lucide-react';
import api from '../../../services/api';
import SearchableCreatableSelect from '../../../components/common/SearchableCreatableSelect';
import SearchableUserSelect from '../../../jobs/SearchableUserSelect';
import useMasterOptions, { clearMasterOptionsCache } from '../../../hooks/useMasterOptions';
import { getProjectName } from './jobPlanningUtils';
import JobHistoryCards from './JobHistoryCards';

let rowCounter = 1;
function createBlankRow() {
  rowCounter += 1;
  return {
    rowId: `row-${Date.now()}-${rowCounter}`,
    jobNo: '',
    panelName: '',
    qty: '1',
    status: 'unsaved', // 'unsaved' | 'saving' | 'saved' | 'error'
    error: '',
    savedJobIds: [],
    savedJobNos: [],
    reservationId: null,
    autoAssigned: false
  };
}

function parseJobNumbers(raw) {
  return String(raw || '')
    .split(/[\n,]+/)
    .map((s) => s.replace(/#/g, '').trim())
    .filter(Boolean);
}

function deduplicateHistoryJobs(list = []) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = String(item.jobNo || item.id || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function formatDateShort(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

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

function getStatusBadgeClass(status = '', category = '') {
  const s = String(status).toLowerCase();
  if (category === 'dispatched' || s.includes('dispatch') || s.includes('completed')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s.includes('progress') || s.includes('active')) {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export default function AddJobsToProjectModal({
  isOpen,
  onClose,
  projectName = '',
  existingJobs = [],
  onSaved
}) {
  const [rows, setRows] = useState([createBlankRow()]);
  const [shared, setShared] = useState({
    typeOfIndustries: '',
    clientName: '',
    typeOfPanel: '',
    priority: 'normal',
    responsibleEnggName: '',
    assignedEngineerId: ''
  });
  const [toast, setToast] = useState('');
  const [defaultsError, setDefaultsError] = useState('');
  const [editingDefaults, setEditingDefaults] = useState(false);
  const [userAllocation, setUserAllocation] = useState(null);
  const [reservingRowId, setReservingRowId] = useState(null);

  // Previously Added Jobs state (fetched from PostgreSQL)
  const [historyJobs, setHistoryJobs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historySearch, setHistorySearch] = useState('');

  // Track which modal open session we initialized so parent refreshes never wipe unsaved rows
  const sessionKeyRef = useRef('');
  const toastTimerRef = useRef(null);

  const {
    panels: PANEL_NAME_OPTIONS,
    industries: INDUSTRY_OPTIONS,
    customers: CUSTOMER_NAME_OPTIONS,
    panelTypes: PANEL_TYPE_OPTIONS
  } = useMasterOptions();

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fetchProjectHistory = useCallback(async (targetProject) => {
    if (!targetProject) {
      setHistoryJobs([]);
      return;
    }
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const encoded = encodeURIComponent(targetProject.trim());
      const res = await api.get(`/jobs/projects/${encoded}/history`);
      const list = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
      setHistoryJobs(deduplicateHistoryJobs(list));
    } catch (err) {
      setHistoryError(err.response?.data?.detail || 'Failed to load previously added jobs.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const reserveNumberForRow = useCallback(async (rowId, allocationId = null, targetProject = '') => {
    setReservingRowId(rowId);
    try {
      const res = await api.post('/job-numbers/reserve', {
        allocationId: allocationId || undefined,
        projectName: targetProject || undefined
      });
      const r = res.data?.reservation;
      if (r?.jobNo) {
        setRows((prev) =>
          prev.map((row) =>
            row.rowId === rowId
              ? {
                  ...row,
                  jobNo: r.jobNo,
                  reservationId: r.id,
                  autoAssigned: true,
                  error: ''
                }
              : row
          )
        );
      }
    } catch (err) {
      const msg = err.response?.data?.detail || 'Could not auto-allocate job number.';
      setRows((prev) =>
        prev.map((row) =>
          row.rowId === rowId ? { ...row, error: msg } : row
        )
      );
    } finally {
      setReservingRowId(null);
    }
  }, []);

  // Initialize state ONLY when modal opens for a project (not when existingJobs refreshes)
  useEffect(() => {
    if (!isOpen) {
      sessionKeyRef.current = '';
      return;
    }
    const key = `${isOpen}:${(projectName || '').trim().toLowerCase()}`;
    if (sessionKeyRef.current === key) return;
    sessionKeyRef.current = key;

    setToast('');
    setDefaultsError('');
    setHistorySearch('');
    const initialRow = createBlankRow();
    setRows([initialRow]);

    const sample = existingJobs.find(
      (j) => getProjectName(j).toLowerCase() === (projectName || '').trim().toLowerCase()
    );
    const nextShared = {
      typeOfIndustries: sample?.typeOfIndustries || '',
      clientName: sample?.clientName || '',
      typeOfPanel: sample?.typeOfPanel || '',
      priority: sample?.priority || 'normal',
      responsibleEnggName: sample?.responsibleEnggName || '',
      assignedEngineerId: sample?.assignedEngineerId || ''
    };
    setShared(nextShared);
    setEditingDefaults(!nextShared.typeOfIndustries || !nextShared.responsibleEnggName);

    fetchProjectHistory(projectName);

    // Check logged-in user's assigned serial range and auto-reserve first job number
    api
      .get('/job-numbers/my-allocation')
      .then((res) => {
        const allocs = res.data?.allocations || [];
        if (allocs.length > 0) {
          setUserAllocation(allocs[0]);
          reserveNumberForRow(initialRow.rowId, allocs[0].id, projectName);
        } else {
          setUserAllocation(null);
        }
      })
      .catch(() => setUserAllocation(null));
  }, [isOpen, projectName, existingJobs, fetchProjectHistory, reserveNumberForRow]);

  // Filtered Previously Added Jobs
  const filteredHistoryJobs = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyJobs;
    return historyJobs.filter(
      (j) =>
        String(j.jobNo || '').toLowerCase().includes(q) ||
        String(j.panelName || '').toLowerCase().includes(q)
    );
  }, [historyJobs, historySearch]);

  // Lookup of existing saved job numbers (this project + global) for duplicate validation
  const existingJobLookup = useMemo(() => {
    const map = new Map();
    const normProject = (projectName || '').trim().toLowerCase();

    existingJobs.forEach((j) => {
      const no = String(j.jobNo || '').trim().toLowerCase();
      if (!no) return;
      const pName = getProjectName(j);
      map.set(no, {
        jobNo: String(j.jobNo).trim(),
        projectName: pName,
        isSameProject: pName.toLowerCase() === normProject
      });
    });

    historyJobs.forEach((j) => {
      const no = String(j.jobNo || '').trim().toLowerCase();
      if (!no) return;
      map.set(no, {
        jobNo: String(j.jobNo).trim(),
        projectName: j.projectName || projectName,
        isSameProject: true
      });
    });

    return map;
  }, [existingJobs, historyJobs, projectName]);

  if (!isOpen || !projectName) return null;

  const savedCount = rows.filter((r) => r.status === 'saved').length;
  const unsavedCount = rows.filter((r) => r.status !== 'saved').length;
  const hasUnsavedInput = rows.some(
    (r) => r.status !== 'saved' && (r.jobNo.trim() !== '' || r.panelName.trim() !== '')
  );

  const updateRowField = (rowId, field, value) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              [field]: value,
              status: r.status === 'error' ? 'unsaved' : r.status,
              error: ''
            }
          : r
      )
    );
  };

  const handleAddRow = () => {
    const newRow = createBlankRow();
    setRows((prev) => [...prev, newRow]);
    if (userAllocation?.id) {
      reserveNumberForRow(newRow.rowId, userAllocation.id, projectName);
    }
  };

  const handleRemoveRow = async (rowId) => {
    const target = rows.find((r) => r.rowId === rowId);
    if (target?.reservationId && target.status !== 'saved') {
      try {
        await api.post(`/job-numbers/reservations/${target.reservationId}/release`);
      } catch {
        // non-blocking cleanup; ledger preserves unique serial safety
      }
    }
    setRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.rowId !== rowId);
    });
  };

  const handleSaveRow = async (rowId) => {
    const targetRow = rows.find((r) => r.rowId === rowId);
    if (!targetRow || targetRow.status === 'saving' || targetRow.status === 'saved') {
      return;
    }

    const nos = parseJobNumbers(targetRow.jobNo);
    if (nos.length === 0) {
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? { ...r, status: 'error', error: 'Job Number is required.' }
            : r
        )
      );
      return;
    }

    if (!targetRow.panelName.trim()) {
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? { ...r, status: 'error', error: 'Panel Name is required.' }
            : r
        )
      );
      return;
    }

    if (!shared.typeOfIndustries.trim()) {
      setDefaultsError('Industry Type is required before saving a job.');
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? { ...r, status: 'error', error: 'Select Industry Type in Project & Commercial Defaults.' }
            : r
        )
      );
      return;
    }

    if (!shared.responsibleEnggName.trim()) {
      setDefaultsError('Responsible Engineer is required before saving a job.');
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? { ...r, status: 'error', error: 'Select Responsible Engineer in Project & Commercial Defaults.' }
            : r
        )
      );
      return;
    }

    setDefaultsError('');

    // Check duplicates within this row itself
    const localSeen = new Set();
    for (const jNo of nos) {
      const k = jNo.toLowerCase();
      if (localSeen.has(k)) {
        setRows((prev) =>
          prev.map((r) =>
            r.rowId === rowId
              ? { ...r, status: 'error', error: `Duplicate Job #${jNo} entered twice in this row.` }
              : r
          )
        );
        return;
      }
      localSeen.add(k);

      // Check against existing DB jobs (this project or global)
      if (existingJobLookup.has(k)) {
        const hit = existingJobLookup.get(k);
        const msg = hit.isSameProject
          ? `Job #${jNo} already exists in ${projectName}.`
          : `Job #${jNo} already exists in project "${hit.projectName || 'Other'}".`;
        setRows((prev) =>
          prev.map((r) => (r.rowId === rowId ? { ...r, status: 'error', error: msg } : r))
        );
        return;
      }

      // Check against other rows already saved in this modal session
      const dupInOtherSavedRow = rows.some(
        (other) =>
          other.rowId !== rowId &&
          other.status === 'saved' &&
          other.savedJobNos.some((sNo) => sNo.toLowerCase() === k)
      );
      if (dupInOtherSavedRow) {
        setRows((prev) =>
          prev.map((r) =>
            r.rowId === rowId
              ? { ...r, status: 'error', error: `Job #${jNo} was already saved in this session.` }
              : r
          )
        );
        return;
      }
    }

    // Lock only this row while saving
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, status: 'saving', error: '' } : r))
    );

    const savedIds = [];
    const savedNos = [];
    const today = new Date().toISOString().split('T')[0];

    try {
      for (const jNo of nos) {
        const res = await api.post('/jobs', {
          jobNo: jNo,
          reservationId: targetRow.reservationId || undefined,
          panelName: targetRow.panelName.trim(),
          qty: Number(targetRow.qty || 1),
          projectName: projectName.trim(),
          typeOfIndustries: shared.typeOfIndustries.trim(),
          clientName: shared.clientName.trim(),
          typeOfPanel: shared.typeOfPanel.trim(),
          priority: shared.priority || 'normal',
          complexity: 'medium',
          responsibleEnggName: shared.responsibleEnggName.trim(),
          assignedEngineerId: shared.assignedEngineerId || undefined,
          poDate: today,
          dataGivenToDesign: today,
          date: today,
          targetDepartment: 'marketing',
          allDepartmentsData: { marketing: {} }
        });
        savedIds.push(res.data?.id ?? jNo);
        savedNos.push(jNo);
      }

      clearMasterOptionsCache();

      // Update ONLY this row to Saved — never clear or touch other unsaved rows
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? {
                ...r,
                status: 'saved',
                error: '',
                savedJobIds: savedIds,
                savedJobNos: savedNos
              }
            : r
        )
      );

      showToast(
        savedNos.length === 1
          ? `Job #${savedNos[0]} saved under ${projectName}.`
          : `${savedNos.length} jobs (${savedNos.map((n) => `#${n}`).join(', ')}) saved under ${projectName}.`
      );

      // Refresh read-only history (deduplicated) without resetting rows
      await fetchProjectHistory(projectName);

      // Notify parent to refresh tree/register WITHOUT closing modal
      if (onSaved) {
        Promise.resolve(onSaved()).catch(() => {});
      }
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.error ||
        'Failed to save job. Please try again.';
      setRows((prev) =>
        prev.map((r) =>
          r.rowId === rowId
            ? { ...r, status: 'error', error: msg }
            : r
        )
      );
    }
  };

  const handleClose = () => {
    if (hasUnsavedInput) {
      const ok = window.confirm(
        'You have unsaved job entries. Are you sure you want to close?'
      );
      if (!ok) return;
    }
    onClose();
  };

  const inputCls =
    'mt-1 w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed';
  const labelCls = 'block text-[11px] font-semibold text-slate-600';

  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase size={16} className="text-[#C8102E] shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Add Job(s) to Project: {projectName}
            </h2>
            {savedCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                {savedCount} saved
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Success Toast Banner */}
        {toast && (
          <div className="mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast('')}
              className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {/* 1. Compact Auto-Filled Project Details Strip (+ Edit Defaults toggle) */}
          <section className={`rounded-lg bg-slate-50/80 border p-3 space-y-2.5 ${
            defaultsError ? 'border-rose-300' : 'border-slate-200'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700 min-w-0">
                <span className="font-bold text-slate-900">Project Details</span>
                <span className="text-slate-400 mx-1.5">&bull;</span>
                <span className="font-semibold text-slate-800">{projectName}</span>
                {shared.clientName && (
                  <span className="text-slate-500"> &bull; Client: {shared.clientName}</span>
                )}
                {shared.responsibleEnggName && (
                  <span className="text-slate-500"> &bull; Engg: {shared.responsibleEnggName}</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEditingDefaults((prev) => !prev)}
                className="h-6 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Edit3 size={11} />
                <span>{editingDefaults ? 'Done' : 'Edit Defaults'}</span>
              </button>
            </div>

            {!editingDefaults && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                <span>Industry: <strong className="text-slate-700">{shared.typeOfIndustries || '-'}</strong></span>
                <span>Panel Type: <strong className="text-slate-700">{shared.typeOfPanel || '-'}</strong></span>
                <span>Priority: <strong className="text-slate-700 capitalize">{shared.priority || 'normal'}</strong></span>
              </div>
            )}

            {defaultsError && (
              <div className="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-center gap-1.5">
                <AlertTriangle size={12} className="shrink-0" />
                <span>{defaultsError}</span>
              </div>
            )}

            {editingDefaults && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
                <div>
                  <label className={labelCls}>
                    Industry Type <span className="text-rose-500">*</span>
                  </label>
                  <SearchableCreatableSelect
                    value={shared.typeOfIndustries}
                    onChange={(val) => {
                      setDefaultsError('');
                      setShared((p) => ({ ...p, typeOfIndustries: val }));
                    }}
                    options={INDUSTRY_OPTIONS}
                    placeholder="Select or type industry type..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Customer Name (Client)</label>
                  <SearchableCreatableSelect
                    value={shared.clientName}
                    onChange={(val) => setShared((p) => ({ ...p, clientName: val }))}
                    options={CUSTOMER_NAME_OPTIONS}
                    placeholder="Select or enter customer name..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Panel Type</label>
                  <SearchableCreatableSelect
                    value={shared.typeOfPanel}
                    onChange={(val) => setShared((p) => ({ ...p, typeOfPanel: val }))}
                    options={PANEL_TYPE_OPTIONS}
                    placeholder="Select or type panel type..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>Job Priority</label>
                  <select
                    value={shared.priority}
                    onChange={(e) => setShared((p) => ({ ...p, priority: e.target.value }))}
                    className={inputCls}
                  >
                    <option value="urgent">Urgent (Fast-track Rush)</option>
                    <option value="high">High Priority</option>
                    <option value="normal">Normal / Medium</option>
                    <option value="low">Low Priority</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>
                    Responsible Engineer <span className="text-rose-500">*</span>
                  </label>
                  <div className="mt-1">
                    <SearchableUserSelect
                      department="marketing"
                      value={shared.responsibleEnggName}
                      assignedId={shared.assignedEngineerId}
                      placeholder="Select Responsible Engineer..."
                      onChange={(name, uid) => {
                        setDefaultsError('');
                        setShared((p) => ({ ...p, responsibleEnggName: name, assignedEngineerId: uid }));
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 2. Job History (Read-Only Shared Cards) */}
          <section className="rounded-lg bg-slate-50/70 border border-slate-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <History size={13} className="text-[#C8102E] shrink-0" />
                <h3 className="text-xs font-bold text-slate-800">
                  Job History
                </h3>
                {!historyLoading && !historyError && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-white text-slate-600 border border-slate-200">
                    Total: {historyJobs.length}
                  </span>
                )}
              </div>
              <div className="relative w-full sm:w-48">
                <Search
                  size={12}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search job no. or panel..."
                  className="w-full h-7 pl-7 pr-2.5 rounded-md border border-slate-200 bg-white text-[11px] text-slate-700 placeholder-slate-400 focus:border-[#C8102E] focus:outline-none"
                />
              </div>
            </div>

            <div className="p-3">
              {historyLoading && historyJobs.length === 0 && (
                <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 size={14} className="animate-spin text-[#C8102E]" />
                  <span>Loading project history...</span>
                </div>
              )}

              {historyError && (
                <div className="p-2.5 rounded-md text-xs text-rose-700 bg-rose-50 border border-rose-200">
                  {historyError}
                </div>
              )}

              {!historyLoading && !historyError && (
                <JobHistoryCards
                  jobs={filteredHistoryJobs}
                  columns={2}
                  maxHeightClass="max-h-[240px]"
                />
              )}
            </div>
          </section>

          {/* 3. Add New Jobs (Independent Per-Row Save Cards) */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                Add New Jobs
              </h3>
              <span className="text-[11px] text-slate-500">
                Save each job independently using its own Save button
              </span>
            </div>

            <div className="space-y-2.5">
              {rows.map((row, idx) => {
                const isSaved = row.status === 'saved';
                const isSaving = row.status === 'saving';
                const isError = row.status === 'error';

                const cardBorder = isSaved
                  ? 'border-emerald-200 bg-emerald-50/30'
                  : isError
                    ? 'border-rose-300 bg-rose-50/20'
                    : 'border-slate-200 bg-white';

                return (
                  <div
                    key={row.rowId}
                    className={`rounded-lg border p-3 space-y-2.5 transition-colors ${cardBorder}`}
                  >
                    {/* Card Top Strip: Label + Status Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        New Job #{idx + 1}
                      </span>
                      {isSaved && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                          <CheckCircle2 size={11} />
                          Saved
                        </span>
                      )}
                      {isSaving && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 inline-flex items-center gap-1">
                          <Loader2 size={11} className="animate-spin" />
                          Saving...
                        </span>
                      )}
                      {!isSaved && !isSaving && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          Unsaved
                        </span>
                      )}
                    </div>

                    {/* Independent Entry Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-4">
                        <label className={labelCls}>
                          Job Number <span className="text-rose-500">*</span>
                          {row.autoAssigned && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[9.5px] font-semibold text-slate-600 border border-slate-200">
                              Auto-assigned
                            </span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={row.jobNo}
                          disabled={isSaved || isSaving || row.autoAssigned || reservingRowId === row.rowId}
                          onChange={(e) => updateRowField(row.rowId, 'jobNo', e.target.value)}
                          placeholder={reservingRowId === row.rowId ? 'Allocating...' : 'e.g. 556 or 556, 557'}
                          className={`${inputCls} ${row.autoAssigned ? 'font-mono font-bold text-slate-800' : ''}`}
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className={labelCls}>
                          Panel Name <span className="text-rose-500">*</span>
                        </label>
                        <SearchableCreatableSelect
                          value={row.panelName}
                          disabled={isSaved || isSaving}
                          onChange={(val) => updateRowField(row.rowId, 'panelName', val)}
                          options={PANEL_NAME_OPTIONS}
                          placeholder="Select or type panel name..."
                          className={inputCls}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelCls}>Qty</label>
                        <input
                          type="number"
                          min="1"
                          value={row.qty}
                          disabled={isSaved || isSaving}
                          onChange={(e) => updateRowField(row.rowId, 'qty', e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    {/* Row-Specific Error Message */}
                    {row.error && (
                      <div className="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-center gap-1.5">
                        <AlertTriangle size={12} className="shrink-0" />
                        <span>{row.error}</span>
                      </div>
                    )}

                    {/* Bottom-Right Card Actions: Remove + Individual Save */}
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                      {!isSaved && rows.length > 1 && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleRemoveRow(row.rowId)}
                          className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Remove this row"
                        >
                          <Trash2 size={12} />
                          <span>Remove</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isSaved || isSaving}
                        onClick={() => handleSaveRow(row.rowId)}
                        title={
                          isSaved
                            ? 'Already saved'
                            : `Save this job under ${projectName}`
                        }
                        className={`h-7 px-3 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors ${
                          isSaved
                            ? 'bg-emerald-600 text-white opacity-90'
                            : 'bg-[#C8102E] hover:bg-[#9E0B22] text-white disabled:opacity-60'
                        }`}
                      >
                        {isSaving ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : isSaved ? (
                          <CheckCircle2 size={12} />
                        ) : (
                          <Save size={12} />
                        )}
                        <span>{isSaving ? 'Saving...' : isSaved ? 'Saved' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Another Job Button (Below all new entries) */}
            <button
              type="button"
              onClick={handleAddRow}
              className="w-full h-9 rounded-lg border border-dashed border-[#C8102E]/40 bg-rose-50/30 hover:bg-rose-50 text-[#C8102E] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={14} />
              <span>Add Another Job</span>
            </button>
          </section>

        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-600">
            <span className="font-semibold text-emerald-700">{savedCount} saved</span>
            <span className="mx-1.5 text-slate-300">•</span>
            <span className="font-semibold text-slate-700">{unsavedCount} unsaved</span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="h-8 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
