import React, { useEffect, useMemo, useState } from 'react';
import { X, Info, Folder, Save, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { getProjectName } from '../../dashboard/components/job-planning/jobPlanningUtils';

const PRIORITY_OPTIONS = ['Not Assigned', 'Priority 1', 'Priority 2'];
const BASIS_OPTIONS = ['As per Plan', 'As per Prompt'];

function readJobPriority(job) {
  const designFields = job?.fields?.design || {};
  const designAll = job?.allDepartmentsData?.design || {};
  const rawPriority = String(
    designFields.electricalDesignPriority ??
      designAll.electricalDesignPriority ??
      'Not Assigned'
  ).trim();
  const priority = PRIORITY_OPTIONS.includes(rawPriority) ? rawPriority : 'Not Assigned';

  const rawBasis = String(
    designFields.electricalDesignPriorityBasis ??
      designAll.electricalDesignPriorityBasis ??
      ''
  ).trim();
  const basis =
    priority === 'Not Assigned'
      ? ''
      : BASIS_OPTIONS.includes(rawBasis)
        ? rawBasis
        : 'As per Plan';

  return { priority, basis };
}

export default function ElectricalDesignPriorityModal({
  isOpen,
  onClose,
  projects = [],
  jobs = [],
  initialProjectName = '',
  onSaved,
}) {
  const [selectedProjectName, setSelectedProjectName] = useState('');
  const [selectedJobIds, setSelectedJobIds] = useState(() => new Set());
  const [draftByJobId, setDraftByJobId] = useState({});
  const [initialByJobId, setInitialByJobId] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  // Build normalized dynamic project list (including any project from jobs not in projects array)
  const projectList = useMemo(() => {
    const map = new Map();
    (Array.isArray(projects) ? projects : []).forEach((p) => {
      const name = String(p?.name || p?.projectName || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { key, name, count: 0 });
    });
    (Array.isArray(jobs) ? jobs : []).forEach((j) => {
      const name = String(getProjectName(j) || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { key, name, count: 0 });
      map.get(key).count += 1;
    });
    return Array.from(map.values());
  }, [projects, jobs]);

  // Hydrate drafts from latest persisted jobs whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const initial = {};
    (Array.isArray(jobs) ? jobs : []).forEach((j) => {
      const id = j?.id ?? j?.externalId;
      if (id === undefined || id === null) return;
      initial[String(id)] = readJobPriority(j);
    });
    setInitialByJobId(initial);
    setDraftByJobId(initial);
    setSelectedJobIds(new Set());
    setError('');
    setSuccessMsg('');
    setSelectedProjectName((prev) => {
      if (initialProjectName) {
        const match = projectList.find(
          (p) => p.name.toLowerCase() === String(initialProjectName).trim().toLowerCase()
        );
        if (match) return match.name;
      }
      if (prev && projectList.some((p) => p.name === prev)) return prev;
      return projectList[0]?.name || '';
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const activeJobs = useMemo(() => {
    if (!selectedProjectName) return [];
    const targetKey = selectedProjectName.trim().toLowerCase();
    return (Array.isArray(jobs) ? jobs : []).filter(
      (j) => String(getProjectName(j) || '').trim().toLowerCase() === targetKey
    );
  }, [jobs, selectedProjectName]);

  const updateJobDraft = (jobId, patch) => {
    const key = String(jobId);
    setDraftByJobId((prev) => {
      const curr = prev[key] || { priority: 'Not Assigned', basis: '' };
      const nextPriority = patch.priority !== undefined ? patch.priority : curr.priority;
      let nextBasis = patch.basis !== undefined ? patch.basis : curr.basis;
      if (nextPriority === 'Not Assigned') {
        nextBasis = '';
      } else if (!BASIS_OPTIONS.includes(nextBasis)) {
        nextBasis = 'As per Plan';
      }
      return {
        ...prev,
        [key]: { priority: nextPriority, basis: nextBasis },
      };
    });
    setSuccessMsg('');
  };

  const toggleJobSelect = (jobId) => {
    const key = String(jobId);
    setSelectedJobIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const allVisibleSelected =
    activeJobs.length > 0 &&
    activeJobs.every((j) => selectedJobIds.has(String(j.id ?? j.externalId)));

  const toggleSelectAllVisible = () => {
    setSelectedJobIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        activeJobs.forEach((j) => next.delete(String(j.id ?? j.externalId)));
      } else {
        activeJobs.forEach((j) => next.add(String(j.id ?? j.externalId)));
      }
      return next;
    });
  };

  // Summary counts across selected jobs (or all jobs in active project when none selected)
  const summaryStats = useMemo(() => {
    const ids =
      selectedJobIds.size > 0
        ? Array.from(selectedJobIds)
        : activeJobs.map((j) => String(j.id ?? j.externalId));
    let p1 = 0;
    let p2 = 0;
    ids.forEach((id) => {
      const entry = draftByJobId[id];
      if (entry?.priority === 'Priority 1') p1 += 1;
      if (entry?.priority === 'Priority 2') p2 += 1;
    });
    return {
      selectedCount: selectedJobIds.size,
      p1,
      p2,
    };
  }, [selectedJobIds, activeJobs, draftByJobId]);

  const modifiedJobIds = useMemo(() => {
    return Object.keys(draftByJobId).filter((id) => {
      const d = draftByJobId[id] || { priority: 'Not Assigned', basis: '' };
      const init = initialByJobId[id] || { priority: 'Not Assigned', basis: '' };
      return d.priority !== init.priority || d.basis !== init.basis;
    });
  }, [draftByJobId, initialByJobId]);

  const handleSave = async () => {
    if (modifiedJobIds.length === 0) {
      setSuccessMsg('No priority changes to save.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const updatedMap = {};
      for (const idStr of modifiedJobIds) {
        const jobObj = (Array.isArray(jobs) ? jobs : []).find(
          (j) => String(j.id ?? j.externalId) === idStr
        );
        if (!jobObj) continue;
        const draft = draftByJobId[idStr];
        const nextDesignFields = {
          ...(jobObj.fields?.design || {}),
          electricalDesignPriority: draft.priority,
          electricalDesignPriorityBasis: draft.priority === 'Not Assigned' ? '' : draft.basis,
        };
        const nextDesignAll = {
          ...(jobObj.allDepartmentsData?.design || {}),
          electricalDesignPriority: draft.priority,
          electricalDesignPriorityBasis: draft.priority === 'Not Assigned' ? '' : draft.basis,
        };
        await api.patch(`/jobs/${idStr}/field`, {
          department: 'design',
          field: 'electricalDesignPriority',
          value: draft.priority,
        });
        const res = await api.patch(`/jobs/${idStr}/field`, {
          department: 'design',
          field: 'electricalDesignPriorityBasis',
          value: draft.priority === 'Not Assigned' ? '' : draft.basis,
        });
        updatedMap[idStr] = res.data?.job || {
          ...jobObj,
          fields: { ...(jobObj.fields || {}), design: nextDesignFields },
          allDepartmentsData: {
            ...(jobObj.allDepartmentsData || {}),
            design: nextDesignAll,
          },
        };
      }
      setInitialByJobId({ ...draftByJobId });
      setSuccessMsg(`Saved priorities for ${modifiedJobIds.length} job${modifiedJobIds.length === 1 ? '' : 's'}.`);
      if (onSaved) onSaved(updatedMap);
    } catch (err) {
      setError(
        err?.response?.data?.detail || 'Failed to save Electrical Design priorities. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-5"
      onClick={() => !saving && onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label="Electrical Design Priority"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <h2 className="text-base font-bold text-slate-900">
            Electrical Design Priority
          </h2>
          <button
            type="button"
            onClick={() => !saving && onClose?.()}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer transition-colors"
            aria-label="Close popup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Light Blue Info Banner */}
        <div className="px-5 pt-3.5 pb-2 shrink-0">
          <div className="rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-blue-800">
            <Info size={15} className="text-blue-600 shrink-0" />
            <span>Select the project and job to set Electrical Design Priority.</span>
          </div>
        </div>

        {/* Alerts */}
        {(error || successMsg) && (
          <div className="px-5 pb-1 shrink-0">
            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {successMsg && !error && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700 font-semibold flex items-center gap-2">
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Main 2-Panel Body */}
        <div className="flex-1 min-h-0 px-5 py-3 grid grid-cols-1 md:grid-cols-12 gap-4 overflow-y-auto">
          {/* Left Panel: Dynamic Project List */}
          <div className="md:col-span-4 lg:col-span-3 flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-slate-50/50 min-w-0">
            <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-100/70 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Projects ({projectList.length})
            </div>
            <div className="flex-1 max-h-[360px] overflow-y-auto divide-y divide-slate-100">
              {projectList.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  No projects found.
                </div>
              ) : (
                projectList.map((proj) => {
                  const isActive = proj.name === selectedProjectName;
                  return (
                    <button
                      key={proj.key}
                      type="button"
                      onClick={() => setSelectedProjectName(proj.name)}
                      className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 border-l-4 border-l-blue-600 text-blue-900'
                          : 'bg-white hover:bg-slate-50 text-slate-700 border-l-4 border-l-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Folder
                          size={14}
                          className={isActive ? 'text-blue-600 shrink-0' : 'text-slate-400 shrink-0'}
                        />
                        <span className={`text-xs truncate ${isActive ? 'font-bold' : 'font-medium'}`}>
                          {proj.name}
                        </span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {proj.count}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel: Editable Jobs Table */}
          <div className="md:col-span-8 lg:col-span-9 flex flex-col border border-slate-200 rounded-xl overflow-hidden bg-white min-w-0">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-900 truncate">
                  {selectedProjectName ? `Jobs under ${selectedProjectName}` : 'Select a Project'}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold">
                <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 tabular-nums">
                  {summaryStats.selectedCount} selected
                </span>
                <span className="px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#C8102E] tabular-nums">
                  Priority 1: {summaryStats.p1}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 tabular-nums">
                  Priority 2: {summaryStats.p2}
                </span>
              </div>
            </div>

            <div className="flex-1 max-h-[360px] overflow-auto">
              {activeJobs.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-slate-400">
                  {selectedProjectName
                    ? `No jobs found under "${selectedProjectName}".`
                    : 'Choose a project on the left to manage job priorities.'}
                </div>
              ) : (
                <table className="w-full min-w-[600px] text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                          aria-label="Select all jobs"
                        />
                      </th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Job Number</th>
                      <th className="py-2.5 px-3">Panel Name</th>
                      <th className="py-2.5 px-3 w-[165px]">Electrical Design Priority</th>
                      <th className="py-2.5 px-3 w-[155px]">Priority Basis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeJobs.map((job) => {
                      const idStr = String(job.id ?? job.externalId);
                      const isChecked = selectedJobIds.has(idStr);
                      const draft = draftByJobId[idStr] || { priority: 'Not Assigned', basis: '' };
                      const isBasisDisabled = draft.priority === 'Not Assigned';

                      return (
                        <tr
                          key={idStr}
                          className={`transition-colors ${
                            isChecked ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td className="py-2.5 px-3 text-center align-middle">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleJobSelect(idStr)}
                              className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                              aria-label={`Select job ${cleanJobNo(job.jobNo)}`}
                            />
                          </td>
                          <td className="py-2.5 px-3 align-middle font-mono font-bold text-slate-900 whitespace-nowrap">
                            {cleanJobNo(job.jobNo) || `#${idStr}`}
                          </td>
                          <td className="py-2.5 px-3 align-middle text-slate-700">
                            <span className="line-clamp-2" title={job.panelName}>
                              {job.panelName || '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 align-middle">
                            <select
                              value={draft.priority}
                              onChange={(e) => updateJobDraft(idStr, { priority: e.target.value })}
                              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                            >
                              {PRIORITY_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 align-middle">
                            <select
                              value={isBasisDisabled ? '' : draft.basis}
                              disabled={isBasisDisabled}
                              onChange={(e) => updateJobDraft(idStr, { basis: e.target.value })}
                              className={`w-full h-8 px-2 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 ${
                                isBasisDisabled
                                  ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : 'border-slate-300 bg-white text-slate-800'
                              }`}
                            >
                              {isBasisDisabled ? (
                                <option value="">—</option>
                              ) : (
                                BASIS_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))
                              )}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-medium text-slate-500">
            {modifiedJobIds.length > 0
              ? `${modifiedJobIds.length} unsaved change${modifiedJobIds.length === 1 ? '' : 's'}`
              : 'All job priorities up to date'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => !saving && onClose?.()}
              disabled={saving}
              className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="h-9 px-5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Saving...' : 'Save Priority'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
