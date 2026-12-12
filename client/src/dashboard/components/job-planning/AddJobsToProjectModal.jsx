import React, { useState, useEffect } from 'react';
import { X, Save, Loader2, Plus, Briefcase } from 'lucide-react';
import api from '../../../services/api';
import SearchableCreatableSelect from '../../../components/common/SearchableCreatableSelect';
import SearchableUserSelect from '../../../jobs/SearchableUserSelect';
import useMasterOptions, { clearMasterOptionsCache } from '../../../hooks/useMasterOptions';
import { getProjectName } from './jobPlanningUtils';

export default function AddJobsToProjectModal({
  isOpen,
  onClose,
  projectName = '',
  existingJobs = [],
  onSaved
}) {
  const [rows, setRows] = useState([
    { jobNo: '', panelName: '', qty: '1' }
  ]);
  const [shared, setShared] = useState({
    typeOfIndustries: '',
    clientName: '',
    typeOfPanel: '',
    priority: 'normal',
    responsibleEnggName: '',
    assignedEngineerId: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const {
    panels: PANEL_NAME_OPTIONS,
    industries: INDUSTRY_OPTIONS,
    customers: CUSTOMER_NAME_OPTIONS,
    panelTypes: PANEL_TYPE_OPTIONS
  } = useMasterOptions();

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    const sample = existingJobs.find(
      (j) => getProjectName(j).toLowerCase() === (projectName || '').trim().toLowerCase()
    );
    setRows([
      { jobNo: '', panelName: sample?.panelName || '', qty: '1' }
    ]);
    setShared({
      typeOfIndustries: sample?.typeOfIndustries || '',
      clientName: sample?.clientName || '',
      typeOfPanel: sample?.typeOfPanel || '',
      priority: sample?.priority || 'normal',
      responsibleEnggName: sample?.responsibleEnggName || '',
      assignedEngineerId: sample?.assignedEngineerId || ''
    });
  }, [isOpen, projectName, existingJobs]);

  if (!isOpen || !projectName) return null;

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      { jobNo: '', panelName: prev[0]?.panelName || '', qty: '1' }
    ]);
  };

  const handleRemoveRow = (idx) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!shared.typeOfIndustries.trim()) {
      setError('Industry Type is required.');
      return;
    }
    if (!shared.responsibleEnggName.trim()) {
      setError('Responsible Engineer is required.');
      return;
    }

    const jobsToCreate = [];
    for (const row of rows) {
      const nos = String(row.jobNo || '')
        .split(/[\n,]+/)
        .map((s) => s.replace(/#/g, '').trim())
        .filter(Boolean);
      for (const jNo of nos) {
        if (!row.panelName.trim()) {
          setError(`Panel Name is required for Job #${jNo}.`);
          return;
        }
        jobsToCreate.push({
          jobNo: jNo,
          panelName: row.panelName.trim(),
          qty: Number(row.qty || 1)
        });
      }
    }

    if (jobsToCreate.length === 0) {
      setError('Please enter at least one Job Number.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const today = new Date().toISOString().split('T')[0];
      for (const item of jobsToCreate) {
        await api.post('/jobs', {
          jobNo: item.jobNo,
          panelName: item.panelName,
          qty: item.qty,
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
      }
      clearMasterOptionsCache();
      if (onSaved) await onSaved();
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || err.response?.data?.error || 'Failed to create job(s).');
    } finally {
      setSaving(false);
    }
  };

  const totalJobCount = rows.reduce(
    (sum, r) =>
      sum +
      String(r.jobNo || '')
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean).length,
    0
  );

  const inputCls =
    'mt-1 w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none';
  const labelCls = 'block text-[11px] font-semibold text-slate-600';

  return (
    <div className="fixed inset-0 z-[110] bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Briefcase size={16} className="text-[#C8102E] shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Add Job(s) to Project: {projectName}
            </h2>
            {totalJobCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#F1F5F9] text-[#C8102E]">
                {totalJobCount} job{totalJobCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 sm:p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Job Numbers List */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Job Numbers Under {projectName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Enter comma-separated Job Numbers (e.g. 555, 556, 557) or add separate rows below.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddRow}
                className="h-7 px-2.5 rounded-md border border-[#C8102E]/30 bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#C8102E] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus size={12} />
                <span>Add Row</span>
              </button>
            </div>

            <div className="space-y-2">
              {rows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-white p-2.5 rounded-md border border-slate-200">
                  <div className="sm:col-span-4">
                    <label className={labelCls}>
                      Job Number(s) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={row.jobNo}
                      onChange={(e) =>
                        setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, jobNo: e.target.value } : r)))
                      }
                      placeholder="e.g. 555 or 555, 556, 557"
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className={labelCls}>
                      Panel Name <span className="text-rose-500">*</span>
                    </label>
                    <SearchableCreatableSelect
                      required
                      value={row.panelName}
                      onChange={(val) =>
                        setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, panelName: val } : r)))
                      }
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
                      onChange={(e) =>
                        setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end pb-1">
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Remove row"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Shared Project Commercial Defaults */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Project &amp; Commercial Defaults
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>
                  Industry Type <span className="text-rose-500">*</span>
                </label>
                <SearchableCreatableSelect
                  required
                  value={shared.typeOfIndustries}
                  onChange={(val) => setShared((p) => ({ ...p, typeOfIndustries: val }))}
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
                    onChange={(name, uid) =>
                      setShared((p) => ({ ...p, responsibleEnggName: name, assignedEngineerId: uid }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-8 px-4 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              <span>{saving ? 'Creating...' : `Create ${totalJobCount || ''} Job${totalJobCount === 1 ? '' : 's'}`}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
