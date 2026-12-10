import React, { useState, useMemo } from 'react';
import { Folder, FolderOpen, ChevronRight, ChevronDown, FileText, Plus } from 'lucide-react';
import { getProjectName, getJobName, getFormattedJobNo, deriveJobPlanStatus, getPlanStatusBadgeClass } from './jobPlanningUtils';

export default function ProjectJobTree({
  jobs = [],
  projects = [],
  selectedJobId,
  onSelectJob,
  onSelectSubSection,
  onAddJobToProject
}) {
  const projectGroups = useMemo(() => {
    const map = new Map();
    projects.forEach((p) => {
      const pName = (p.name || '').trim();
      if (pName && !map.has(pName)) {
        map.set(pName, { projectMeta: p, jobs: [] });
      }
    });
    jobs.forEach((job) => {
      const pName = getProjectName(job);
      if (!map.has(pName)) {
        map.set(pName, { projectMeta: { name: pName, status: 'Active' }, jobs: [] });
      }
      map.get(pName).jobs.push(job);
    });
    return Array.from(map.entries()).map(([projectName, data]) => ({
      projectName,
      projectMeta: data.projectMeta,
      jobs: data.jobs
    }));
  }, [jobs, projects]);

  const [collapsedProjects, setCollapsedProjects] = useState({});

  const toggleProject = (projectName) => {
    setCollapsedProjects((prev) => ({
      ...prev,
      [projectName]: !prev[projectName]
    }));
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Project &amp; Job Structure
        </h2>
        <span className="text-[11px] font-semibold text-slate-500">
          {projectGroups.length} Project{projectGroups.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="p-2.5 max-h-[520px] overflow-y-auto space-y-1.5">
        {projectGroups.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No projects or jobs found.
          </div>
        ) : (
          projectGroups.map(({ projectName, jobs: projectJobs }) => {
            const isExpanded = !collapsedProjects[projectName];
            return (
              <div key={projectName} className="rounded-lg border border-slate-200/80 bg-white overflow-hidden">
                <div className="px-3 py-2 bg-slate-50/80 hover:bg-slate-100/80 flex items-center justify-between gap-2 transition-colors">
                  <button
                    type="button"
                    onClick={() => toggleProject(projectName)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown size={14} className="text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight size={14} className="text-slate-500 shrink-0" />
                    )}
                    {isExpanded ? (
                      <FolderOpen size={15} className="text-[#0000AA] shrink-0" />
                    ) : (
                      <Folder size={15} className="text-slate-500 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-900 truncate" title={projectName}>
                      {projectName}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                      {projectJobs.length} Job{projectJobs.length === 1 ? '' : 's'}
                    </span>
                    {onAddJobToProject && (
                      <button
                        type="button"
                        onClick={() => onAddJobToProject(projectName)}
                        title={`Add job under ${projectName}`}
                        className="p-1 rounded border border-[#0000AA]/25 bg-[#F0F0FF] hover:bg-[#E4E4FF] text-[#0000AA] cursor-pointer"
                      >
                        <Plus size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="divide-y divide-slate-100 pl-4 pr-1.5 py-1 bg-white">
                    {projectJobs.length === 0 ? (
                      <div className="py-2 px-2 text-[11px] text-slate-400 italic">
                        No jobs added yet.
                      </div>
                    ) : (
                      projectJobs.map((job) => {
                        const isSelected = String(job.id) === String(selectedJobId);
                        const jobName = getJobName(job);
                        const jobNo = getFormattedJobNo(job);
                        const status = deriveJobPlanStatus(job);

                        return (
                          <div key={job.id} className="py-0.5">
                            <button
                              type="button"
                              onClick={() => onSelectJob(job)}
                              className={`w-full px-2.5 py-2 rounded-md flex items-start justify-between gap-2 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#F0F0FF] border border-[#0000AA]/30'
                                  : 'hover:bg-slate-50 border border-transparent'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <FileText
                                  size={13}
                                  className={`mt-0.5 shrink-0 ${isSelected ? 'text-[#0000AA]' : 'text-slate-400'}`}
                                />
                                <div className="min-w-0">
                                  <p
                                    className={`text-xs font-semibold truncate ${
                                      isSelected ? 'text-[#0000AA]' : 'text-slate-800'
                                    }`}
                                    title={jobName}
                                  >
                                    {jobName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono">
                                    Job No: {jobNo}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getPlanStatusBadgeClass(
                                  status
                                )}`}
                              >
                                {status}
                              </span>
                            </button>

                            {isSelected && onSelectSubSection && (
                              <div className="ml-6 mt-1 mb-1.5 pl-2.5 border-l border-slate-200 flex flex-wrap gap-1.5 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => onSelectSubSection('job')}
                                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                                >
                                  Job No: {jobNo}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectSubSection('department')}
                                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                                >
                                  Department Details
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onSelectSubSection('planning')}
                                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                                >
                                  Job Planning
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
