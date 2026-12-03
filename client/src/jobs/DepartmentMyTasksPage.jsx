import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { RefreshCw } from 'lucide-react';
import { cleanJobNo } from '../config/marketingFormConfig';
import { DEPT_LABELS } from './components/my-tasks/myTasksConstants';
import MyTasksTopBar from './components/my-tasks/MyTasksTopBar';
import MyTasksEffortStrip from './components/my-tasks/MyTasksEffortStrip';
import MyTaskCard from './components/my-tasks/MyTaskCard';
import MyTaskProgressModal from './components/my-tasks/MyTaskProgressModal';

export default function DepartmentMyTasksPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('active'); // active | not_started | due_today | overdue | completed | all
  const [selectedDept, setSelectedDept] = useState(() => user?.departments?.[0] || 'marketing');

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
  const effectiveDept = isAdmin ? selectedDept : (user?.departments?.[0] || 'marketing');
  const todayStr = new Date().toISOString().split('T')[0];

  const fetchTasks = async () => {
    try {
      setRefreshing(true);
      const params = new URLSearchParams();
      if (effectiveDept && effectiveDept !== 'all') params.set('department', effectiveDept);
      if (search) params.set('search', search);

      const res = await api.get(`/jobs/department-tasks/my-tasks?${params.toString()}`);
      setTasks(res.data?.tasks || []);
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

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-12">
      {/* 1. Top Bar & Status Jump Pills */}
      <MyTasksTopBar
        effectiveDept={effectiveDept}
        isAdmin={isAdmin}
        selectedDept={selectedDept}
        onDeptChange={setSelectedDept}
        search={search}
        onSearchChange={setSearch}
        filteredCount={filteredTasks.length}
        refreshing={refreshing}
        onRefresh={fetchTasks}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        filterCounts={filterCounts}
      />

      {/* 2. Compact Effort Summary Strip */}
      <MyTasksEffortStrip effortSummary={effortSummary} filterCounts={filterCounts} />

      {/* 3. Card-Wise Task Grid */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200/90 p-12 text-center text-slate-400 text-xs font-medium space-y-2">
          <RefreshCw size={24} className="animate-spin text-[#0000AA] mx-auto" />
          <p>Loading department tasks...</p>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200/90 p-10 sm:p-12 text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-[#F0F0FF] text-[#0000AA] flex items-center justify-center mx-auto">
            <RefreshCw size={20} />
          </div>
          <p className="font-bold text-slate-900 text-sm">No tasks found</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No tasks match the active &quot;{activeTab.replace('_', ' ')}&quot; filter for{' '}
            {DEPT_LABELS[effectiveDept] || effectiveDept}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredTasks.map((task) => (
            <MyTaskCard
              key={task.id}
              task={task}
              todayStr={todayStr}
              onOpenUpdateModal={handleOpenUpdateModal}
            />
          ))}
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
