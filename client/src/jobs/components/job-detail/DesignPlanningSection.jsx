import { useState, useEffect, useMemo, useCallback } from 'react';
import { Pencil, Check, X, Plus, AlertTriangle, ArrowRightLeft } from 'lucide-react';
import api from '../../../services/api';
import { formatDateDMY } from '../../../utils/dateFormat';

const STANDARD_DESIGN_ACTIVITIES = [
  { taskName: 'Review Job Specifications', role: 'Design Engineer', depts: ['design', 'mechanical'], estHours: 2 },
  { taskName: 'Load Calculation', role: 'Electrical Engineer', depts: ['design'], estHours: 4 },
  { taskName: 'Single Line Diagram (SLD)', role: 'Electrical Engineer', depts: ['design'], estHours: 6 },
  { taskName: 'General Arrangement (GA) Drawing', role: 'Design Engineer', depts: ['design', 'mechanical'], estHours: 8 },
  { taskName: 'Power & Control Circuit Diagram', role: 'Electrical Engineer', depts: ['design'], estHours: 10 },
  { taskName: 'Cable & Busbar Sizing', role: 'Electrical Engineer', depts: ['design'], estHours: 4 },
  { taskName: 'Component Selection & BOM', role: 'Design Engineer', depts: ['design', 'mechanical'], estHours: 6 },
  { taskName: 'Drawing Review', role: 'Senior Engineer', depts: ['design', 'mechanical'], estHours: 3 },
  { taskName: 'Final Design Approval', role: 'Design Head', depts: ['design', 'mechanical'], estHours: 2 },
  { taskName: 'Release to Production', role: 'Authorized User', depts: ['design', 'mechanical'], estHours: 1 },
];

const STATUS_OPTIONS = [
  'Not Started',
  'In Progress',
  'Under Review',
  'Completed',
  'On Hold',
];

function getStatusBadge(status, targetDate) {
  const s = String(status || 'Not Started').toLowerCase();
  const todayStr = new Date().toISOString().slice(0, 10);
  if (s === 'completed') {
    return { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500' };
  }
  if (targetDate && String(targetDate).slice(0, 10) < todayStr) {
    return { label: 'Overdue', cls: 'bg-red-50 text-[#C8102E] border-red-200', bar: 'bg-[#C8102E]' };
  }
  if (s.includes('review')) {
    return { label: 'Under Review', cls: 'bg-amber-50 text-amber-800 border-amber-200', bar: 'bg-amber-500' };
  }
  if (s.includes('progress')) {
    return { label: 'In Progress', cls: 'bg-blue-50 text-blue-700 border-blue-200', bar: 'bg-blue-600' };
  }
  if (s.includes('hold') || s.includes('block')) {
    return { label: 'On Hold', cls: 'bg-slate-100 text-slate-600 border-slate-300', bar: 'bg-slate-400' };
  }
  return { label: 'Not Started', cls: 'bg-slate-100 text-slate-600 border-slate-200', bar: 'bg-slate-300' };
}

export default function DesignPlanningSection({
  job,
  department = 'design',
  canEdit = false,
  onOpenHandover,
  onTasksChanged,
}) {
  const jobId = job?.id ?? job?._id;
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ status: 'In Progress', progress: 50, sessionHours: '', remarks: '' });
  const [saving, setSaving] = useState(false);
  const [handoverWarning, setHandoverWarning] = useState('');

  const loadTasks = useCallback(async () => {
    if (!jobId) return;
    try {
      setLoading(true);
      const res = await api.get(`/jobs/${jobId}/workflow-state`);
      const allTasks = Array.isArray(res.data?.tasks) ? res.data.tasks : [];
      const deptTasks = allTasks.filter((t) => {
        const d = String(t?.department || '').toLowerCase();
        if (department === 'mechanical') return d.includes('mech');
        return d.includes('design') || d.includes('elect') || !d;
      });
      setTasks(deptTasks);
    } catch {
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [jobId, department]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const overallProgress = useMemo(() => {
    if (tasks.length === 0) return 0;
    const sum = tasks.reduce((acc, t) => {
      const isDone = String(t?.status || '').toLowerCase() === 'completed';
      return acc + (isDone ? 100 : Math.min(100, Math.max(0, Number(t?.progress || 0))));
    }, 0);
    return Math.round(sum / tasks.length);
  }, [tasks]);

  const mandatoryApprovalsDone = useMemo(() => {
    if (tasks.length === 0) return false;
    const approvalTasks = tasks.filter((t) =>
      /drawing review|final design approval/i.test(String(t?.taskName || ''))
    );
    if (approvalTasks.length === 0) return true;
    return approvalTasks.every((t) => String(t?.status || '').toLowerCase() === 'completed');
  }, [tasks]);

  const handleInitializePlan = async () => {
    if (!jobId || !canEdit) return;
    const templates = STANDARD_DESIGN_ACTIVITIES.filter((a) => a.depts.includes(department));
    try {
      setInitializing(true);
      await Promise.allSettled(
        templates.map((tpl) =>
          api.post(`/jobs/${jobId}/tasks`, {
            taskName: tpl.taskName,
            department,
            estimatedEffort: tpl.estHours,
            assignedUser: job?.responsibleEnggName || '',
            instructions: `Standard ${department === 'mechanical' ? 'Mechanical' : 'Electrical'} Design activity (${tpl.role})`,
          })
        )
      );
      await loadTasks();
      onTasksChanged?.();
    } catch {
      alert('Failed to initialize design plan tasks.');
    } finally {
      setInitializing(false);
    }
  };

  const startEdit = (task) => {
    setEditingId(task.id);
    setDraft({
      status: task.status || 'Not Started',
      progress: Number(task.progress || 0),
      sessionHours: '',
      remarks: task.completionRemarks || '',
    });
  };

  const saveEdit = async (task) => {
    try {
      setSaving(true);
      const nextProg = draft.status === 'Completed' ? 100 : Math.min(100, Math.max(0, Number(draft.progress || 0)));
      await api.patch(`/jobs/${jobId}/workflow/my-task`, {
        taskId: task.id,
        status: draft.status,
        progress: nextProg,
        sessionHours: draft.sessionHours ? parseFloat(draft.sessionHours) : 0,
        completionRemarks: draft.remarks.trim(),
        blockedReason: draft.status === 'On Hold' ? (draft.remarks.trim() || 'On Hold') : '',
      });
      setEditingId(null);
      setHandoverWarning('');
      await loadTasks();
      onTasksChanged?.();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to update design task.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitToProduction = () => {
    if (!mandatoryApprovalsDone) {
      setHandoverWarning('Complete "Drawing Review" and "Final Design Approval" before submitting to Production.');
      return;
    }
    setHandoverWarning('');
    onOpenHandover?.();
  };

  const deptTitle = department === 'mechanical' ? 'Mechanical Design Plan' : 'Electrical Design Plan';

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <h3 className="text-sm font-bold text-white truncate">{deptTitle}</h3>
          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/20 text-white tabular-nums shrink-0">
            {overallProgress}% Complete
          </span>
        </div>

        <button
          type="button"
          onClick={handleSubmitToProduction}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white hover:bg-red-50 text-[#C8102E] text-[11px] font-bold transition-colors cursor-pointer shrink-0"
        >
          <ArrowRightLeft size={12} />
          <span>Submit to Production</span>
        </button>
      </div>

      {/* Overall Progress Bar */}
      <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-1 min-w-[200px]">
          <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">Overall Design Progress</span>
          <div className="flex-1 max-w-xs h-2 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${overallProgress}%` }}
            />
          </div>
          <span className="text-xs font-bold text-slate-900 tabular-nums">{overallProgress}%</span>
        </div>
        <span className="text-[11px] text-slate-500 tabular-nums">
          {tasks.filter((t) => String(t.status || '').toLowerCase() === 'completed').length} / {tasks.length} tasks completed
        </span>
      </div>

      {handoverWarning && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{handoverWarning}</span>
        </div>
      )}

      <div className="p-3.5">
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">Loading design plan tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="py-8 text-center space-y-3 border border-dashed border-slate-200 rounded-lg bg-slate-50/40">
            <p className="text-xs text-slate-500">
              No {department === 'mechanical' ? 'mechanical' : 'electrical'} design plan tasks have been created for this job yet.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={handleInitializePlan}
                disabled={initializing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Plus size={14} />
                <span>{initializing ? 'Initializing...' : 'Initialize Standard Design Plan'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-2.5">Design Activity</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Assigned To</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Due Date</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Est / Act / Rem (h)</th>
                  <th className="py-2 px-2.5 whitespace-nowrap w-[108px]">Progress</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  <th className="py-2 px-2.5">Remarks</th>
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((task) => {
                  const est = Number(task.estimatedEffort || 0);
                  const act = Number(task.actualEffort || 0);
                  const rem = Math.max(0, Math.round((est - act) * 10) / 10);
                  const pct = String(task.status || '').toLowerCase() === 'completed'
                    ? 100
                    : Math.min(100, Math.max(0, Number(task.progress || 0)));
                  const st = getStatusBadge(task.status, task.targetDate);
                  const isEditing = editingId === task.id;

                  return (
                    <tr key={task.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2 px-2.5 font-semibold text-slate-800">
                        {task.taskName}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap">
                        {task.assignedUser || 'Unassigned'}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateDMY(task.targetDate, '—')}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            placeholder="+hrs"
                            value={draft.sessionHours}
                            onChange={(e) => setDraft((d) => ({ ...d, sessionHours: e.target.value }))}
                            className="w-16 h-7 px-1.5 rounded border border-slate-300 text-xs"
                          />
                        ) : (
                          <span>{est} / {act} / {rem}</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={draft.progress}
                            onChange={(e) => setDraft((d) => ({ ...d, progress: e.target.value }))}
                            className="w-14 h-7 px-1.5 rounded border border-slate-300 text-xs"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <div className="w-12 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                              <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-[10.5px] font-bold text-slate-700 tabular-nums">{pct}%</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {isEditing ? (
                          <select
                            value={draft.status}
                            onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}
                            className="h-7 px-1.5 rounded border border-slate-300 bg-white text-xs"
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${st.cls}`}>
                            {st.label}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600 min-w-[120px] max-w-[180px]">
                        {isEditing ? (
                          <input
                            type="text"
                            value={draft.remarks}
                            onChange={(e) => setDraft((d) => ({ ...d, remarks: e.target.value }))}
                            placeholder="Remarks..."
                            className="w-full h-7 px-2 rounded border border-slate-300 text-xs"
                          />
                        ) : (
                          <span className="truncate block" title={task.completionRemarks || ''}>
                            {task.completionRemarks || '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(task)}
                              disabled={saving}
                              className="p-1 rounded bg-[#C8102E] hover:bg-[#9E0B22] text-white cursor-pointer disabled:opacity-60"
                              title="Save"
                            >
                              <Check size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                              title="Cancel"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : canEdit ? (
                          <button
                            type="button"
                            onClick={() => startEdit(task)}
                            className="p-1 rounded border border-slate-200 hover:border-[#C8102E] text-slate-500 hover:text-[#C8102E] bg-white cursor-pointer"
                            title="Update Task"
                          >
                            <Pencil size={12} />
                          </button>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
