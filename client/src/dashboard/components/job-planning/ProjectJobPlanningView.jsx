import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, Briefcase, CalendarCheck2, Clock, Plus } from 'lucide-react';
import { getProjectName, deriveJobPlanStatus } from './jobPlanningUtils';
import ProjectJobTree from './ProjectJobTree';
import JobPlanningDetailsPanel from './JobPlanningDetailsPanel';
import JobPlanningListTable from './JobPlanningListTable';
import NewJobPlanModal from './NewJobPlanModal';
import AddJobsToProjectModal from './AddJobsToProjectModal';

export default function ProjectJobPlanningView({ jobs = [], isAdmin = false, onRefresh }) {
  const navigate = useNavigate();
  const [selectedJob, setSelectedJob] = useState(null);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [addJobsProject, setAddJobsProject] = useState('');

  const summary = useMemo(() => {
    const projectSet = new Set();
    let plannedCount = 0;
    let inProgressCount = 0;

    jobs.forEach((job) => {
      projectSet.add(getProjectName(job));
      const st = deriveJobPlanStatus(job);
      if (st === 'Planned') plannedCount += 1;
      if (st === 'In Progress') inProgressCount += 1;
    });

    return {
      totalProjects: projectSet.size,
      totalJobs: jobs.length,
      plannedJobs: plannedCount,
      inProgressJobs: inProgressCount
    };
  }, [jobs]);

  const activeSelectedJob = useMemo(() => {
    if (!selectedJob) return null;
    return jobs.find((j) => String(j.id) === String(selectedJob.id)) || selectedJob;
  }, [jobs, selectedJob]);

  const handleViewDetails = (job) => {
    const dept = encodeURIComponent((job.currentDepartment || job.targetDepartment || 'marketing').toLowerCase());
    navigate(isAdmin ? `/admin/jobs/${job.id}?department=${dept}` : `/jobs/${job.id}?department=${dept}`);
  };

  const handleEditPlan = (job) => {
    setEditingJob(job);
    setPlanModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* 1. Main Dashboard Header */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
          Project Job Planning
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(isAdmin ? '/admin/jobs/new' : '/jobs/new')}
            className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} />
            <span>New Job</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingJob(null);
              setPlanModalOpen(true);
            }}
            className="h-8 px-3.5 rounded-lg bg-[#0000AA] hover:bg-[#000088] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} />
            <span>New Job Plan</span>
          </button>
        </div>
      </div>

      {/* 2. Project Overview (4 Compact Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">Total Projects</span>
            <span className="text-xl font-bold text-slate-900 mt-0.5 block">{summary.totalProjects}</span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            <FolderKanban size={16} />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">Total Jobs</span>
            <span className="text-xl font-bold text-slate-900 mt-0.5 block">{summary.totalJobs}</span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#0000AA] flex items-center justify-center">
            <Briefcase size={16} />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">Planned Jobs</span>
            <span className="text-xl font-bold text-slate-900 mt-0.5 block">{summary.plannedJobs}</span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            <CalendarCheck2 size={16} />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">In Progress Jobs</span>
            <span className="text-xl font-bold text-[#0000AA] mt-0.5 block">{summary.inProgressJobs}</span>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#EEF4FF] text-[#0000AA] flex items-center justify-center">
            <Clock size={16} />
          </div>
        </div>
      </div>

      {/* 3. Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 min-w-0">
          <ProjectJobTree
            jobs={jobs}
            selectedJobId={activeSelectedJob?.id}
            onSelectJob={setSelectedJob}
            onAddJobToProject={(projectName) => setAddJobsProject(projectName)}
          />
        </div>
        <div className="lg:col-span-7 min-w-0">
          <JobPlanningDetailsPanel
            job={activeSelectedJob}
            isAdmin={isAdmin}
            onViewDetails={handleViewDetails}
            onEditPlan={handleEditPlan}
            onRefresh={onRefresh}
          />
        </div>
      </div>

      {/* 4. Job Planning List */}
      <JobPlanningListTable
        jobs={jobs}
        onSelectJob={setSelectedJob}
        onViewDetails={handleViewDetails}
        onEditPlan={handleEditPlan}
      />

      {/* 5. New / Edit Job Plan Modal */}
      <NewJobPlanModal
        isOpen={planModalOpen}
        onClose={() => {
          setPlanModalOpen(false);
          setEditingJob(null);
        }}
        jobs={jobs}
        initialJob={editingJob}
        onSaved={onRefresh}
      />

      {/* 6. Add Job(s) to Project Pop-Up */}
      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={jobs}
        onSaved={onRefresh}
      />
    </div>
  );
}
