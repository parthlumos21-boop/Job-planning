import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import ProjectJobTree from './ProjectJobTree';
import JobPlanningDetailsPanel from './JobPlanningDetailsPanel';
import JobPlanningListTable from './JobPlanningListTable';
import NewJobPlanModal from './NewJobPlanModal';
import AddJobsToProjectModal from './AddJobsToProjectModal';
import JobDetailsModal from './JobDetailsModal';

export default function ProjectJobPlanningView({ jobs = [], isAdmin = false, onRefresh }) {
  const navigate = useNavigate();
  const [selectedJob, setSelectedJob] = useState(null);
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [addJobsProject, setAddJobsProject] = useState('');
  const [detailJob, setDetailJob] = useState(null);

  const activeSelectedJob = useMemo(() => {
    if (!selectedJob) return null;
    return jobs.find((j) => String(j.id) === String(selectedJob.id)) || selectedJob;
  }, [jobs, selectedJob]);

  const handleViewDetails = (job) => {
    setDetailJob(job);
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
        </div>
      </div>

      {/* 2. Main Two-Column Layout (Project & Job Structure on Right) */}
      {(() => {
        const jobPlanningListEl = (
          <JobPlanningListTable
            jobs={jobs}
            onSelectJob={setSelectedJob}
            onViewDetails={handleViewDetails}
            onEditPlan={handleEditPlan}
          />
        );
        return (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 lg:order-1 min-w-0">
                {activeSelectedJob ? (
                  <JobPlanningDetailsPanel
                    job={activeSelectedJob}
                    isAdmin={isAdmin}
                    onViewDetails={handleViewDetails}
                    onEditPlan={handleEditPlan}
                    onRefresh={onRefresh}
                  />
                ) : (
                  jobPlanningListEl
                )}
              </div>
              <div className="lg:col-span-5 lg:order-2 min-w-0">
                <ProjectJobTree
                  jobs={jobs}
                  selectedJobId={activeSelectedJob?.id}
                  onSelectJob={setSelectedJob}
                  onOpenJob={(j) => {
                    const dept = encodeURIComponent((j.currentDepartment || j.targetDepartment || 'marketing').toLowerCase());
                    navigate(isAdmin ? `/admin/jobs/${j.id}?department=${dept}` : `/jobs/${j.id}?department=${dept}`);
                  }}
                  onAddJobToProject={(projectName) => setAddJobsProject(projectName)}
                />
              </div>
            </div>

            {activeSelectedJob && jobPlanningListEl}
          </>
        );
      })()}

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

      {/* 7. Job Details Pop-Up */}
      <JobDetailsModal
        isOpen={Boolean(detailJob)}
        onClose={() => setDetailJob(null)}
        job={detailJob}
        onOpenFullPage={(j) => {
          const dept = encodeURIComponent((j.currentDepartment || j.targetDepartment || 'marketing').toLowerCase());
          setDetailJob(null);
          navigate(isAdmin ? `/admin/jobs/${j.id}?department=${dept}` : `/jobs/${j.id}?department=${dept}`);
        }}
      />
    </div>
  );
}
