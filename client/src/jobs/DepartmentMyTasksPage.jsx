import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cleanJobNo } from '../config/marketingFormConfig';
import { isAdminUser } from '../config/authUtils';
import { DEPT_LABELS } from './components/my-tasks/myTasksConstants';
import MyTasksTopBar from './components/my-tasks/MyTasksTopBar';
import MyTaskCard from './components/my-tasks/MyTaskCard';
import MyTaskProgressModal from './components/my-tasks/MyTaskProgressModal';
import IncomingHandoverCardsSection from './components/my-tasks/IncomingHandoverCardsSection';
import ProjectJobTree from '../dashboard/components/job-planning/ProjectJobTree';
import AddJobsToProjectModal from '../dashboard/components/job-planning/AddJobsToProjectModal';
import DepartmentHandoverModal from './DepartmentHandoverModal';
import {
  isMarketingHandoverSource,
  submitDirectMarketingToRohitHandover,
} from './utils/directMarketingHandover';
import {
  formatActivityTimestamp,
  formatActivitySummary,
  matchesDepartmentActivity,
} from '../dashboard/components/DepartmentActivityModal';

const DEPT_ORDER_KEYS = ['marketing', 'design', 'mechanical', 'purchase', 'production'];

function normalizeJobDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  if (s.includes('market')) return 'marketing';
  return s;
}

const DOT_COLORS = ['bg-[#C8102E]', 'bg-emerald-500', 'bg-blue-600', 'bg-amber-500', 'bg-slate-400'];

export default function DepartmentMyTasksPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState([]);
  const [jobsList, setJobsList] = useState([]);
  const [incomingJobs, setIncomingJobs] = useState([]);
  const [activities, setActivities] = useState([]);
  const [acceptingJobId, setAcceptingJobId] = useState(null);
  const [activeHandoverJob, setActiveHandoverJob] = useState(null);
  const [addJobsProject, setAddJobsProject] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // all | active | not_started | due_today | overdue | completed
  const [viewMode, setViewMode] = useState('all'); // all | tasks | jobs

  const isKavanShah = String(user?.name || user?.username || '').trim().toLowerCase().includes('kavan');

  const isPurchaseOrKavan = (deptVal) => {
    const low = String(deptVal || '').toLowerCase();
    return isKavanShah || low.includes('purch') || low.includes('proc');
  };

  // Modal State for "Update My Progress"
  const [activeTask, setActiveTask] = useState(null);
  const [progressInput, setProgressInput] = useState(0);
  const [sessionHoursInput, setSessionHoursInput] = useState('');
  const [statusInput, setStatusInput] = useState('In Progress');
  const [remarksInput, setRemarksInput] = useState('');
  const [blockedReasonInput, setBlockedReasonInput] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const isAdmin = isAdminUser(user);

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

  const effectiveDept = primaryUserDept;
  const todayStr = new Date().toISOString().split('T')[0];

  const fetchTasks = useCallback(async () => {
    try {
      setRefreshing(true);
      const taskParams = new URLSearchParams();
      taskParams.set('department', effectiveDept);
      if (search) taskParams.set('search', search);

      const jobParams = new URLSearchParams();
      if (effectiveDept && effectiveDept !== 'all') {
        jobParams.set('department', effectiveDept);
      }

      const [tasksRes, jobsRes, incomingRes, actRes] = await Promise.allSettled([
        api.get(`/jobs/department-tasks/my-tasks?${taskParams.toString()}`),
        api.get(`/jobs?${jobParams.toString()}`),
        api.get('/jobs/incoming/list'),
        api.get('/jobs/activities/all?limit=40'),
      ]);

      if (tasksRes.status === 'fulfilled') {
        setTasks(tasksRes.value.data?.tasks || []);
      }
      if (jobsRes.status === 'fulfilled') {
        const rawJobs = jobsRes.value.data?.jobs || (Array.isArray(jobsRes.value.data) ? jobsRes.value.data : []);
        setJobsList(rawJobs);
      }
      if (incomingRes.status === 'fulfilled') {
        setIncomingJobs(Array.isArray(incomingRes.value.data?.incomingJobs) ? incomingRes.value.data.incomingJobs : []);
      }
      if (actRes.status === 'fulfilled') {
        const rawActs = Array.isArray(actRes.value.data?.activities) ? actRes.value.data.activities : [];
        setActivities(
          effectiveDept && effectiveDept !== 'all'
            ? rawActs.filter((a) => matchesDepartmentActivity(a, effectiveDept))
            : rawActs
        );
      }
    } catch (err) {
      console.error('Failed to load department tasks:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [effectiveDept, search]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Dynamic filter counts computed strictly from authorized tasks
  const filterCounts = useMemo(() => {
    let all = tasks.length;
    let active = 0;
    let notStarted = 0;
    let dueToday = 0;
    let overdue = 0;
    let completed = 0;

    tasks.forEach((t) => {
      const isComp = (t.status || '').toLowerCase() === 'completed' || Number(t.progress || 0) >= 100;
      if (isComp) {
        completed += 1;
      } else {
        active += 1;
        if (Number(t.progress || 0) === 0 || (t.status || '').toLowerCase() === 'not started') {
          notStarted += 1;
        }
        if (t.targetDate && t.targetDate.startsWith(todayStr)) {
          dueToday += 1;
        }
        if (t.targetDate && t.targetDate < todayStr) {
          overdue += 1;
        }
      }
    });

    return { all, active, notStarted, dueToday, overdue, completed };
  }, [tasks, todayStr]);

  // Filter tasks for display
  const filteredTasks = useMemo(() => {
    const loginNameLower = String(user?.name || user?.username || '').trim().toLowerCase();
    const isKeval = loginNameLower.includes('keval');
    return tasks.filter((t) => {
      if (isKeval) {
        const assignedLower = String(t.assignedUser || t.assignedUserName || t.responsibleEngineer || '').trim().toLowerCase();
        const assignedIdMatch = user?.id && String(t.assignedUserId || t.userId || '') === String(user.id);
        const isOwnTask =
          assignedIdMatch ||
          (loginNameLower && assignedLower && (assignedLower.includes(loginNameLower) || assignedLower.includes('keval')));
        if (!isOwnTask) return false;
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        const matches = [t.jobNo, cleanJobNo(t.jobNo), t.clientName, t.panelName, t.taskName, t.assignedUser]
          .some((v) => String(v || '').toLowerCase().includes(q));
        if (!matches) return false;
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

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobsList;
    return jobsList.filter((j) =>
      [j.jobNo, cleanJobNo(j.jobNo), j.clientName, j.panelName, j.projectName, j.responsibleEnggName]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [jobsList, search]);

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
        jobs: list,
      }));
  }, [filteredJobs]);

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
        blockedReason: statusInput === 'Blocked' ? blockedReasonInput.trim() : '',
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

  const handleAcceptIncoming = async (card) => {
    if (!card?.jobId) return;
    try {
      setAcceptingJobId(card.jobId);
      await api.post(`/jobs/${card.jobId}/incoming/accept`, {});
      await fetchTasks();
      const normDept = String(effectiveDept || '').trim().toLowerCase();
      const cardDept = String(card.deptLabel || '').trim().toLowerCase();
      if (normDept.includes('mech') || cardDept.includes('mech')) {
        navigate(
          isAdmin
            ? `/admin/jobs/new?jobId=${card.jobId}&department=mechanical`
            : `/jobs/new?jobId=${card.jobId}&department=mechanical`
        );
        return;
      }
      if (normDept === 'design' || cardDept.includes('design')) {
        navigate(
          isAdmin
            ? `/admin/jobs/new?jobId=${card.jobId}&department=design`
            : `/jobs/new?jobId=${card.jobId}&department=design`
        );
        return;
      }
      alert(`Accepted job ${card.jobNo ? `#${card.jobNo}` : ''}. It is now in My Active Tasks.`);
    } catch (err) {
      alert('Failed to accept job: ' + (err.response?.data?.detail || err.message));
    } finally {
      setAcceptingJobId(null);
    }
  };

  const handleExportExcel = async () => {
    try {
      setExportingExcel(true);
      const q = effectiveDept && effectiveDept !== 'all' ? `?department=${effectiveDept}` : '';
      const res = await api.get(`/export/xlsx${q}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `my-tasks-${effectiveDept || 'all'}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Failed to export Excel report.');
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(15);
    doc.text(`My Tasks & Jobs Report (${DEPT_LABELS[effectiveDept] || 'All Departments'})`, 14, 16);
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')} · Records: ${filteredJobs.length}`, 14, 22);

    const rows = filteredJobs.map((j) => [
      cleanJobNo(j.jobNo) || '—',
      j.panelName || '—',
      j.clientName || '—',
      j.projectName || '—',
      j.responsibleEnggName || 'Unassigned',
      j.deliveryDate || '—',
      j.currentWorkflowStatus || j.handoverStatus || 'Active',
    ]);

    autoTable(doc, {
      startY: 28,
      head: [['Job No.', 'Panel Name', 'Customer', 'Project', 'Engineer', 'Due Date', 'Status']],
      body: rows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [200, 16, 46], textColor: 255 },
    });

    doc.save(`my-tasks-${effectiveDept || 'all'}.pdf`);
  };

  const kpiCards = [
    { key: 'all', label: 'My Tasks', value: filterCounts.all, accent: 'border-l-[#C8102E]', valCls: 'text-slate-900' },
    { key: 'not_started', label: 'Pending', value: filterCounts.notStarted, accent: 'border-l-amber-500', valCls: 'text-amber-700' },
    { key: 'active', label: 'In Progress', value: filterCounts.active, accent: 'border-l-blue-600', valCls: 'text-blue-700' },
    { key: 'completed', label: 'Completed', value: filterCounts.completed, accent: 'border-l-emerald-500', valCls: 'text-emerald-700' },
    { key: 'overdue', label: 'Overdue', value: filterCounts.overdue, accent: 'border-l-[#C8102E]', valCls: 'text-[#C8102E]' },
  ];

  return (
    <div className="w-full space-y-4 pb-8">
      {/* Compact Search / View Mode / Refresh Bar */}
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

      {/* Full-Width 9/3 Split Layout (Zero Extra Left/Right Margins) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (9 cols) */}
        <div className="xl:col-span-9 space-y-4 min-w-0">
          {/* ROW 1 — Incoming Job & Handover (2-Col Manual Cards) */}
          <IncomingHandoverCardsSection
            incomingJobs={incomingJobs}
            jobs={filteredJobs}
            activeDepartment={isKavanShah ? 'purchase' : effectiveDept}
            onReview={async (job) => {
              if (isMarketingHandoverSource(user)) {
                try {
                  const { rohitName } = await submitDirectMarketingToRohitHandover(job);
                  alert(`Handed over to ${rohitName} (Electrical Design).`);
                  await fetchTasks();
                } catch (err) {
                  alert(err?.response?.data?.detail || 'Failed to handover job to Rohit.');
                }
                return;
              }
              setActiveHandoverJob(job);
            }}
            onAccept={handleAcceptIncoming}
            acceptingJobId={acceptingJobId}
            onViewAll={() => setActiveTab('all')}
          />

          {/* ROW 3 — My Active Tasks (Hidden for Electrical Design, Procurement & Kavan Shah) */}
          {effectiveDept !== 'design' && !String(effectiveDept || '').toLowerCase().includes('elect') && !isPurchaseOrKavan(effectiveDept) && (
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-bold text-white truncate">My Active Tasks</h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0 tabular-nums">
                  {filteredTasks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { setActiveTab('all'); setViewMode('tasks'); }}
                className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer shrink-0"
              >
                View All →
              </button>
            </div>

            <div className="p-3.5">
              {loading ? (
                <div className="py-8 text-center text-xs text-slate-400">Loading tasks...</div>
              ) : filteredTasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No tasks match the current filter ({activeTab.replace('_', ' ')}).
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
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
          </section>
          )}

          {/* Preserved My Jobs List (Hidden for Electrical Design, Procurement & Kavan Shah) */}
          {viewMode !== 'tasks' && effectiveDept !== 'design' && !String(effectiveDept || '').toLowerCase().includes('elect') && !isPurchaseOrKavan(effectiveDept) && (
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  My Jobs ({filteredJobs.length})
                </h2>
                <span className="text-[11px] text-slate-500">
                  {DEPT_LABELS[effectiveDept] || 'All Departments'}
                </span>
              </div>

              {loading ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
                  Loading jobs...
                </div>
              ) : filteredJobs.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  No jobs found for this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {jobsByDepartment.map((group) => (
                    <div key={group.deptKey} className="space-y-2">
                      <div className="flex items-center justify-between px-3 py-2 bg-white rounded-lg border border-slate-200">
                        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                          {group.deptLabel}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {group.jobs.length} {group.jobs.length === 1 ? 'Job' : 'Jobs'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {group.jobs.map((job) => {
                          const jId = job.externalId || job.id;
                          const jobLink = isAdmin ? `/admin/jobs/${jId}` : `/jobs/${jId}`;
                          const pct = Math.min(100, Math.max(0, Math.round(Number(job.progressPercentage || 0))));
                          const statusText = job.currentWorkflowStatus || job.handoverStatus || 'Draft';
                          return (
                            <div
                              key={jId}
                              className="bg-white rounded-lg border border-slate-200 border-l-4 border-l-[#C8102E] p-3.5 flex flex-col gap-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <Link to={jobLink} className="font-mono text-xs font-bold text-[#C8102E] hover:underline">
                                    #{cleanJobNo(job.jobNo) || jId}
                                  </Link>
                                  <p className="text-xs font-bold text-slate-900 truncate mt-0.5" title={job.panelName}>
                                    {job.panelName || 'Untitled Panel'}
                                  </p>
                                </div>
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                                  {statusText}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {[job.clientName, job.projectName].filter(Boolean).join(' · ') || '—'}
                              </p>
                              <div className="flex items-center gap-2 pt-1">
                                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-[#C8102E] rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-[10.5px] font-bold text-slate-700 tabular-nums">{pct}%</span>
                              </div>
                              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-[11px]">
                                <span className="text-slate-500">{job.deliveryDate || '—'}</span>
                                <Link to={jobLink} className="font-bold text-[#C8102E] hover:underline">
                                  View Job →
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
            </section>
          )}
        </div>

        {/* RIGHT SIDEBAR (3 cols) — My Activity + Reports & Export */}
        <aside className="xl:col-span-3 space-y-4 min-w-0">
          {/* My Activity */}
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white truncate">My Activity</h3>
              <Link
                to={isAdmin ? '/admin/live-activity' : '/live-activity'}
                className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
              >
                View All →
              </Link>
            </div>

            <div className="p-3.5 max-h-[520px] overflow-y-auto">
              {(() => {
                const loginNameLower = String(user?.name || user?.username || '').trim().toLowerCase();
                const ownDeptKey = String(isKavanShah ? 'purchase' : effectiveDept || '').trim().toLowerCase();
                const ownActivities = activities.filter((act) => {
                  const actUser = String(act?.performedBy || act?.performed_by || act?.updated_by || '').trim().toLowerCase();
                  const actDept = String(act?.department || act?.fromDepartment || act?.toDepartment || '').trim().toLowerCase();
                  if (loginNameLower && actUser && actUser.includes(loginNameLower)) return true;
                  if (ownDeptKey && ownDeptKey !== 'all' && actDept) {
                    if (ownDeptKey.includes('purch') || ownDeptKey.includes('proc')) {
                      return actDept.includes('purch') || actDept.includes('proc');
                    }
                    if (ownDeptKey.includes('mech')) return actDept.includes('mech');
                    if (ownDeptKey === 'design' || ownDeptKey.includes('elect')) return actDept.includes('design') || actDept.includes('elect');
                    return actDept.includes(ownDeptKey);
                  }
                  return !ownDeptKey || ownDeptKey === 'all';
                });

                if (ownActivities.length === 0) {
                  return <p className="text-xs text-slate-400 py-8 text-center">No recent activity.</p>;
                }

                return (
                  <ol className="relative border-l-2 border-slate-200 ml-1.5 space-y-3.5">
                    {ownActivities.slice(0, 7).map((act, idx) => {
                      const dotCls = DOT_COLORS[idx % DOT_COLORS.length];
                      const jobNo = act.jobNo ? cleanJobNo(act.jobNo) : '';
                      const ts = formatActivityTimestamp(act.timestamp);
                      const jobPath = isAdmin ? `/admin/jobs/${act.jobId}` : `/jobs/${act.jobId}`;
                      return (
                        <li key={act.id || idx} className="ml-3.5 relative">
                          <span className={`absolute -left-[20px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${dotCls}`} />
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {jobNo ? (
                              act.jobId ? (
                                <Link to={jobPath} className="hover:text-[#C8102E]">
                                  Job {jobNo}
                                </Link>
                              ) : (
                                <span>Job {jobNo}</span>
                              )
                            ) : (
                              <span>{act.performedBy || 'Update'}</span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-snug line-clamp-2">
                            {formatActivitySummary(act)}
                          </p>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {[ts, act.department].filter(Boolean).join(' · ')}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                );
              })()}
            </div>
          </section>

          {/* Reports & Export */}
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white truncate">Reports &amp; Export</h3>
              {isAdmin && (
                <Link
                  to="/admin/reports"
                  className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
                >
                  View All →
                </Link>
              )}
            </div>
            <div className="p-3.5 space-y-3">
              <p className="text-xs text-slate-500 leading-relaxed">
                Download task reports and job progress in Excel or PDF format.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportingExcel}
                  className="h-8 px-2 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {exportingExcel ? 'Exporting...' : 'Download Excel'}
                </button>
                <button
                  type="button"
                  onClick={handleExportPDF}
                  className="h-8 px-2 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Download PDF
                </button>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {/* Update My Progress Modal */}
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

      {/* Add Job(s) to Project Modal */}
      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={jobsList}
        onSaved={fetchTasks}
      />

      {/* Review Handover Modal */}
      {activeHandoverJob && (
        <DepartmentHandoverModal
          job={activeHandoverJob}
          isOpen={Boolean(activeHandoverJob)}
          onClose={() => setActiveHandoverJob(null)}
          onHandoverSuccess={() => {
            setActiveHandoverJob(null);
            fetchTasks();
          }}
        />
      )}
    </div>
  );
}
