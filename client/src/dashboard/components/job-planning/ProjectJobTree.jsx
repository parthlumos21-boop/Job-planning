import React, { useState, useMemo } from 'react';
import { Folder, FolderOpen, ChevronRight, ChevronDown, FileText, Plus } from 'lucide-react';
import {
  getProjectName,
  getJobName,
  getFormattedJobNo,
  deriveJobPlanStatus,
  getPlanStatusBadgeClass,
} from './jobPlanningUtils';

export default function ProjectJobTree({
  jobs = [],
  projects = [],
  selectedJobId,
  onSelectJob,
  onOpenJob,
  onSelectSubSection,
  onAddJobToProject,
}) {
  // Normalize project keys (.trim().toLowerCase()) and deduplicate jobs by unique id
  const projectGroups = useMemo(() => {
    const map = new Map();
    const seenJobIds = new Set();

    projects.forEach((p) => {
      const displayName = String(p?.name || '').trim();
      const key = displayName.toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, {
          key,
          projectName: displayName,
          projectMeta: p,
          jobs: [],
        });
      }
    });

    jobs.forEach((job) => {
      const jobId = job?.id ?? job?._id;
      if (jobId !== undefined && jobId !== null) {
        const idStr = String(jobId);
        if (seenJobIds.has(idStr)) return;
        seenJobIds.add(idStr);
      }

      const rawName = String(getProjectName(job) || 'Unassigned Project').trim();
      const key = rawName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          key,
          projectName: rawName,
          projectMeta: { name: rawName, status: 'Active' },
          jobs: [],
        });
      }
      map.get(key).jobs.push(job);
    });

    return Array.from(map.values());
  }, [jobs, projects]);

  const [collapsedProjects, setCollapsedProjects] = useState({});

  const toggleProject = (projectKey) => {
    setCollapsedProjects((prev) => ({
      ...prev,
      [projectKey]: !prev[projectKey],
    }));
  };

  const handleJobClick = (job) => {
    if (onOpenJob) {
      onOpenJob(job);
      return;
    }
    onSelectJob?.(job);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col min-w-0">
      {/* Header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 truncate">
          Project &amp; Job Structure
        </h2>
        <span className="text-[11px] font-semibold text-slate-500 shrink-0 whitespace-nowrap">
          {projectGroups.length} Project{projectGroups.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Expandable Folder Cards */}
      <div className="p-2.5 sm:p-3 max-h-[520px] overflow-y-auto space-y-2">
        {projectGroups.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No projects or jobs found.
          </div>
        ) : (
          projectGroups.map(({ key, projectName, jobs: projectJobs }) => {
            const isExpanded = !collapsedProjects[key];
            return (
              <div
                key={key}
                className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs"
              >
                {/* Project Header */}
                <div className="px-3 py-2.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between gap-2 transition-colors min-h-[42px]">
                  <button
                    type="button"
                    onClick={() => toggleProject(key)}
                    aria-expanded={isExpanded}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                  >
                    {isExpanded ? (
                      <ChevronDown size={15} className="text-slate-500 shrink-0" />
                    ) : (
                      <ChevronRight size={15} className="text-slate-500 shrink-0" />
                    )}
                    {isExpanded ? (
                      <FolderOpen size={16} className="text-[#C8102E] shrink-0" />
                    ) : (
                      <Folder size={16} className="text-[#C8102E] shrink-0" />
                    )}
                    <span
                      className="text-xs sm:text-[13px] font-bold text-slate-900 truncate"
                      title={projectName}
                    >
                      {projectName}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10.5px] sm:text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums">
                      {projectJobs.length} Job{projectJobs.length === 1 ? '' : 's'}
                    </span>
                    {onAddJobToProject && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddJobToProject(projectName);
                        }}
                        title={`Add job under ${projectName}`}
                        aria-label={`Add job under ${projectName}`}
                        className="w-6 h-6 rounded-md border border-[#C8102E]/35 bg-white hover:bg-red-50 text-[#C8102E] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <Plus size={13} strokeWidth={2.3} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Job List */}
                {isExpanded && (
                  <div className="divide-y divide-slate-100 px-2 py-1 bg-white border-t border-slate-100">
                    {projectJobs.length === 0 ? (
                      <div className="py-2.5 px-2.5 text-[11px] text-slate-400 italic">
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
                              onClick={() => handleJobClick(job)}
                              className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-red-50/50 border border-[#C8102E]/25'
                                  : 'hover:bg-slate-50 border border-transparent'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <FileText
                                  size={14}
                                  className={`mt-0.5 shrink-0 ${
                                    isSelected ? 'text-[#C8102E]' : 'text-slate-400'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <p
                                    className={`text-xs font-semibold truncate ${
                                      isSelected ? 'text-[#C8102E]' : 'text-slate-800'
                                    }`}
                                    title={jobName}
                                  >
                                    {jobName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 font-mono truncate">
                                    Job No: {jobNo}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${getPlanStatusBadgeClass(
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
