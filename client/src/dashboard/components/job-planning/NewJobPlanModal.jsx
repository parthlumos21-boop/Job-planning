import React, { useState, useEffect, useMemo } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import api from '../../../services/api';
import { getProjectName, getJobName, getFormattedJobNo, getJobPlanningMeta } from './jobPlanningUtils';

export default function NewJobPlanModal({ isOpen, onClose, jobs = [], initialJob = null, onSaved }) {
  const [selectedJobId, setSelectedJobId] = useState('');
  const [form, setForm] = useState({
    projectName: '',
    jobNo: '',
    jobDescription: '',
    plannedStartDate: '',
    plannedEndDate: '',
    assignedEmployee: '',
    priority: 'Normal',
    estimatedDuration: '',
    remarks: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const projectNames = useMemo(() => {
    const set = new Set();
    jobs.forEach((j) => set.add(getProjectName(j)));
    return Array.from(set);
  }, [jobs]);

  const applyJobToForm = (job) => {
    if (!job) return;
    const meta = getJobPlanningMeta(job);
    setSelectedJobId(String(job.id));
    setForm({
      projectName: meta.projectName,
      jobNo: meta.jobNo,
      jobDescription: meta.description === '—' ? '' : meta.description,
      plannedStartDate: meta.plannedStartDate === '—' ? '' : meta.plannedStartDate,
      plannedEndDate: meta.plannedEndDate === '—' ? '' : meta.plannedEndDate,
      assignedEmployee: meta.assignedEmployee === 'Not Assigned' ? '' : meta.assignedEmployee,
      priority: meta.priority || 'Normal',
      estimatedDuration: meta.estimatedDuration === '—' ? '' : meta.estimatedDuration,
      remarks: meta.remarks === '—' ? '' : meta.remarks
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialJob) {
      applyJobToForm(initialJob);
    } else if (jobs.length > 0) {
      applyJobToForm(jobs[0]);
    } else {
      setSelectedJobId('');
    }
  }, [isOpen, initialJob, jobs]);

  if (!isOpen) return null;

  const selectedJob = jobs.find((j) => String(j.id) === String(selectedJobId));
  const filteredJobs = form.projectName
    ? jobs.filter((j) => getProjectName(j) === form.projectName)
    : jobs;

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selectedJob) {
      setError('Please select an existing job.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const dept = selectedJob.currentDepartment || selectedJob.targetDepartment || 'marketing';
      const updates = [
        ['plannedStartDate', form.plannedStartDate],
        ['plannedEndDate', form.plannedEndDate],
        ['estimatedDuration', form.estimatedDuration],
        ['jobDescription', form.jobDescription],
        ['remarks', form.remarks]
      ];
      for (const [field, value] of updates) {
        if (value !== undefined) {
          await api.patch(`/jobs/${selectedJob.id}/field`, {
            department: dept,
            field,
            value
          });
        }
      }
      if (form.priority) {
        await api.patch(`/jobs/${selectedJob.id}/field`, {
          department: 'marketing',
          field: 'priority',
          value: form.priority
        });
      }
      if (form.assignedEmployee) {
        await api.patch(`/jobs/${selectedJob.id}/field`, {
          department: 'marketing',
          field: 'responsibleEnggName',
          value: form.assignedEmployee
        });
      }
      if (onSaved) await onSaved();
      onClose();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save job plan.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'mt-1 w-full h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-800 focus:border-[#C8102E] focus:outline-none';
  const labelCls = 'block text-[11px] font-semibold text-slate-600';

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            {initialJob ? 'Edit Job Plan' : 'New Job Plan'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* Project & Job Details */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Project &amp; Job Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Project Name</label>
                <select
                  value={form.projectName}
                  onChange={(e) => {
                    const nextProj = e.target.value;
                    const firstMatch = jobs.find((j) => getProjectName(j) === nextProj);
                    if (firstMatch) applyJobToForm(firstMatch);
                    else setForm((p) => ({ ...p, projectName: nextProj }));
                  }}
                  className={inputCls}
                >
                  <option value="">All Projects</option>
                  {projectNames.map((pn) => (
                    <option key={pn} value={pn}>{pn}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelCls}>Existing Job Name</label>
                <select
                  value={selectedJobId}
                  onChange={(e) => {
                    const found = jobs.find((j) => String(j.id) === e.target.value);
                    if (found) applyJobToForm(found);
                  }}
                  className={inputCls}
                >
                  <option value="">Select a job...</option>
                  {filteredJobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {getJobName(j)} ({getFormattedJobNo(j)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelCls}>Job Number</label>
                <input
                  type="text"
                  readOnly
                  value={form.jobNo}
                  className={`${inputCls} bg-slate-100 font-mono font-bold text-[#C8102E] cursor-not-allowed`}
                />
              </div>

              <div>
                <label className={labelCls}>Job Description</label>
                <input
                  type="text"
                  value={form.jobDescription}
                  onChange={(e) => setForm((p) => ({ ...p, jobDescription: e.target.value }))}
                  placeholder="Scope or panel description"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* Planning Details */}
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Planning Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Planned Start Date</label>
                <input
                  type="date"
                  value={form.plannedStartDate}
                  onChange={(e) => setForm((p) => ({ ...p, plannedStartDate: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Planned End Date</label>
                <input
                  type="text"
                  value={form.plannedEndDate}
                  onChange={(e) => setForm((p) => ({ ...p, plannedEndDate: e.target.value }))}
                  placeholder="YYYY-MM-DD or Week"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Assigned Employee / Department</label>
                <input
                  type="text"
                  value={form.assignedEmployee}
                  onChange={(e) => setForm((p) => ({ ...p, assignedEmployee: e.target.value }))}
                  placeholder="Engineer name"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  className={inputCls}
                >
                  <option value="Normal">Normal</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className={labelCls}>Estimated Duration</label>
                <input
                  type="text"
                  value={form.estimatedDuration}
                  onChange={(e) => setForm((p) => ({ ...p, estimatedDuration: e.target.value }))}
                  placeholder="e.g. 5 days or 16 hrs"
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Remarks</label>
                <input
                  type="text"
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  placeholder="Planning notes..."
                  className={inputCls}
                />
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
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
