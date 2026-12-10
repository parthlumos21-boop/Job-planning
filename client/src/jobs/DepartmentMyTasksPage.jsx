import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { RefreshCw, Briefcase, Eye, Layers, User, Calendar, ArrowRight } from 'lucide-react';
import { cleanJobNo } from '../config/marketingFormConfig';
import { DEPT_LABELS } from './components/my-tasks/myTasksConstants';
import MyTasksTopBar from './components/my-tasks/MyTasksTopBar';
import MyTasksEffortStrip from './components/my-tasks/MyTasksEffortStrip';
import MyTaskCard from './components/my-tasks/MyTaskCard';
import MyTaskProgressModal from './components/my-tasks/MyTaskProgressModal';
import IncomingJobsPage from './IncomingJobsPage';

export default function DepartmentMyTasksPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [jobsList, setJobsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // all | active | not_started | due_today | overdue | completed
  const [selectedDept, setSelectedDept] = useState('all');
  const [viewMode, setViewMode] = useState('all'); // all | tasks | jobs

  // Modal State for "Update My Progress"
  const [activeTask, setActiveTask] = useState(null);
  const [progressInput, setProgressInput] = useState(0);
  const [sessionHoursInput, setSessionHoursInput] = useState('');
  const [statusInput, setStatusInput] = useState('In Progress');
  const [remarksInput, setRemarksInput] = useState('');
  const [blockedReasonInput, setBlockedReasonInput] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const isAdmin =
    user?.role === 'admin' ||
    user?.role === 'executive' ||
    user?.username?.toLowerCase() === 'keval v shah';
  const primaryUserDept = useMemo(() => {
    if (isAdmin) return 'all';
    const raw = Array.isArray(user?.departments) && user.departments.length > 0
      ? String(user.departments[0] || '').trim().toLowerCase()
      : '';
    if (!raw) return 'all';
    if (raw.includes('mech')) return 'mechanical';
    if (raw.includes('elect') || raw.includes('design')) return 'design';
    if (raw.includes('purch') || raw.includes('proc')) return 'purchase';
    if (raw.includes('prod') || raw.includes('qc') || raw.includes('disp')) return 'production';
    if (raw.includes('market')) return 'marketing';
    return raw;
  }, [isAdmin, user?.departments]);
  const effectiveDept = isAdmin ? (selectedDept || 'all') : primaryUserDept;
  const todayStr = new Date().toISOString().split('T')[0];

  const fetchTasks = async () => {
    try {
      setRefreshing(true);
      const taskParams = new URLSearchParams();
      taskParams.set('department', effectiveDept);
      if (search) taskParams.set('search', search);

      const jobParams = new URLSearchParams();
      if (effectiveDept && effectiveDept !== 'all') {
        jobParams.set('department', effectiveDept);
      }

      const [tasksRes, jobsRes] = await Promise.allSettled([
        api.get(`/jobs/department-tasks/my-tasks?${taskParams.toString()}`),
        api.get(`/jobs?${jobParams.toString()}`)
      ]);

      if (tasksRes.status === 'fulfilled') {
        setTasks(tasksRes.value.data?.tasks || []);
      }
      if (jobsRes.status === 'fulfilled') {
        const rawJobs = jobsRes.value.data?.jobs || (Array.isArray(jobsRes.value.data) ? jobsRes.value.data : []);
        setJobsList(rawJobs);
      }
    } catch (err) {
      console.error('Failed to load department tasks:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, [effectiveDept]);

  // Dynamic filter counts computed 100% from actual authorized tasks
  const filterCounts = useMemo(() => {
    let all = tasks.length;
    let active = 0;
    let notStarted = 0;
    let dueToday = 0;
    let overdue = 0;
    let completed = 0;

    tasks.forEach(t => {
      const isComp = (t.status || '').toLowerCase() === 'completed' || Number(t.progress || 0) >= 100;
      if (isComp) {
        completed++;
      } else {
        active++;
        if (Number(t.progress || 0) === 0 || (t.status || '').toLowerCase() === 'not started') {
          notStarted++;
        }
        if (t.targetDate && t.targetDate.startsWith(todayStr)) {
          dueToday++;
        }
        if (t.targetDate && t.targetDate < todayStr) {
          overdue++;
        }
      }
    });

    return { all, active, notStarted, dueToday, overdue, completed };
  }, [tasks, todayStr]);

  // Overall time & effort statistics
  const effortSummary = useMemo(() => {
    let totalEstimated = 0.0;
    let totalActual = 0.0;

    tasks.forEach(t => {
      totalEstimated += Number(t.estimatedEffort || 0);
      totalActual += Number(t.actualEffort || 0);
    });

    const remaining = Math.max(0, totalEstimated - totalActual);

    return {
      totalEstimated: Math.round(totalEstimated * 10) / 10,
      totalActual: Math.round(totalActual * 10) / 10,
      remaining: Math.round(remaining * 10) / 10
    };
  }, [tasks]);

  // Filter tasks for display
  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        const matchesJob =
          (t.jobNo || '').toLowerCase().includes(q) ||
          cleanJobNo(t.jobNo).toLowerCase().includes(q);
        const matchesClient = (t.clientName || '').toLowerCase().includes(q);
        const matchesPanel = (t.panelName || '').toLowerCase().includes(q);
        const matchesTask = (t.taskName || '').toLowerCase().includes(q);
        const matchesUser = (t.assignedUser || '').toLowerCase().includes(q);
        if (!matchesJob && !matchesClient && !matchesPanel && !matchesTask && !matchesUser) {
          return false;
        }
      }

      const isComp = (t.status || '').toLowerCase() === 'completed' || Number(t.progress || 0) >= 100;
      if (activeTab === 'active') return !isComp;
      if (activeTab === 'not_started') {
        return !isComp && (Number(t.progress || 0) === 0 || (t.status || '').toLowerCase() === 'not started');
      }
      if (activeTab === 'due_today') return !isComp && t.targetDate && t.targetDate.startsWith(todayStr);
      if (activeTab === 'overdue') return !isComp && t.targetDate && t.targetDate < todayStr;
      if (activeTab === 'completed') return isComp;
      return true;
    });
  }, [tasks, activeTab, search, todayStr]);

  const handleOpenUpdateModal = (task, isQuickComplete = false) => {
    setActiveTask(task);
    setProgressInput(isQuickComplete ? 100 : (task.progress || 0));
    setSessionHoursInput('');
    setStatusInput(isQuickComplete ? 'Completed' : (task.status || 'In Progress'));
    setRemarksInput(task.completionRemarks || '');
    setBlockedReasonInput(task.blockedReason || '');
    setModalError('');
  };

  const handleSaveProgress = async (e) => {
    e.preventDefault();
    if (!activeTask) return;

    const prog =
      statusInput === 'Completed'
        ? 100
        : (activeTask.progress && activeTask.progress > 0 ? activeTask.progress : 50);

    const sessionHrs = sessionHoursInput ? parseFloat(sessionHoursInput) : 0.0;
    if (sessionHrs < 0) {
      setModalError('Actual session hours worked cannot be negative.');
      return;
    }

    if (statusInput === 'Blocked' && !blockedReasonInput.trim()) {
      setModalError('A blocker or delay reason is mandatory when marking a task Blocked.');
      return;
    }

    try {
      setModalSubmitting(true);
      setModalError('');

      await api.patch(`/jobs/${activeTask.jobId}/workflow/my-task`, {
        taskId: activeTask.id,
        progress: prog,
        sessionHours: sessionHrs,
        status: statusInput,
        completionRemarks: remarksInput.trim(),
        blockedReason: statusInput === 'Blocked' ? blockedReasonInput.trim() : ''
      });

      setActiveTask(null);
      await fetchTasks();
    } catch (err) {
      console.error('Failed to update task progress:', err);
      setModalError(err.response?.data?.detail || 'Failed to update progress. Please try again.');
    } finally {
      setModalSubmitting(false);
    }
  };

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobsList;
    return jobsList.filter((j) =>
      [j.jobNo, cleanJobNo(j.jobNo), j.clientName, j.panelName, j.projectName, j.responsibleEnggName]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [jobsList, search]);

  const DEPT_ORDER_KEYS = ['marketing', 'design', 'mechanical', 'purchase', 'production'];

  const normalizeJobDeptKey = (raw) => {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return 'marketing';
    if (s.includes('mech')) return 'mechanical';
    if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
    if (s.includes('purch') || s.includes('proc')) return 'purchase';
    if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
    if (s.includes('market')) return 'marketing';
    return s;
  };

  const jobsByDepartment = useMemo(() => {
    const groups = new Map();
    DEPT_ORDER_KEYS.forEach((k) => groups.set(k, []));
    filteredJobs.forEach((job) => {
      const k = normalizeJobDeptKey(job.currentDepartment || job.targetDepartment);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(job);
    });
    return Array.from(groups.entries())
      .filter(([, list]) => list.length > 0)
      .map(([deptKey, list]) => ({
        deptKey,
        deptLabel: DEPT_LABELS[deptKey] || deptKey,
        jobs: list
      }));
  }, [filteredJobs]);

  return (
    <div className="max-w-7xl mx-auto space-y-3 pb-12">
      {/* 1. Compact Top Bar & Status Jump Pills */}
      <MyTasksTopBar
        effectiveDept={effectiveDept}
        search={search}
        onSearchChange={setSearch}
        filteredCount={filteredTasks.length}
        jobsCount={filteredJobs.length}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        refreshing={refreshing}
        onRefresh={fetchTasks}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        filterCounts={filterCounts}
      />

      {/* 2. Slim Effort Summary Strip */}
      <MyTasksEffortStrip effortSummary={effortSummary} filterCounts={filterCounts} />

      {/* 2B. Incoming Jobs (Login-wise Pending Handovers) */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 sm:p-5">
        <IncomingJobsPage />
      </div>

      {/* 3. Department Tasks Section (hidden in All view when 0 tasks) */}
      {(viewMode === 'tasks' || (viewMode === 'all' && (loading || filteredTasks.length > 0))) && (
        <div className="space-y-2.5">
          {viewMode === 'all' && (
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Department Tasks ({filteredTasks.length})
              </h2>
            </div>
          )}
          {loading ? (
            <div className="bg-white rounded-xl border border-slate-200/90 p-10 text-center text-slate-400 text-xs font-medium space-y-2">
              <RefreshCw size={22} className="animate-spin text-[#0000AA] mx-auto" />
              <p>Loading tasks...</p>
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200/90 p-8 text-center space-y-1.5">
              <p className="font-bold text-slate-800 text-sm">No tasks match the current filter</p>
              <p className="text-xs text-slate-500">
                Filter: &quot;{activeTab.replace('_', ' ')}&quot; · {DEPT_LABELS[effectiveDept] || 'All Departments'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredTasks.map((task) => (
                <MyTaskCard
                  key={task.id}
                  task={task}
                  todayStr={todayStr}
                  isAdmin={isAdmin}
                  onOpenUpdateModal={handleOpenUpdateModal}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. My Jobs Section (Unified Card Form) */}
      {viewMode !== 'tasks' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Briefcase size={14} className="text-[#0000AA]" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                My Jobs ({filteredJobs.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              {DEPT_LABELS[effectiveDept] || 'All Departments'}
            </span>
          </div>

          {loading ? (
            <div className="bg-white rounded-xl border border-[#DCE4F2] p-8 text-center text-xs text-slate-400">
              Loading jobs...
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#DCE4F2] p-8 text-center text-xs text-slate-500">
              No jobs found for this filter.
            </div>
          ) : (
            <div className="space-y-4">
              {jobsByDepartment.map((group) => (
                <div key={group.deptKey} className="space-y-2.5">
                  <div className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-[#DCE4F2] shadow-2xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#0000AA]" />
                      <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        {group.deptLabel}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EBF0FF] text-[#0000AA] border border-[#0000AA]/20">
                      {group.jobs.length} {group.jobs.length === 1 ? 'Job' : 'Jobs'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {group.jobs.map((job) => {
                      const jId = job.externalId || job.id;
                      const jobLink = isAdmin ? `/admin/jobs/${jId}` : `/jobs/${jId}`;
                      const pct = Math.min(100, Math.max(0, Math.round(Number(job.progressPercentage || 0))));
                      const workflowStatus = job.currentWorkflowStatus || job.handoverStatus || 'Draft';
                      const deptEngList = Array.isArray(job.engineers?.[group.deptKey]) ? job.engineers[group.deptKey].filter(Boolean) : [];
                      const activeWorker = deptEngList.join(', ') || job.responsibleEnggName || 'Not Assigned';
                      const isDone = String(job.departmentStatus?.[group.deptKey] || '').toLowerCase() === 'completed' || pct >= 100;
                      const workingLabel = isDone
                        ? 'Completed'
                        : String(workflowStatus).toLowerCase().includes('pending')
                          ? 'Pending Acceptance'
                          : String(job.lifecycleStatus || workflowStatus).toLowerCase().includes('run') || String(workflowStatus).toLowerCase().includes('progress')
                            ? 'Working Now'
                            : workflowStatus;

                      return (
                        <div
                          key={jId}
                          className="bg-white rounded-xl border border-[#DCE4F2] p-4 hover:border-[#0000AA]/60 hover:shadow-sm transition-all flex flex-col justify-between border-l-4 border-l-[#0000AA]"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  to={jobLink}
                                  className="font-mono text-sm font-black text-[#0000AA] hover:underline"
                                >
                                  #{cleanJobNo(job.jobNo) || jId}
                                </Link>
                                <p className="text-xs font-bold text-slate-800 line-clamp-1 mt-0.5" title={job.panelName}>
                                  {job.panelName || 'Untitled Panel'}
                                </p>
                              </div>

                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                    isDone
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : workingLabel === 'Working Now'
                                        ? 'bg-[#3ea9c4]/15 text-[#0e6b82] border-[#3ea9c4]/40'
                                        : 'bg-[#EBF0FF] text-[#0000AA] border-[#0000AA]/20'
                                  }`}
                                >
                                  {workingLabel}
                                </span>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  {group.deptLabel}
                                </span>
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <Briefcase size={12} className="text-slate-400 shrink-0" />
                                <span className="font-semibold text-slate-900 truncate" title={job.clientName}>
                                  {job.clientName || 'General Client'}
                                </span>
                                {job.projectName && (
                                  <span className="text-slate-400 truncate">• {job.projectName}</span>
                                )}
                              </div>

                              {(job.typeOfIndustries || job.typeOfPanel) && (
                                <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                  <Layers size={12} className="text-slate-400 shrink-0" />
                                  <span className="truncate">
                                    {[job.typeOfPanel, job.typeOfIndustries].filter(Boolean).join(' · ')}
                                  </span>
                                </div>
                              )}

                              <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                <User size={12} className="text-[#0000AA] shrink-0" />
                                <span className="truncate">{activeWorker}</span>
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-100 space-y-1">
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                                <span>Progress</span>
                                <span className="text-[#0000AA] font-bold">{pct}%</span>
                              </div>
                              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${isDone ? 'bg-emerald-500' : 'bg-[#3ea9c4]'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 font-medium">
                              <Calendar size={11} className="shrink-0 text-slate-400" />
                              <span>{job.deliveryDate || '—'}</span>
                            </div>
                            <Link
                              to={jobLink}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0000AA] hover:bg-[#000088] text-white font-bold text-[11px] transition-colors"
                            >
                              <Eye size={11} />
                              <span>View Job</span>
                              <ArrowRight size={11} />
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Update My Progress Modal */}
      <MyTaskProgressModal
        activeTask={activeTask}
        onClose={() => setActiveTask(null)}
        onSubmit={handleSaveProgress}
        modalError={modalError}
        sessionHoursInput={sessionHoursInput}
        setSessionHoursInput={setSessionHoursInput}
        statusInput={statusInput}
        setStatusInput={setStatusInput}
        progressInput={progressInput}
        setProgressInput={setProgressInput}
        blockedReasonInput={blockedReasonInput}
        setBlockedReasonInput={setBlockedReasonInput}
        remarksInput={remarksInput}
        setRemarksInput={setRemarksInput}
        modalSubmitting={modalSubmitting}
      />
    </div>
  );
}
