import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  Loader2, AlertTriangle, AlertCircle, Clock,
  ArrowLeft, ArrowRightLeft, ChevronDown,
  Upload, RotateCcw, Download, FileText, MessageSquare
} from 'lucide-react';
import { formatDateDMY } from '../utils/dateFormat';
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
import { normalizeDepartmentKey } from '../config/workflowConfig';
import {
  DEFAULT_DEPARTMENT_REQUIRED_FIELDS,
  getMissingDepartmentFields
} from '../config/departmentRequiredFields';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import JobHeaderBar from './components/job-detail/JobHeaderBar';
import CoreCommercialSpecs from './components/job-detail/CoreCommercialSpecs';
import RegisterFieldEditor from './components/job-detail/RegisterFieldEditor';
import ElectricalDesignPanel from './components/job-detail/ElectricalDesignPanel';
import { getDepartmentRegisters } from './components/job-detail/jobDetailConfig';
import HandoverInfoBar from './components/job-detail/HandoverInfoBar';
import ActivityHistoryModal, { ActivityEventItem } from './components/job-detail/ActivityHistoryModal';
import ClarificationCommentsCard from './components/job-detail/ClarificationCommentsCard';
import JobDocumentsSection from './components/job-detail/JobDocumentsSection';
import DesignPlanningSection from './components/job-detail/DesignPlanningSection';
import ProjectJobTree from '../dashboard/components/job-planning/ProjectJobTree';
import AddJobsToProjectModal from '../dashboard/components/job-planning/AddJobsToProjectModal';

const safeFileName = (name) => String(name || '').replace(/[^a-z0-9]/gi, '_').toLowerCase();

export default function JobDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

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
  const [activeTab, setActiveTab] = useState('details'); // 'details' | 'design_plan' | 'documents'
  const [overdueSchedules, setOverdueSchedules] = useState([]);
  const [delayModalItem, setDelayModalItem] = useState(null);
  const [delayReasons, setDelayReasons] = useState([]);
  const [submittingDelay, setSubmittingDelay] = useState(false);
  const [allJobs, setAllJobs] = useState([]);
  const [addJobsProject, setAddJobsProject] = useState('');
  const quickUploadRef = useRef(null);

  const role = (user?.role || '').toLowerCase();
  const username = (user?.username || '').trim().toLowerCase();
  const isKeval = username === 'keval v shah' || username === 'keval' || username === 'kevalvshah';
  const isAdmin = role === 'admin' || role === 'executive' || role === 'superadmin' || isKeval;
  const isStrictMarketingUser = isMarketingUser(user) && !isAdmin;

  const activeDeptKey = useMemo(() => {
    if (isStrictMarketingUser) return 'marketing';
    const paramDept = (searchParams.get('department') || '').trim();
    const userDept = !isAdmin && Array.isArray(user?.departments) && user.departments.length > 0
      ? String(user.departments[0] || '').trim()
      : '';
    const raw = (paramDept || userDept || job?.currentDepartment || job?.targetDepartment || '').trim();
    if (!raw) return 'marketing';
    return normalizeDepartmentKey(raw);
  }, [searchParams, isAdmin, isStrictMarketingUser, user?.departments, job?.currentDepartment, job?.targetDepartment]);

  // Keep URL ?department=<key> dynamically synced (and force marketing for non-admin marketing users)
  useEffect(() => {
    if (!job || loading) return;
    const currentParam = (searchParams.get('department') || '').trim().toLowerCase();
    if (isStrictMarketingUser && currentParam !== 'marketing') {
      const next = new URLSearchParams(searchParams);
      next.set('department', 'marketing');
      setSearchParams(next, { replace: true });
      return;
    }
    if (!currentParam && activeDeptKey) {
      const next = new URLSearchParams(searchParams);
      next.set('department', activeDeptKey);
      setSearchParams(next, { replace: true });
    }
  }, [job, loading, activeDeptKey, isStrictMarketingUser, searchParams, setSearchParams]);

  const isDesignDept = !isStrictMarketingUser && (activeDeptKey === 'design' || activeDeptKey === 'mechanical');

  useEffect(() => {
    if (!isDesignDept && activeTab === 'design_plan') {
      setActiveTab('details');
    }
  }, [isDesignDept, activeTab]);

  // Real-time SSE updates for all authorized users & Admins (auto-refreshes without manual reload)
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token || !id) return undefined;
    let sseTimer = null;
    let eventSource = null;
    try {
      eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
      eventSource.onmessage = () => {
        clearTimeout(sseTimer);
        sseTimer = setTimeout(() => {
          fetchJob();
          fetchTimeline();
        }, 450);
      };
    } catch {
      // silent fallback to manual refresh
    }
    return () => {
      clearTimeout(sseTimer);
      if (eventSource) eventSource.close();
    };
  }, [id]);

  const refreshAllJobs = () => {
    return api.get('/jobs')
      .then((res) => {
        const list = res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
        setAllJobs(list);
      })
      .catch(() => {});
  };

  useEffect(() => {
    let active = true;
    api.get('/jobs')
      .then((res) => {
        if (!active) return;
        const list = res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
        setAllJobs(list);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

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
            overdue_days: Math.max(1, overdueDays),
            latestDelayReason: s.latestDelayReason || s.latest_delay_reason || s.delayReason || ''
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

  const events = Array.isArray(timelineData?.events) ? timelineData.events : [];
  const findEvent = (matcher) => events.find((e) => matcher(String(e?.action || e?.title || e?.type || '').toLowerCase()));
  const verifyEvt = findEvent((s) => s.includes('verify') || s.includes('verif'));
  const handoverEvt = findEvent((s) => s.includes('handover') || s.includes('hand_over') || s.includes('completed'));
  const acceptEvt = findEvent((s) => s.includes('accept') || s.includes('design_received'));

  const hStatus = String(job?.handoverStatus || '').toLowerCase();
  const isHandoverDone = Boolean(
    job?.handoverSummary?.hasHandover ||
    hStatus === 'submitted' ||
    hStatus === 'accepted' ||
    hStatus === 'completed' ||
    hStatus === 'handed_over' ||
    job?.departmentStatus?.marketing === 'completed'
  );
  const isVerified = Boolean(verifyEvt || isHandoverDone || currentStage !== 'INCOMING');
  const isDesignReceived = Boolean(
    hStatus === 'accepted' ||
    hStatus === 'completed' ||
    job?.departmentStatus?.design === 'in_progress' ||
    job?.departmentStatus?.design === 'completed'
  );

  const fmtEvtMeta = (evt, fallbackDept) => {
    if (!evt) return { date: '', by: '' };
    const ts = evt.timestamp || evt.createdAt || evt.date;
    const date = ts ? formatDateDMY(ts, '') : '';
    const byName = evt.performedBy || evt.user || evt.actor || '';
    const dept = evt.department || fallbackDept || '';
    const by = [byName, dept].filter(Boolean).join(' · ');
    return { date, by };
  };

  const createdMeta = {
    date: job?.createdAt ? formatDateDMY(job.createdAt, '') : '',
    by: [job?.createdByName || job?.createdBy, 'Marketing'].filter(Boolean).join(' · '),
  };
  const verifyMeta = fmtEvtMeta(verifyEvt, 'Marketing');
  const handoverMeta = {
    date: job?.handoverSummary?.latestHandover?.timestamp
      ? formatDateDMY(job.handoverSummary.latestHandover.timestamp, '')
      : fmtEvtMeta(handoverEvt, 'Marketing').date,
    by: [
      job?.handoverSummary?.latestHandover?.handedOverBy || handoverEvt?.performedBy || '',
      'Marketing',
    ].filter(Boolean).join(' · '),
  };
  const acceptMeta = fmtEvtMeta(acceptEvt, 'Design');

  const fourSteps = [
    {
      key: 'created',
      label: 'Project Created',
      done: true,
      active: !isVerified && !isHandoverDone,
      sub: createdMeta.date,
      by: createdMeta.by,
    },
    {
      key: 'verify',
      label: 'Verify Job',
      done: isVerified,
      active: !isVerified && currentStage === 'INCOMING',
      sub: isVerified ? (verifyMeta.date || 'Verified') : 'Pending',
      by: verifyMeta.by,
    },
    {
      key: 'handover',
      label: 'Completed & Handover',
      done: isHandoverDone,
      active: isVerified && !isHandoverDone,
      sub: isHandoverDone ? (handoverMeta.date || 'Handed Over') : 'Pending',
      by: handoverMeta.by,
    },
    {
      key: 'received',
      label: 'Design Received',
      done: isDesignReceived,
      active: isHandoverDone && !isDesignReceived,
      sub: isDesignReceived
        ? (acceptMeta.date || 'Accepted')
        : isHandoverDone
          ? 'Received – Pending Acceptance'
          : 'Pending',
      by: isDesignReceived ? acceptMeta.by : 'Design Department',
    },
  ].map((s) => {
    if (s.done) {
      return { ...s, dotCls: 'bg-emerald-500 border-emerald-500', textCls: 'text-emerald-700', lineActive: true };
    }
    if (s.active) {
      return { ...s, dotCls: 'bg-blue-600 border-blue-600', textCls: 'text-blue-700', lineActive: false };
    }
    return { ...s, dotCls: 'bg-white border-slate-300', textCls: 'text-slate-500', lineActive: false };
  });

  const canEditCurrentDept = activeDeptKey === 'mechanical'
    ? canEditMechanical
    : activeDeptKey === 'design'
      ? canEditDesign
      : activeDeptKey === 'production'
        ? canEditProduction
        : activeDeptKey === 'purchase'
          ? canEditPurchase
          : canEditMarketing;

  return (
    <div className="w-full space-y-4 pb-8">
      {/* 1. COMPACT JOB HEADER */}
      <JobHeaderBar
        job={job}
        currentStage={currentStage}
        isClarification={isClarification}
        isAdmin={isAdmin}
        onBack={() => navigate(isAdmin ? '/admin/my-tasks' : '/my-tasks')}
        onSwitchToUserView={() => setViewMode('user')}
        onOpenModal={(key) => setModalState(prev => ({ ...prev, [key]: true }))}
        onStartPlanning={handleStartPlanning}
        onDownloadExcel={downloadProgressExcel}
        onDownloadPDF={downloadProgressPDF}
      />

      {/* 2. TOP ROW: 4-STEP WORKFLOW BAR (LEFT) + BACK & HANDOVER TO BUTTONS (RIGHT) */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,72fr)_minmax(290px,28fr)] gap-3 items-stretch">
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 sm:px-6 py-3.5 overflow-x-auto">
          <div className="flex items-start justify-between min-w-[400px]">
            {fourSteps.map((step, idx) => (
              <div key={step.key} className="relative flex-1 flex flex-col items-center text-center">
                {idx < fourSteps.length - 1 && (
                  <div
                    className={`absolute top-[11px] left-1/2 w-full h-[2px] ${
                      step.lineActive ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )}
                <div className={`relative z-10 w-6 h-6 rounded-full border-2 flex items-center justify-center ${step.dotCls}`}>
                  {step.done && (
                    <span className="text-white text-[10px] font-bold leading-none">✓</span>
                  )}
                  {!step.done && step.active && (
                    <span className="w-2 h-2 rounded-full bg-white" />
                  )}
                </div>
                <span className="mt-1.5 text-xs font-bold text-slate-800 whitespace-nowrap">{step.label}</span>
                <span className={`text-[10.5px] font-semibold whitespace-nowrap ${step.textCls}`}>{step.sub}</span>
                {step.by && (
                  <span className="text-[9.5px] text-slate-400 truncate max-w-[140px]" title={step.by}>
                    {step.by}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 xl:justify-end">
          <button
            type="button"
            onClick={() => navigate(isAdmin ? '/admin/my-tasks' : '/my-tasks')}
            className="flex-1 xl:flex-initial h-10 px-3 rounded-lg bg-white hover:bg-red-50 text-[#C8102E] border border-[#C8102E]/35 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft size={13} />
            <span>Back to My Tasks</span>
          </button>

          <button
            type="button"
            onClick={handleOpenHandover}
            className="flex-1 xl:flex-initial h-10 px-3.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowRightLeft size={13} />
            <span>Handover To</span>
            <ChevronDown size={13} />
          </button>
        </div>
      </div>

      {/* 2B. HANDOVER INFORMATION */}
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

      {/* 3. FULL-WIDTH 72% / 28% TWO-COLUMN LAYOUT */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,72fr)_minmax(290px,28fr)] gap-4 items-start">
        {/* LEFT (~72%): Tabs + Active Department Content */}
        <div className="space-y-3 min-w-0">
          {/* Tab Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-0">
            <div className="flex items-center gap-1">
              {[
                { key: 'details', label: 'Job Details' },
                ...(isDesignDept ? [{ key: 'design_plan', label: 'Design Plan' }] : []),
                { key: 'documents', label: 'Documents' },
              ].map((t) => {
                const isActive = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`px-4 py-2 text-xs font-bold rounded-t-lg border border-b-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#C8102E] text-white border-[#C8102E]'
                        : 'bg-white text-slate-600 border-slate-200 hover:text-[#C8102E]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB CONTENT: JOB DETAILS */}
          {activeTab === 'details' && (
            <div className="space-y-2.5 min-w-0">
              {activeDeptKey === 'mechanical' ? (
                <div className="space-y-2.5">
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
              ) : activeDeptKey === 'design' ? (
                <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
                  <ElectricalDesignPanel
                    job={job}
                    canEdit={canEditDesign}
                    onJobUpdated={handleJobUpdated}
                    requiredFields={activeRequiredFields}
                  />
                </div>
              ) : activeDeptKey === 'production' ? (
                <div className="space-y-3.5">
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
              ) : activeDeptKey === 'purchase' ? (
                <div className="space-y-3.5">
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
              ) : (
                <CoreCommercialSpecs
                  job={job}
                  canEdit={canEditMarketing}
                  onJobUpdated={handleJobUpdated}
                  requiredFields={activeRequiredFields}
                />
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    fetchJob();
                    fetchTimeline();
                  }}
                  className="h-9 px-5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </div>
          )}

          {/* TAB CONTENT: DESIGN PLAN (Electrical & Mechanical Design Only) */}
          {isDesignDept && activeTab === 'design_plan' && (
            <DesignPlanningSection
              job={job}
              department={activeDeptKey}
              canEdit={canEditCurrentDept}
              onOpenHandover={handleOpenHandover}
              onTasksChanged={() => { fetchJob(); fetchTimeline(); }}
            />
          )}

          {/* TAB CONTENT: DOCUMENTS */}
          {activeTab === 'documents' && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
              <JobDocumentsSection
                job={job}
                uploadingFile={uploadingFile}
                onFileUpload={handleFileUpload}
                onPreviewFile={(file) => setPreviewFile(file)}
              />
            </div>
          )}
        </div>

        {/* RIGHT (~28%): Project & Job Structure, Quick Actions, Related Documents, Activity Timeline */}
        <aside className="space-y-4 min-w-0">
          <ProjectJobTree
            jobs={allJobs.length > 0 ? allJobs : (job ? [job] : [])}
            selectedJobId={job?.id}
            onOpenJob={(j) => {
              const dept = isStrictMarketingUser
                ? 'marketing'
                : encodeURIComponent((j.currentDepartment || j.targetDepartment || activeDeptKey || 'marketing').toLowerCase());
              navigate(isAdmin ? `/admin/jobs/${j.id}?department=${dept}` : `/jobs/${j.id}?department=${dept}`);
            }}
            onAddJobToProject={(projectName) => setAddJobsProject(projectName)}
          />

          {/* Quick Actions Card (Right Sidebar — Design-Specific for Electrical & Mechanical Only) */}
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5">
              <h3 className="text-sm font-bold text-white truncate">Quick Actions</h3>
            </div>
            <div className="p-3.5 space-y-2">
              {isDesignDept ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('design_plan')}
                    className="w-full h-8.5 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                  >
                    Design Plan
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('documents')}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer"
                    >
                      View Drawings
                    </button>
                    <button
                      type="button"
                      onClick={downloadProgressPDF}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Download size={12} />
                      <span className="truncate">Download Design</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => document.getElementById('job-comments-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="w-full h-8 px-3 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MessageSquare size={12} />
                    <span>Contact Design Team</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('documents')}
                        className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer"
                      >
                        View Drawings
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={downloadProgressPDF}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Download size={12} />
                      <span>Download Reports</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => document.getElementById('job-comments-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <MessageSquare size={12} />
                      <span>Contact Team</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickUploadRef.current?.click()}
                      disabled={uploadingFile}
                      className={`h-8 px-2 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${!isAdmin ? 'col-span-2' : ''}`}
                    >
                      <Upload size={12} />
                      <span>{uploadingFile ? 'Uploading...' : 'Upload Doc'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReturnModalOpen(true)}
                    className="w-full h-8 px-2.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Return Job</span>
                  </button>
                </>
              )}

              {overdueSchedules.map((sched) => (
                <div
                  key={sched.id}
                  className="rounded-lg border border-amber-300 bg-amber-50/70 p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="font-bold text-rose-700">
                      Overdue by {sched.overdue_days} {sched.overdue_days === 1 ? 'day' : 'days'}
                    </span>
                    {sched.original_target_date && (
                      <span className="font-medium text-slate-600 tabular-nums">
                        End: {formatDateDMY(sched.original_target_date)}
                      </span>
                    )}
                  </div>
                  {sched.latestDelayReason && (
                    <p className="text-[11px] text-slate-700 bg-white/80 rounded px-2 py-1 border border-amber-200/80 break-words">
                      <span className="font-semibold text-slate-900">Reason:</span> {sched.latestDelayReason}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenDelayModal(sched)}
                    className="w-full h-8 px-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <AlertCircle size={12} className="shrink-0" />
                    <span className="truncate">
                      {sched.latestDelayReason ? `Update Delay Reason (${sched.department})` : `Delay Reason (${sched.department})`}
                    </span>
                  </button>
                </div>
              ))}

              <input
                ref={quickUploadRef}
                type="file"
                className="hidden"
                onChange={handleFileUpload}
              />
            </div>
          </section>

          {/* Related Documents */}
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white truncate">Related Documents</h3>
              <button
                type="button"
                onClick={() => setActiveTab('documents')}
                className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer shrink-0"
              >
                View All →
              </button>
            </div>
            <div className="p-3.5">
              {!job.attachments || job.attachments.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-3">No documents attached.</p>
              ) : (
                <ul className="space-y-2">
                  {job.attachments.slice(0, 4).map((file, i) => (
                    <li
                      key={i}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/50 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => file.url && setPreviewFile(file)}
                        className="flex items-center gap-2 min-w-0 text-left hover:text-[#C8102E] cursor-pointer"
                      >
                        <FileText size={14} className="text-[#C8102E] shrink-0" />
                        <span className="truncate font-semibold text-slate-800">
                          {file.name || file.originalName || `Attachment #${i + 1}`}
                        </span>
                      </button>
                      {file.url && (
                        <a
                          href={file.url}
                          download={file.name || file.originalName}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-500 hover:text-[#C8102E] shrink-0"
                          title="Download"
                        >
                          <Download size={13} />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Activity Timeline */}
          <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white truncate">Activity Timeline</h3>
              {timelineData.events.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActivityModalOpen(true)}
                  className="text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline cursor-pointer shrink-0"
                >
                  View All →
                </button>
              )}
            </div>
            <div className="p-3.5">
              {timelineData.events.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-2 text-center">No activity logged yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {timelineData.events.slice(0, 5).map((evt, idx) => (
                    <ActivityEventItem key={`${evt.type || 'evt'}-${evt.id || idx}`} evt={evt} />
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Clarification & Comments (Right Sidebar — All Departments & Users) */}
          <div id="job-comments-section" className="scroll-mt-20">
            <ClarificationCommentsCard
              jobId={job?.id || id}
              activeDeptKey={activeDeptKey}
              onCommentAdded={fetchTimeline}
            />
          </div>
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
      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={allJobs.length > 0 ? allJobs : (job ? [job] : [])}
        onSaved={refreshAllJobs}
      />
    </div>
  );
}
