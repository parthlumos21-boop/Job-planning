import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, Eye, GanttChartSquare, PieChart as PieChartIcon } from 'lucide-react';
import JobManagementModal from '../../components/jobs/JobManagementModal';
import { cleanJobNo } from '../../config/marketingFormConfig';
import { buildJobDetailPath } from '../../config/workflowConfig';

function pickPrimaryJob(projectJobs, getStatusInfo) {
  const priority = { overdue: 0, in_progress: 1, pending: 2, completed: 3 };
  return [...projectJobs].sort((a, b) => {
    const pA = priority[getStatusInfo(a).statusKey] ?? 99;
    const pB = priority[getStatusInfo(b).statusKey] ?? 99;
    if (pA !== pB) return pA - pB;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  })[0];
}

function toModalJob(job) {
  if (!job) return null;
  return {
    ...job,
    jobId: job.id ?? job._id ?? job.jobId,
    jobNo: cleanJobNo(job.jobNo) || job.jobNo || '',
    jobName: job.panelName || job.jobName || job.projectName || '',
    projectName: String(job.projectName || 'Unassigned Project').trim(),
    clientName: String(job.clientName || '').trim(),
  };
}

export default function DeptProjectCardsGrid({
  deptKey = '',
  deptName,
  jobs = [],
  getStatusInfo,
  getProgressPct,
  isAdmin = true,
}) {
  const navigate = useNavigate();
  const [modalState, setModalState] = useState(null); // { job, initialPanel }

  const projects = useMemo(() => {
    const map = new Map();

    jobs.forEach((job) => {
      const rawName = String(job?.projectName || '').trim();
      const displayName = rawName || 'Unassigned Project';
      const key = displayName.toLowerCase();

      if (!map.has(key)) {
        map.set(key, {
          key,
          projectName: displayName,
          customers: new Set(),
          jobs: [],
          notStarted: 0,
          inProgress: 0,
          completed: 0,
          progressSum: 0,
        });
      }

      const group = map.get(key);
      const cust = String(job?.clientName || '').trim();
      if (cust) group.customers.add(cust);
      group.jobs.push(job);

      const { bucket } = getStatusInfo(job);
      if (bucket === 'completed') group.completed += 1;
      else if (bucket === 'inProgress') group.inProgress += 1;
      else group.notStarted += 1;

      group.progressSum += Number(getProgressPct(job) || 0);
    });

    return [...map.values()]
      .map((g) => {
        const count = g.jobs.length;
        const avgProgress = count > 0 ? Math.round(g.progressSum / count) : 0;
        const customerLabel = [...g.customers].slice(0, 2).join(', ')
          + (g.customers.size > 2 ? ` +${g.customers.size - 2}` : '');
        return {
          ...g,
          count,
          avgProgress,
          customerLabel: customerLabel || 'No customer specified',
          primaryJob: pickPrimaryJob(g.jobs, getStatusInfo),
        };
      })
      .sort((a, b) => b.count - a.count || a.projectName.localeCompare(b.projectName));
  }, [jobs, getStatusInfo, getProgressPct]);

  const openPanel = (project, panel) => {
    const modalJob = toModalJob(project.primaryJob);
    if (!modalJob) return;
    setModalState({ job: modalJob, initialPanel: panel });
  };

  return (
    <>
      <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden min-w-0">
        {/* Solid #C8102E Header Bar */}
        <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              Project-wise {deptName}
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white shrink-0">
              {projects.length}
            </span>
          </div>
          <span className="text-[11px] font-medium text-white/85 shrink-0 hidden sm:inline">
            {jobs.length} {jobs.length === 1 ? 'job' : 'jobs'} grouped
          </span>
        </div>

        <div className="p-4">
          {projects.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No projects found for the current filters in {deptName}.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {projects.map((project) => (
                <article
                  key={project.key}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:shadow-sm hover:border-slate-300 transition-all flex flex-col gap-3 min-w-0"
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-red-50 text-[#C8102E] flex items-center justify-center shrink-0">
                        <FolderKanban size={18} />
                      </div>
                      <div className="min-w-0">
                        <h4
                          className="text-sm font-bold text-slate-900 truncate"
                          title={project.projectName}
                        >
                          {project.projectName}
                        </h4>
                        <p
                          className="text-[11.5px] text-slate-500 truncate mt-0.5"
                          title={project.customerLabel}
                        >
                          {project.customerLabel}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0 whitespace-nowrap">
                      {project.count} {project.count === 1 ? 'Job' : 'Jobs'}
                    </span>
                  </div>

                  {/* Status Dot Row */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400" />
                      <span>Not Started {project.notStarted}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500" />
                      <span>In Progress {project.inProgress}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Completed {project.completed}</span>
                    </span>
                  </div>

                  {/* Overall Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-500">Overall Progress</span>
                      <span className="font-bold text-emerald-700 tabular-nums">{project.avgProgress}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, project.avgProgress))}%` }}
                      />
                    </div>
                  </div>

                  {/* 3 Outlined Action Buttons */}
                  <div className="grid grid-cols-3 gap-1.5 pt-1 mt-auto">
                    <button
                      type="button"
                      onClick={() => {
                        if (!project.primaryJob) return;
                        navigate(buildJobDetailPath(project.primaryJob, { isAdmin, preferredDept: deptKey }));
                      }}
                      className="h-8 px-1.5 rounded-lg border border-slate-200 hover:border-[#C8102E] hover:bg-red-50/60 text-slate-700 hover:text-[#C8102E] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      title="View Job Details"
                    >
                      <Eye size={12} className="shrink-0" />
                      <span className="truncate">View Job Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPanel(project, 'timeline')}
                      className="h-8 px-1.5 rounded-lg border border-slate-200 hover:border-[#C8102E] hover:bg-red-50/60 text-slate-700 hover:text-[#C8102E] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      title="View Timeline"
                    >
                      <GanttChartSquare size={12} className="shrink-0" />
                      <span className="truncate">View Timeline</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openPanel(project, 'analytics')}
                      className="h-8 px-1.5 rounded-lg border border-slate-200 hover:border-[#C8102E] hover:bg-red-50/60 text-slate-700 hover:text-[#C8102E] text-[10.5px] font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      title="View Analytics"
                    >
                      <PieChartIcon size={12} className="shrink-0" />
                      <span className="truncate">View Analytics</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {modalState?.job && (
        <JobManagementModal
          job={modalState.job}
          isAdmin={isAdmin}
          initialPanel={modalState.initialPanel}
          onClose={() => setModalState(null)}
        />
      )}
    </>
  );
}
