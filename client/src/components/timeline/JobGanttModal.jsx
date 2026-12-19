import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ExternalLink,
  X,
  ArrowLeft,
  Briefcase,
  FileText,
  Users,
  Building2,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import JobGanttTimeline from './JobGanttTimeline';

export default function JobGanttModal({ ganttJob, isAdmin = false, onBackToCards, onClose }) {
  const [handoverHistory, setHandoverHistory] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [jobMeta, setJobMeta] = useState(null);
  const [fetchedSchedules, setFetchedSchedules] = useState(null);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleError, setScheduleError] = useState('');

  useEffect(() => {
    if (!ganttJob) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ganttJob, onClose]);

  const loadJobContext = useCallback(async () => {
    const jId = ganttJob?.jobId;
    if (!jId) return;

    const hasPreloaded = Array.isArray(ganttJob?.schedules) && ganttJob.schedules.length > 0;
    if (!hasPreloaded) {
      setLoadingSchedules(true);
      setScheduleError('');
    }

    const reqs = [
      api.get(`/jobs/${jId}/handover/history`),
      api.get(`/jobs/${jId}/workflow-state`),
    ];
    if (!hasPreloaded) {
      reqs.push(api.get(`/planning/jobs/${jId}/timeline`));
    }

    const results = await Promise.allSettled(reqs);
    const [histRes, wfRes, tlRes] = results;

    if (histRes.status === 'fulfilled') {
      const h = histRes.value.data?.history || (Array.isArray(histRes.value.data) ? histRes.value.data : []);
      setHandoverHistory(h);
    }
    if (wfRes.status === 'fulfilled') {
      setTasks(Array.isArray(wfRes.value.data?.tasks) ? wfRes.value.data.tasks : []);
      if (wfRes.value.data?.job) setJobMeta(wfRes.value.data.job);
    }
    if (!hasPreloaded && tlRes) {
      if (tlRes.status === 'fulfilled') {
        const data = tlRes.value.data;
        const list = Array.isArray(data?.schedules)
          ? data.schedules
          : Array.isArray(data?.timeline)
            ? data.timeline
            : [];
        setFetchedSchedules(list);
      } else {
        setFetchedSchedules([]);
        setScheduleError(
          tlRes.reason?.response?.data?.detail || 'Failed to load department timeline schedules.'
        );
      }
      setLoadingSchedules(false);
    }
  }, [ganttJob?.jobId, ganttJob?.schedules]);

  useEffect(() => {
    setFetchedSchedules(null);
    setScheduleError('');
    loadJobContext();
  }, [loadJobContext]);

  if (!ganttJob) return null;

  const detailPath = isAdmin ? `/admin/jobs/${ganttJob.jobId}` : `/jobs/${ganttJob.jobId}`;
  const schedules =
    Array.isArray(ganttJob.schedules) && ganttJob.schedules.length > 0
      ? ganttJob.schedules
      : Array.isArray(fetchedSchedules)
        ? fetchedSchedules
        : [];
  const hasSchedules = schedules.length > 0;

  const projectName = jobMeta?.projectName || ganttJob.projectName || 'Unnamed Project';
  const jobNo = ganttJob.jobNo || jobMeta?.jobNo || ganttJob.jobId || '—';
  const panelName = jobMeta?.panelName || ganttJob.panelName || '—';
  const assignedUser =
    jobMeta?.assignedUserName ||
    jobMeta?.planningOwnerName ||
    ganttJob.assignedUser ||
    '—';
  const fromDept =
    jobMeta?.currentDepartment ||
    ganttJob.currentDepartment ||
    ganttJob.targetDepartment ||
    'Marketing';
  const respEngg =
    jobMeta?.responsibleEnggName ||
    ganttJob.responsibleEngineer ||
    'Unassigned';

  const kpiCards = [
    {
      label: 'Job Number',
      value: jobNo,
      Icon: Briefcase,
      valueCls: 'font-mono font-bold text-[#C8102E]',
    },
    {
      label: 'Job Name',
      value: panelName,
      Icon: FileText,
      valueCls: 'font-semibold text-slate-900',
    },
    {
      label: 'Assigned User',
      value: assignedUser,
      Icon: Users,
      valueCls: 'font-semibold text-slate-800',
    },
    {
      label: 'From Department',
      value: fromDept,
      Icon: Building2,
      valueCls: 'font-semibold text-slate-800 capitalize',
    },
    {
      label: 'Responsible Engineer',
      value: respEngg,
      Icon: UserCheck,
      valueCls: 'font-semibold text-slate-800',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1.5px] p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Gantt Timeline for Job #${jobNo}`}
    >
      <div
        className="w-full max-w-6xl max-h-[92vh] flex flex-col bg-[#F8FAFC] rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar (matches reference: ← Back | Project: <Name> / Job #<No> — <Panel> | ×) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToCards || onClose}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft size={13} />
              <span>{onBackToCards ? 'Back to Cards' : 'Back'}</span>
            </button>
            <span className="h-7 w-px bg-slate-200 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
                Project: <span className="text-[#C8102E]">{projectName}</span>
              </h3>
              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                Job #{jobNo} — {panelName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={detailPath}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
              title="Open full job detail page"
            >
              <span className="hidden sm:inline">Open Full Job</span>
              <ExternalLink size={12} />
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gantt Timeline"
              className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3.5">
          {/* 5 Bordered KPI Summary Cards with Soft Red Icon Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {kpiCards.map(({ label, value, Icon, valueCls }) => (
              <div
                key={label}
                className="bg-white rounded-xl border border-slate-200/90 px-3 py-2.5 flex items-center gap-2.5 shadow-2xs min-w-0"
              >
                <span className="w-8 h-8 rounded-lg bg-red-50 text-[#C8102E] border border-red-100 flex items-center justify-center shrink-0">
                  <Icon size={15} strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <span className="text-[10px] font-medium text-slate-500 block leading-tight">
                    {label}
                  </span>
                  <span
                    className={`text-xs truncate block mt-0.5 leading-snug ${valueCls}`}
                    title={String(value)}
                  >
                    {value}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Gantt Timeline Content */}
          {loadingSchedules ? (
            <div className="py-14 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
              <RefreshCw size={22} className="animate-spin text-[#C8102E] mx-auto mb-2" />
              Loading department-wise Gantt timeline...
            </div>
          ) : scheduleError ? (
            <div className="py-10 text-center text-xs text-rose-600 bg-white rounded-xl border border-rose-200 space-y-2">
              <p className="font-semibold">{scheduleError}</p>
              <button
                type="button"
                onClick={loadJobContext}
                className="px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : hasSchedules ? (
            <JobGanttTimeline
              schedules={schedules}
              jobTitle={`#${jobNo} · ${projectName}`}
              jobNo={jobNo}
              assignedUser={assignedUser}
              handoverHistory={handoverHistory}
              tasks={tasks}
              onDelaySubmitted={loadJobContext}
            />
          ) : (
            <div className="py-12 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
              No department timeline schedules found for this job.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
