import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  Loader2, AlertTriangle, Clock, ShieldCheck, CheckSquare,
  UserCheck, History, Paperclip, Layers, RefreshCw, ArrowRightLeft
} from 'lucide-react';
import { buildJobProgressData } from './jobProgress';
import {
  AssignOwnerModal, ReassignOwnerModal, ClarificationModal,
  CorrectionModal, ReleaseModal
} from './ControlCenterModals';
import SimpleHandoverModal from './SimpleHandoverModal';
import DocumentPreviewModal from '../components/DocumentPreviewModal';
import UserJobDetail from './UserJobDetail';
import DynamicDepartmentTimeline from '../components/DynamicDepartmentTimeline';
import { isMarketingUser } from '../config/marketingFormConfig';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import { CHECKLIST_ITEMS } from './components/job-detail/jobDetailConfig';
import JobHeaderBar from './components/job-detail/JobHeaderBar';
import JobWorkflowTracker from './components/job-detail/JobWorkflowTracker';
import JobCollapsibleSection from './components/job-detail/JobCollapsibleSection';
import CoreCommercialSpecs from './components/job-detail/CoreCommercialSpecs';
import DepartmentRegisterWorkspace from './components/job-detail/DepartmentRegisterWorkspace';
import JobReadinessSection from './components/job-detail/JobReadinessSection';
import JobChecklistSection from './components/job-detail/JobChecklistSection';
import JobResponsibilitySection from './components/job-detail/JobResponsibilitySection';
import JobDocumentsSection from './components/job-detail/JobDocumentsSection';

const safeFileName = (name) => String(name || '').replace(/[^a-z0-9]/gi, '_').toLowerCase();

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openSections, setOpenSections] = useState({
    overview: true,
    readiness: false,
    checklist: false,
    responsibility: false,
    timeline: false,
    documents: false
  });
  const [timelineData, setTimelineData] = useState({ events: [], stageDurations: {} });
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);

  const [modalState, setModalState] = useState({
    assignOpen: false,
    reassignOpen: false,
    clarificationOpen: false,
    correctionOpen: false,
    releaseOpen: false
  });
  const [simpleHandoverOpen, setSimpleHandoverOpen] = useState(false);

  const isKeval = user?.username?.toLowerCase() === 'keval v shah';
  const isAdmin = user?.role === 'admin' || user?.role === 'executive' || isKeval;

  const [viewMode, setViewMode] = useState(!isAdmin ? 'user' : 'admin');

  const isStrictMarketingUser = isMarketingUser(user) && !isAdmin;
  const hasMarketingAccess = isAdmin || user?.departments?.includes('marketing') || isStrictMarketingUser;
  const canEditMarketing = isAdmin || user?.departments?.includes('marketing') || isStrictMarketingUser;
  const hasOtherAccess =
    !isStrictMarketingUser &&
    (isAdmin || (user?.departments && user.departments.some(d => d !== 'marketing')));

  const toggleSection = (key) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const fetchJob = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/jobs/${id}`);
      setJob(res.data);
    } catch (err) {
      console.error('Failed to fetch job:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTimeline = async () => {
    try {
      setTimelineLoading(true);
      const res = await api.get(`/jobs/${id}/control/timeline`);
      setTimelineData({
        events: res.data?.events || [],
        stageDurations: res.data?.stageDurations || {}
      });
    } catch (err) {
      console.warn('Could not load timeline:', err);
    } finally {
      setTimelineLoading(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'admin') {
      fetchJob();
      fetchTimeline();
    }
    // eslint-disable-next-line
  }, [id, viewMode]);

  if (viewMode === 'user') {
    return (
      <UserJobDetail
        onSwitchToAdmin={isAdmin ? () => setViewMode('admin') : null}
      />
    );
  }

  const handleJobUpdated = (jobId, department, field, value) => {
    setJob(prevJob => {
      if (!prevJob) return prevJob;
      const isCore = department === 'marketing';
      const updated = {
        ...prevJob,
        allDepartmentsData: {
          ...(prevJob.allDepartmentsData || {}),
          [department]: {
            ...((prevJob.allDepartmentsData || {})[department] || {}),
            [field]: value
          }
        },
        fields: {
          ...(prevJob.fields || {}),
          [department]: {
            ...((prevJob.fields || {})[department] || {}),
            [field]: value
          }
        }
      };

      if (isCore) {
        updated[field] = value;
        if (field === 'Job No.' || field === 'jobNo') updated.jobNo = value;
        if (field === 'Name of Panel' || field === 'panelName') updated.panelName = value;
        if (field === 'Customer Name' || field === 'clientName') updated.clientName = value;
        if (field === 'Responsible Engg. Name' || field === 'responsibleEnggName') updated.responsibleEnggName = value;
        if (field === 'Project Name' || field === 'projectName') updated.projectName = value;
        if (field === 'Qty.' || field === 'qty') updated.qty = value;
        if (field === 'Purchase Order' || field === 'poNo') updated.poNo = value;
        if (field === 'Purchase Order Date' || field === 'poDate') updated.poDate = value;
        if (field === 'Type of Industries' || field === 'typeOfIndustries') updated.typeOfIndustries = value;
        if (field === 'Type of Panel' || field === 'typeOfPanel') updated.typeOfPanel = value;
        if (field === 'Incomer Rating' || field === 'incomerRating') updated.incomerRating = value;
      }

      return updated;
    });
  };

  const handleToggleChecklist = async (itemKey, currentVerified) => {
    try {
      const res = await api.post(`/jobs/${id}/control/verify-item`, {
        itemKey,
        verified: !currentVerified
      });
      if (res.data?.job) {
        setJob(prev => ({ ...prev, ...res.data.job }));
        fetchTimeline();
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update checklist verification');
    }
  };

  const handleStartPlanning = async () => {
    try {
      const res = await api.post(`/jobs/${id}/control/start-planning`);
      if (res.data?.job) {
        setJob(prev => ({ ...prev, ...res.data.job }));
        fetchTimeline();
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to start planning');
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !job?.id) return;
    try {
      setUploadingFile(true);
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post(`/jobs/${job.id}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data?.attachments) {
        setJob(prev => ({ ...prev, attachments: res.data.attachments }));
        fetchTimeline();
      }
    } catch (err) {
      console.error('File upload failed:', err);
      alert('File upload failed. Please try again.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleModalSuccess = (updatedJob) => {
    if (updatedJob) {
      setJob(prev => ({ ...prev, ...updatedJob }));
    } else {
      fetchJob();
    }
    fetchTimeline();
  };

  const downloadProgressPDF = () => {
    if (!job) return;
    const progressData = buildJobProgressData(job);
    const rows = progressData.map(item => [
      item.name,
      item.filled,
      Math.max(item.total - item.filled, 0),
      item.total,
      `${item.progress}%`
    ]);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(20);
    doc.text('Job Planning Control Center - Progress Report', pageWidth / 2, 25, { align: 'center' });
    doc.setFontSize(13);
    doc.text(`Job No: ${job.jobNo || ''} • Panel: ${job.panelName || ''}`, pageWidth / 2, 35, { align: 'center' });
    doc.text(
      `Responsible Engg: ${job.responsibleEnggName || 'Unassigned'} • Planning Owner: ${job.planningOwnerName || 'Unassigned'}`,
      pageWidth / 2,
      43,
      { align: 'center' }
    );

    doc.autoTable({
      startY: 55,
      head: [['Department', 'Filled', 'Remaining', 'Total', 'Complete']],
      body: rows,
      styles: { fontSize: 12, cellPadding: 5 },
      headStyles: { fillColor: [0, 0, 170], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] }
    });
    doc.save(`job_planning_${safeFileName(job.jobNo || id)}.pdf`);
  };

  const downloadProgressExcel = async () => {
    if (!job) return;
    try {
      const jobId = job.id || job._id;
      const res = await api.get(`/export/xlsx?ids=${jobId}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `job_${safeFileName(job.jobNo || jobId)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Failed to download Excel report');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-2 text-xs text-slate-500">
        <Loader2 className="animate-spin text-[#0000AA]" size={28} />
        <span>Loading Job Planning Workspace...</span>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="text-center py-14 px-4 bg-white rounded-xl border border-slate-200 shadow-2xs max-w-lg mx-auto my-10">
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
          <AlertTriangle size={22} />
        </div>
        <h3 className="text-base font-bold text-slate-800">Job Not Found</h3>
        <p className="text-xs text-slate-500 mt-1">
          This job does not exist or has been permanently removed.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-4 px-4 py-2 bg-[#0000AA] hover:bg-[#000088] text-white rounded-lg text-xs font-semibold cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const currentStage = (job.currentStage || 'INCOMING').toUpperCase();
  const isClarification = currentStage === 'NEEDS_CLARIFICATION';

  const readinessChecks = [
    { label: 'Job Identifiers & Panel Code', ok: Boolean(job.jobNo && job.panelName) },
    { label: 'Client & Project Details', ok: Boolean(job.clientName) },
    { label: 'Commercial PO Date Verified', ok: Boolean(job.poDate) },
    { label: 'Responsible Engineer Assigned', ok: Boolean(job.responsibleEnggName) },
    { label: 'Planning Owner Assigned', ok: Boolean(job.planningOwnerName) },
    {
      label: 'Checklist Verification',
      ok: Boolean(job.handoverChecklist && Object.values(job.handoverChecklist).filter(Boolean).length >= 4)
    }
  ];
  const readinessCount = readinessChecks.filter(c => c.ok).length;
  const checklistVerifiedCount = CHECKLIST_ITEMS.filter(
    item => Boolean(job.handoverChecklist && job.handoverChecklist[item.key])
  ).length;

  return (
    <div className="space-y-4 pb-10">
      {/* 1. COMPACT JOB HEADER */}
      <JobHeaderBar
        job={job}
        currentStage={currentStage}
        isClarification={isClarification}
        isAdmin={isAdmin}
        onBack={() => navigate('/jobs/handover')}
        onSwitchToUserView={() => setViewMode('user')}
        onOpenModal={(key) => setModalState(prev => ({ ...prev, [key]: true }))}
        onStartPlanning={handleStartPlanning}
        onDownloadExcel={downloadProgressExcel}
        onDownloadPDF={downloadProgressPDF}
      />

      {/* 2. 6-STAGE WORKFLOW PROGRESS TRACKER */}
      <JobWorkflowTracker currentStage={currentStage} />

      {/* CONTEXT BANNERS */}
      {job.currentWaitingReason && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5">
          <Clock className="text-amber-600 shrink-0 mt-0.5" size={16} />
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
              Why is this job currently waiting?
            </h4>
            <p className="text-xs text-amber-900 mt-0.5 font-medium">{job.currentWaitingReason}</p>
          </div>
        </div>
      )}

      {isClarification && job.handoverReturnReason && (
        <div className="bg-rose-50 border border-rose-300 rounded-xl p-4 flex items-start gap-3">
          <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={18} />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-rose-900">Job Returned for Technical Clarification</h4>
            <p className="text-xs text-rose-800 mt-1 whitespace-pre-wrap font-medium">
              {job.handoverReturnReason}
            </p>
            <button
              type="button"
              onClick={() => setModalState(prev => ({ ...prev, correctionOpen: true }))}
              className="mt-2.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              Address Issues &amp; Submit Correction →
            </button>
          </div>
        </div>
      )}

      {/* 3. SIX ORGANIZED COLLAPSIBLE SECTIONS */}

      {/* SECTION 1: OVERVIEW & WORK (Expanded by default) */}
      <JobCollapsibleSection
        title="1. Overview & Work"
        subtitle="Core commercial specifications and department-wise planning registers"
        icon={Layers}
        isOpen={openSections.overview}
        onToggle={() => toggleSection('overview')}
      >
        <div className="space-y-6">
          {hasMarketingAccess && (
            <CoreCommercialSpecs
              job={job}
              canEdit={canEditMarketing}
              onJobUpdated={handleJobUpdated}
            />
          )}

          {hasOtherAccess && (
            <div className={hasMarketingAccess ? 'pt-5 border-t border-slate-200' : ''}>
              <DepartmentRegisterWorkspace
                job={job}
                user={user}
                isAdmin={isAdmin}
                onJobUpdated={handleJobUpdated}
              />
            </div>
          )}
        </div>
      </JobCollapsibleSection>

      {/* SECTION 2: PLANNING READINESS */}
      <JobCollapsibleSection
        title="2. Planning Readiness"
        subtitle="Prerequisites check before planning execution"
        icon={ShieldCheck}
        badge={`${readinessCount}/${readinessChecks.length}`}
        isOpen={openSections.readiness}
        onToggle={() => toggleSection('readiness')}
      >
        <JobReadinessSection readinessChecks={readinessChecks} readinessCount={readinessCount} />
      </JobCollapsibleSection>

      {/* SECTION 3: CHECKLIST VERIFICATION */}
      <JobCollapsibleSection
        title="3. Checklist Verification"
        subtitle="Mandatory and optional verification gates"
        icon={CheckSquare}
        badge={`${checklistVerifiedCount}/${CHECKLIST_ITEMS.length}`}
        isOpen={openSections.checklist}
        onToggle={() => toggleSection('checklist')}
      >
        <JobChecklistSection job={job} onToggleChecklist={handleToggleChecklist} />
      </JobCollapsibleSection>

      {/* SECTION 4: RESPONSIBILITY CHAIN */}
      <JobCollapsibleSection
        title="4. Responsibility Chain"
        subtitle="Accountability from submitter to target department"
        icon={UserCheck}
        isOpen={openSections.responsibility}
        onToggle={() => toggleSection('responsibility')}
      >
        <JobResponsibilitySection
          job={job}
          readinessCount={readinessCount}
          totalChecks={readinessChecks.length}
        />
      </JobCollapsibleSection>

      {/* SECTION 5: ACTIVITY TIMELINE & AUDIT */}
      <JobCollapsibleSection
        title="5. Activity Timeline & Audit"
        subtitle="Department timeline, stage duration analysis, and event audit trail"
        icon={History}
        badge={timelineData.events.length}
        isOpen={openSections.timeline}
        onToggle={() => toggleSection('timeline')}
      >
        <div className="space-y-4">
          <DynamicDepartmentTimeline jobId={job.id} user={user} onTimelineUpdated={fetchJob} />

          {isAdmin && (
            <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 text-white">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-blue-400" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Stage Duration Analysis (Admin Oversight)
                  </h4>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
                  Admin Only
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Incoming Stage</span>
                  <span className="text-sm font-bold text-white mt-1 block">
                    {timelineData.stageDurations?.incoming || '—'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Verification Stage</span>
                  <span className="text-sm font-bold text-white mt-1 block">
                    {timelineData.stageDurations?.verification || '—'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Waiting Assignment</span>
                  <span className="text-sm font-bold text-white mt-1 block">
                    {timelineData.stageDurations?.waitingAssignment || '—'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-slate-800/80 border border-slate-700">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Planning Active</span>
                  <span className="text-sm font-bold text-white mt-1 block">
                    {timelineData.stageDurations?.planningActive || '—'}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-blue-950/70 border border-blue-800 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 block">Total Elapsed</span>
                  <span className="text-sm font-bold text-blue-100 mt-1 block">
                    {timelineData.stageDurations?.total || 'In Progress'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Event Audit Trail */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900">Event Audit Trail (WHO → WHAT → WHY → WHEN)</h4>
                <p className="text-[11px] text-slate-500">
                  Immutable chronological history of stage transitions and assignments.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchTimeline}
                disabled={timelineLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <RefreshCw size={12} className={timelineLoading ? 'animate-spin' : ''} />
                <span>Refresh Log</span>
              </button>
            </div>

            {timelineData.events.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No events recorded yet. Transitions and assignments will be logged here.
              </div>
            ) : (
              <div className="space-y-2">
                {timelineData.events.map((evt, idx) => (
                  <div key={evt.id || idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200/70 flex items-start gap-2.5 text-xs">
                    <div className="p-1.5 rounded-lg bg-[#F0F0FF] text-[#0000AA] shrink-0 mt-0.5">
                      <ArrowRightLeft size={13} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-bold text-slate-900">
                          {(evt.action || evt.handover_type || 'EVENT').toUpperCase()}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {(evt.timestamp || evt.created_at)
                            ? new Date(evt.timestamp || evt.created_at).toLocaleString()
                            : '—'}
                        </span>
                      </div>

                      <div className="text-slate-600 mt-1 text-[11px]">
                        <strong>WHO:</strong>{' '}
                        <span className="font-semibold text-slate-900">
                          {evt.performedBy || evt.performed_by || evt.updated_by || 'Admin'}
                        </span>
                        {evt.to_user_name && (
                          <span>
                            {' '}→ Target: <strong className="text-slate-900">{evt.to_user_name}</strong>
                          </span>
                        )}
                      </div>

                      {evt.reason && (
                        <div className="text-slate-600 mt-0.5 text-[11px]">
                          <strong>WHY:</strong> {evt.reason}
                        </div>
                      )}

                      {evt.notes && (
                        <div className="bg-white p-2 rounded border border-slate-200 mt-1.5 font-mono text-[11px] text-slate-700 whitespace-pre-wrap">
                          {evt.notes}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </JobCollapsibleSection>

      {/* SECTION 6: DOCUMENTS & SPECIFICATIONS */}
      <JobCollapsibleSection
        title="6. Documents & Specifications"
        subtitle="Commercial Purchase Orders, SLD drawings, and attached files"
        icon={Paperclip}
        badge={job.attachments?.length || 0}
        isOpen={openSections.documents}
        onToggle={() => toggleSection('documents')}
      >
        <JobDocumentsSection
          job={job}
          uploadingFile={uploadingFile}
          onFileUpload={handleFileUpload}
          onPreviewFile={setPreviewFile}
        />
      </JobCollapsibleSection>

      {/* FORMAL ACTION MODALS */}
      {modalState.assignOpen && (
        <AssignOwnerModal
          job={job}
          isOpen={modalState.assignOpen}
          onClose={() => setModalState(prev => ({ ...prev, assignOpen: false }))}
          onSuccess={handleModalSuccess}
        />
      )}

      {modalState.reassignOpen && (
        <ReassignOwnerModal
          job={job}
          isOpen={modalState.reassignOpen}
          onClose={() => setModalState(prev => ({ ...prev, reassignOpen: false }))}
          onSuccess={handleModalSuccess}
        />
      )}

      {modalState.clarificationOpen && (
        <ClarificationModal
          job={job}
          isOpen={modalState.clarificationOpen}
          onClose={() => setModalState(prev => ({ ...prev, clarificationOpen: false }))}
          onSuccess={handleModalSuccess}
        />
      )}

      {modalState.correctionOpen && (
        <CorrectionModal
          job={job}
          isOpen={modalState.correctionOpen}
          onClose={() => setModalState(prev => ({ ...prev, correctionOpen: false }))}
          onSuccess={handleModalSuccess}
        />
      )}

      {modalState.releaseOpen && (
        <ReleaseModal
          job={job}
          isOpen={modalState.releaseOpen}
          onClose={() => setModalState(prev => ({ ...prev, releaseOpen: false }))}
          onSuccess={handleModalSuccess}
        />
      )}

      {simpleHandoverOpen && job && (
        <SimpleHandoverModal
          job={job}
          isOpen={simpleHandoverOpen}
          onClose={() => setSimpleHandoverOpen(false)}
          onSuccess={(updated) => {
            setJob(prev => ({ ...prev, ...updated }));
            fetchJob();
            fetchTimeline();
          }}
        />
      )}

      {previewFile && (
        <DocumentPreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
}
