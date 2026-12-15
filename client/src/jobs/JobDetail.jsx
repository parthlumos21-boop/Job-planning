import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  Loader2, AlertTriangle, AlertCircle, Clock, BarChart3, Zap, History,
  MessageSquare, ArrowRightLeft, Upload, RotateCcw
} from 'lucide-react';
import { buildJobProgressData } from './jobProgress';
import {
  AssignOwnerModal, ReassignOwnerModal, ClarificationModal,
  CorrectionModal, ReleaseModal
} from './ControlCenterModals';
import SimpleHandoverModal from './SimpleHandoverModal';
import ReturnJobModal from './components/ReturnJobModal';
import DocumentPreviewModal from '../components/DocumentPreviewModal';
import DelayEventModal from '../components/timeline/DelayEventModal';
import UserJobDetail from './UserJobDetail';
import { isMarketingUser } from '../config/marketingFormConfig';
import {
  DEFAULT_DEPARTMENT_REQUIRED_FIELDS,
  getMissingDepartmentFields
} from '../config/departmentRequiredFields';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import JobHeaderBar from './components/job-detail/JobHeaderBar';
import JobWorkflowTracker from './components/job-detail/JobWorkflowTracker';
import CoreCommercialSpecs from './components/job-detail/CoreCommercialSpecs';
import RegisterFieldEditor from './components/job-detail/RegisterFieldEditor';
import ElectricalDesignPanel from './components/job-detail/ElectricalDesignPanel';
import { getDepartmentRegisters } from './components/job-detail/jobDetailConfig';
import HandoverInfoBar from './components/job-detail/HandoverInfoBar';
import ActivityHistoryModal, { ActivityEventItem } from './components/job-detail/ActivityHistoryModal';
import ClarificationCommentsCard from './components/job-detail/ClarificationCommentsCard';

const safeFileName = (name) => String(name || '').replace(/[^a-z0-9]/gi, '_').toLowerCase();

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [job, setJob] = useState(null);
  const [departmentRequiredFieldsMap, setDepartmentRequiredFieldsMap] = useState(DEFAULT_DEPARTMENT_REQUIRED_FIELDS);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);
  const [timelineData, setTimelineData] = useState({ events: [], stageDurations: {} });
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
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [overdueSchedules, setOverdueSchedules] = useState([]);
  const [delayModalItem, setDelayModalItem] = useState(null);
  const [delayReasons, setDelayReasons] = useState([]);
  const [submittingDelay, setSubmittingDelay] = useState(false);
  const quickUploadRef = useRef(null);

  const role = (user?.role || '').toLowerCase();
  const username = (user?.username || '').trim().toLowerCase();
  const isKeval = username === 'keval v shah' || username === 'keval' || username === 'kevalvshah';
  const isAdmin = role === 'admin' || role === 'executive' || role === 'superadmin' || isKeval;

  const activeDeptKey = useMemo(() => {
    const paramDept = (searchParams.get('department') || '').trim();
    const userDept = !isAdmin && Array.isArray(user?.departments) && user.departments.length > 0
      ? String(user.departments[0] || '').trim()
      : '';
    const raw = (paramDept || userDept || job?.currentDepartment || '').trim().toLowerCase();
    if (!raw) return 'marketing';
    if (raw.includes('market')) return 'marketing';
    if (raw.includes('mech')) return 'mechanical';
    if (raw.includes('elect') || raw.includes('design')) return 'design';
    if (raw.includes('purch') || raw.includes('proc')) return 'purchase';
    if (raw.includes('prod') || raw.includes('qc')) return 'production';
    if (raw.includes('disp')) return 'dispatch';
    return raw;
  }, [searchParams, isAdmin, user?.departments, job?.currentDepartment]);

  useEffect(() => {
    if (!activeDeptKey) return;
    let cancelled = false;
    api.get(`/departments/${encodeURIComponent(activeDeptKey)}/required-fields`)
      .then((res) => {
        if (!cancelled && Array.isArray(res.data?.fields) && res.data.fields.length > 0) {
          setDepartmentRequiredFieldsMap((prev) => ({
            ...prev,
            [activeDeptKey]: res.data.fields
          }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [activeDeptKey]);

  const activeRequiredFields = useMemo(
    () => departmentRequiredFieldsMap[activeDeptKey] || [],
    [departmentRequiredFieldsMap, activeDeptKey]
  );

  const missingDepartmentFields = useMemo(() => {
    if (!job) return [];
    return getMissingDepartmentFields(job, activeDeptKey, activeRequiredFields);
  }, [activeDeptKey, job, activeRequiredFields]);

  const handleOpenHandover = () => {
    if (missingDepartmentFields.length > 0) {
      setModalState(prev => ({ ...prev, clarificationOpen: true }));
      return;
    }
    setSimpleHandoverOpen(true);
  };

  const [viewMode, setViewMode] = useState('admin');

  const isStrictMarketingUser = isMarketingUser(user) && !isAdmin;
  const canEditMarketing = isAdmin || user?.departments?.includes('marketing') || isStrictMarketingUser;
  const canEditMechanical = isAdmin || (user?.departments || []).some(d => String(d).toLowerCase().includes('mech'));
  const canEditDesign = isAdmin || (user?.departments || []).some(d => {
    const s = String(d).toLowerCase();
    return s.includes('elect') || (s.includes('design') && !s.includes('mech'));
  });
  const canEditProduction = isAdmin || (user?.departments || []).some(d => {
    const s = String(d).toLowerCase();
    return s.includes('prod') || s.includes('qc') || s.includes('disp');
  });
  const canEditPurchase = isAdmin || (user?.departments || []).some(d => {
    const s = String(d).toLowerCase();
    return s.includes('purch') || s.includes('proc');
  });
  const mechanicalRegisters = useMemo(() => getDepartmentRegisters('mechanical'), []);
  const productionRegisters = useMemo(() => getDepartmentRegisters('production'), []);
  const purchaseRegisters = useMemo(() => getDepartmentRegisters('purchase'), []);

  const fetchJob = async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const res = await api.get(`/jobs/${id}`);
      setJob(res.data);
    } catch (err) {
      console.error('Failed to fetch job:', err);
      setJob(null);
      setErrorState({
        status: err.response?.status || null,
        message: err.response?.data?.detail || err.message || 'Unable to load this job record.'
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchTimeline = async () => {
    try {
      const res = await api.get(`/jobs/${id}/control/timeline`);
      setTimelineData({
        events: Array.isArray(res.data?.events) ? res.data.events : [],
        stageDurations: res.data?.stageDurations || {}
      });
    } catch (err) {
      console.warn('Could not load timeline:', err);
    }
  };

  const fetchOverdueSchedules = async (targetJob) => {
    const j = targetJob || job;
    if (!j?.jobNo && !j?.id) {
      setOverdueSchedules([]);
      return;
    }
    try {
      const res = await api.get('/analytics/overdue-summary', {
        params: { job: j.jobNo || j.id }
      });
      const ganttJobs = Array.isArray(res.data?.ganttJobs) ? res.data.ganttJobs : [];
      const matched = ganttJobs.find(
        (gj) =>
          (j.jobNo && String(gj.jobNo || '').toLowerCase() === String(j.jobNo).toLowerCase()) ||
          String(gj.jobId) === String(j.id)
      );
      const rawSchedules = Array.isArray(matched?.schedules) ? matched.schedules : [];
      const userDepts = (user?.departments || []).map((d) => String(d || '').toLowerCase().trim()).filter(Boolean);
      const todayStr = new Date().toISOString().slice(0, 10);

      const overdueList = rawSchedules
        .map((s) => {
          const dept = String(s.department || '').toLowerCase().trim();
          const jobLifecycleDone = String(j.lifecycleStatus || '').toLowerCase() === 'completed';
          const jobHasActualEnd = Boolean(j.actualEndAt);
          const deptMarkedDone =
            dept && String((j.departmentStatus || {})[dept] || '').toLowerCase() === 'completed';
          const rawStatus = String(s.status || '').toLowerCase();
          const overdueStatus = String(s.overdue_status || s.overdueStatus || '').toLowerCase();
          const isDone =
            jobLifecycleDone ||
            jobHasActualEnd ||
            deptMarkedDone ||
            overdueStatus === 'completed' ||
            overdueStatus === 'completed late' ||
            rawStatus === 'completed' ||
            rawStatus === 'closed' ||
            rawStatus === 'dispatched' ||
            Boolean(s.actual_completion_date || s.actualCompletionDate);
          if (isDone) return null;

          const origEnd = String(s.original_target_date || s.originalEndDate || s.planned_end_date || '').slice(0, 10);
          let overdueDays = Number(s.overdue_days ?? s.overdueDays ?? 0);
          if (overdueDays <= 0 && origEnd && origEnd < todayStr) {
            const diffMs = new Date(`${todayStr}T00:00:00Z`).getTime() - new Date(`${origEnd}T00:00:00Z`).getTime();
            overdueDays = Math.max(0, Math.floor(diffMs / 86400000));
          }
          const isOverdue = overdueStatus === 'overdue' || overdueDays > 0;
          if (!isOverdue) return null;

          if (!isAdmin && userDepts.length > 0 && dept && !userDepts.some((ud) => dept.includes(ud) || ud.includes(dept))) {
            return null;
          }

          return {
            id: s.id || s.schedule_id || s.scheduleId,
            job_id: j.id,
            department: dept || activeDeptKey || 'marketing',
            original_target_date: origEnd,
            overdue_days: Math.max(1, overdueDays)
          };
        })
        .filter((item) => item && item.id);

      setOverdueSchedules(overdueList);
    } catch {
      setOverdueSchedules([]);
    }
  };

  const handleOpenDelayModal = async (sched) => {
    try {
      const res = await api.get('/planning/delay-reasons');
      if (Array.isArray(res.data?.reasons)) {
        setDelayReasons(res.data.reasons);
      } else if (Array.isArray(res.data)) {
        setDelayReasons(res.data);
      }
    } catch {
      // fallback list handled inside DelayEventModal
    }
    setDelayModalItem(sched);
  };

  const handleSubmitDelay = async ({
    scheduleId,
    delayReasonId,
    delayReasonCode,
    delayReasonLabel,
    customReason,
    delayDays,
    delayRemarks,
    revisedEndDate,
    correctiveAction,
    responsiblePerson,
  }) => {
    try {
      setSubmittingDelay(true);
      await api.post(`/planning/schedules/${scheduleId}/delay-events`, {
        delay_reason_id: delayReasonId || null,
        delay_reason_code: delayReasonCode || '',
        delay_reason_label: delayReasonLabel || '',
        custom_reason: customReason || '',
        delay_days: delayDays,
        remarks: delayRemarks,
        revised_end_date: revisedEndDate || null,
        corrective_action: correctiveAction || '',
        responsible_person: responsiblePerson,
      });
      setDelayModalItem(null);
      await fetchOverdueSchedules(job);
      await fetchJob();
      await fetchTimeline();
    } catch (err) {
      alert(err?.response?.data?.detail || 'Failed to submit delay reason');
    } finally {
      setSubmittingDelay(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'admin') {
      fetchJob();
      fetchTimeline();
    }
    // eslint-disable-next-line
  }, [id, viewMode]);

  useEffect(() => {
    if (!job) return undefined;
    fetchOverdueSchedules(job);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchOverdueSchedules(job);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => fetchOverdueSchedules(job), 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
    // eslint-disable-next-line
  }, [job?.id, job?.jobNo, job?.lifecycleStatus, job?.actualEndAt, JSON.stringify(job?.departmentStatus || {}), isAdmin]);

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
    setTimeout(() => {
      fetchTimeline();
    }, 450);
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
        <Loader2 className="animate-spin text-[#C8102E]" size={28} />
        <span>Loading Job Planning Workspace...</span>
      </div>
    );
  }

  if (!job) {
    const isForbidden = errorState?.status === 403;
    const isNotFound = !errorState || errorState.status === 404;
    const title = isForbidden
      ? 'Access Restricted'
      : isNotFound
      ? 'Job Not Found'
      : 'Unable to Load Job';
    const description = isForbidden
      ? errorState.message
      : isNotFound
      ? 'This job does not exist or has been permanently removed.'
      : (errorState?.message || 'An unexpected error occurred while loading this job.');

    return (
      <div className="text-center py-14 px-4 bg-white rounded-xl border border-slate-200 shadow-2xs max-w-lg mx-auto my-10">
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
          <AlertTriangle size={22} />
        </div>
        <h3 className="text-base font-bold text-slate-800">{title}</h3>
        <p className="text-xs text-slate-500 mt-1">
          {description}
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              fetchJob();
              fetchTimeline();
            }}
            className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-4 py-2 bg-[#C8102E] hover:bg-[#9E0B22] text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const currentStage = (job.currentStage || 'INCOMING').toUpperCase();
  const isClarification = currentStage === 'NEEDS_CLARIFICATION';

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

      {/* 2. 4-STEP CONNECTED DEPARTMENT WORKFLOW TRACKER */}
      <JobWorkflowTracker
        currentStage={currentStage}
        job={job}
        activeDepartment={activeDeptKey}
        isAdmin={isAdmin}
        user={user}
        onJobUpdated={handleJobUpdated}
        onOpenHandover={handleOpenHandover}
        missingMarketingFields={missingDepartmentFields}
      />

      {/* 2B. HANDOVER INFORMATION (3-COLUMN SUMMARY) */}
      <HandoverInfoBar job={job} activeDepartment={activeDeptKey} />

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

      {/* 2. UPPER 2-COLUMN GRID: PRIMARY SPECS / MECHANICAL REGISTERS (LEFT) + SUMMARY / QUICK ACTIONS / ACTIVITY (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Design - Mechanical when viewing Mechanical, else Core Job & Commercial Specifications */}
        <section className="lg:col-span-8 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 sm:p-5 min-w-0">
          {activeDeptKey === 'mechanical' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Design - Mechanical
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Auto-saves on edit • Press Enter to move to next field
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {mechanicalRegisters.map((reg) => (
                  <RegisterFieldEditor
                    key={reg.key}
                    job={job}
                    department="mechanical"
                    registerName={reg.name}
                    fields={reg.fields}
                    canEdit={canEditMechanical}
                    onJobUpdated={handleJobUpdated}
                    requiredFields={activeRequiredFields}
                  />
                ))}
              </div>
            </div>
          ) : activeDeptKey === 'design' ? (
            <ElectricalDesignPanel
              job={job}
              canEdit={canEditDesign}
              onJobUpdated={handleJobUpdated}
              requiredFields={activeRequiredFields}
            />
          ) : activeDeptKey === 'production' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Production &amp; QC &amp; Dispatch
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hover to edit • Auto-saves on change • Press Enter to move to next field
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {productionRegisters.map((reg) => (
                  <RegisterFieldEditor
                    key={reg.key}
                    job={job}
                    department="production"
                    registerName={reg.name}
                    fields={reg.fields}
                    canEdit={canEditProduction}
                    onJobUpdated={handleJobUpdated}
                    requiredFields={activeRequiredFields}
                  />
                ))}
              </div>
            </div>
          ) : activeDeptKey === 'purchase' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Procurement Details
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hover to edit • Auto-saves on change • Press Enter to move to next field
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4">
                {purchaseRegisters.map((reg) => (
                  <RegisterFieldEditor
                    key={reg.key}
                    job={job}
                    department="purchase"
                    registerName={reg.name}
                    fields={reg.fields}
                    canEdit={canEditPurchase}
                    onJobUpdated={handleJobUpdated}
                    requiredFields={activeRequiredFields}
                  />
                ))}
              </div>
            </div>
          ) : (
            <CoreCommercialSpecs
              job={job}
              canEdit={canEditMarketing}
              onJobUpdated={handleJobUpdated}
              requiredFields={activeRequiredFields}
            />
          )}
        </section>

        {/* Right: Job Summary + Quick Actions + Activity & Updates */}
        <aside className="lg:col-span-4 space-y-4 min-w-0">
          {/* Job Summary */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <BarChart3 size={15} className="text-[#C8102E]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">Job Summary</h3>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Stage</span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20">
                  {currentStage.replace('_', ' ')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Priority</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  {job.priority || 'Normal'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <span className="text-slate-500">Planning Owner</span>
                <span className="font-semibold text-slate-900 truncate">{job.planningOwnerName || 'Unassigned'}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Responsible Engineer</span>
                <span className="font-semibold text-slate-900 truncate">{job.responsibleEnggName || 'Unassigned'}</span>
              </div>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Zap size={15} className="text-[#C8102E]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">Quick Actions</h3>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setModalState(prev => ({ ...prev, clarificationOpen: true }))}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E]/40 hover:bg-[#F8FAFC] text-slate-700 hover:text-[#C8102E] text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <MessageSquare size={13} />
                <span className="truncate">Clarification</span>
              </button>

              <button
                type="button"
                onClick={handleOpenHandover}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E]/40 hover:bg-[#F8FAFC] text-slate-700 hover:text-[#C8102E] text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <ArrowRightLeft size={13} />
                <span className="truncate">Handover</span>
              </button>

              <button
                type="button"
                onClick={() => quickUploadRef.current?.click()}
                disabled={uploadingFile}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E]/40 hover:bg-[#F8FAFC] text-slate-700 hover:text-[#C8102E] text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Upload size={13} />
                <span className="truncate">{uploadingFile ? 'Uploading...' : 'Upload Doc'}</span>
              </button>

              <button
                type="button"
                onClick={() => setReturnModalOpen(true)}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw size={13} />
                <span className="truncate">Return</span>
              </button>

              {overdueSchedules.map((sched) => (
                <button
                  key={sched.id}
                  type="button"
                  onClick={() => handleOpenDelayModal(sched)}
                  className="col-span-2 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <AlertCircle size={13} className="shrink-0" />
                  <span className="truncate">
                    Submit Delay Reason &mdash; {String(sched.department || '').toUpperCase()} ({sched.overdue_days}d overdue)
                  </span>
                </button>
              ))}

              <input
                ref={quickUploadRef}
                type="file"
                className="hidden"
                onChange={handleFileUpload}
              />
            </div>
          </div>

          {/* Activity & Updates */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <History size={15} className="text-[#C8102E] shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
                  Activity &amp; Updates
                </h3>
                {timelineData.events.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 shrink-0">
                    {timelineData.events.length}
                  </span>
                )}
              </div>
              {timelineData.events.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActivityModalOpen(true)}
                  className="text-[11px] font-bold text-[#C8102E] hover:underline shrink-0 cursor-pointer"
                >
                  View All
                </button>
              )}
            </div>
            {timelineData.events.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-1">Job created / planning pending.</p>
            ) : (
              <ul className="space-y-2.5">
                {timelineData.events.slice(0, 5).map((evt, idx) => (
                  <ActivityEventItem key={`${evt.type || 'evt'}-${evt.id || idx}`} evt={evt} />
                ))}
              </ul>
            )}
          </div>

          {/* Clarification & Comments */}
          <ClarificationCommentsCard
            jobId={job?.id || id}
            activeDeptKey={activeDeptKey}
            onCommentAdded={fetchTimeline}
          />
        </aside>
      </div>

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
          missingFields={missingDepartmentFields}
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
          fromDepartment={activeDeptKey}
          isOpen={simpleHandoverOpen}
          onClose={() => setSimpleHandoverOpen(false)}
          onSuccess={(updated) => {
            const nextJob = updated?.job || updated;
            if (nextJob && typeof nextJob === 'object') {
              setJob(prev => ({ ...prev, ...nextJob }));
            }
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

      <ReturnJobModal
        isOpen={returnModalOpen}
        jobId={job?.id || id}
        jobNo={job?.jobNo}
        onClose={() => setReturnModalOpen(false)}
        onSuccess={async () => {
          await fetchJob();
          await fetchTimeline();
        }}
      />

      <ActivityHistoryModal
        isOpen={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
        events={timelineData.events}
        jobNo={job?.jobNo || id}
      />

      {delayModalItem && (
        <DelayEventModal
          activeDelayModal={delayModalItem}
          delayReasons={delayReasons}
          jobId={job?.id || id}
          currentUser={user}
          onClose={() => setDelayModalItem(null)}
          onSubmit={handleSubmitDelay}
          submitting={submittingDelay}
        />
      )}
    </div>
  );
}
