import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';
import { cleanJobNo } from '../config/marketingFormConfig';
import { formatDateDMY } from '../utils/dateFormat';
import { X, Loader2, ChevronDown, Upload } from 'lucide-react';

const ALLOWED_EXTENSIONS = ['.pdf', '.dwg', '.dxf', '.png', '.jpg', '.jpeg', '.xlsx', '.xls', '.doc', '.docx'];
const MAX_FILE_BYTES = 15 * 1024 * 1024;

const HANDOVER_DEPARTMENTS = TRACKED_DEPARTMENTS.map((d) => ({
  key: d.key,
  label: d.label
}));

const HANDOVER_STATUS_OPTIONS = ['Approved', 'Submitted', 'N/A'];

const DESIGN_DELIVERABLE_ITEMS = [
  { key: 'ga', label: 'GA', trackPrefix: 'GA' },
  { key: 'sld', label: 'CS / SLD', trackPrefix: 'SLD' },
  { key: 'boq', label: 'BOM / Indenting', trackPrefix: 'BOQ' },
];

function getLatestRevisionInfo(job, trackPrefix) {
  const designFields = job?.fields?.design || job?.allDepartmentsData?.design || {};
  let latestRev = 0;
  let latestEndDate = '';
  for (let r = 0; r <= 10; r += 1) {
    const val = String(
      designFields[`Rev R${r} ${trackPrefix} End Date`] ||
      designFields[`Rev R${r} ${trackPrefix} END DATE`] ||
      ''
    ).trim();
    const hasStart = String(
      designFields[`Rev R${r} ${trackPrefix} Start Date`] ||
      designFields[`Rev R${r} ${trackPrefix} START DATE`] ||
      ''
    ).trim();
    if (val || hasStart || r === 0) {
      latestRev = r;
      if (val) latestEndDate = val.slice(0, 10);
    }
  }
  return { latestRev, latestEndDate };
}

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'design';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || s.includes('design')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  return s;
}

function getNextDepartmentKey(currentDept) {
  const cur = normalizeDeptKey(currentDept);
  const idx = HANDOVER_DEPARTMENTS.findIndex((d) => d.key === cur);
  if (idx >= 0 && idx < HANDOVER_DEPARTMENTS.length - 1) {
    return HANDOVER_DEPARTMENTS[idx + 1].key;
  }
  return HANDOVER_DEPARTMENTS[HANDOVER_DEPARTMENTS.length - 1]?.key || 'production';
}

export default function SimpleHandoverModal({
  job,
  fromDepartment = null,
  isOpen,
  onClose,
  onSuccess
}) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  const jobId = job?.id || job?.externalId || job?.external_id;
  const jobNoDisplay = cleanJobNo(job?.jobNo || job?.job_no || '');
  const panelDisplay = (() => {
    const direct = [
      job?.panelName,
      job?.panel_name,
      job?.fields?.marketing?.['Name of Panel'],
      job?.fields?.marketing?.['Panel Name'],
      job?.allDepartmentsData?.marketing?.['Name of Panel'],
      job?.allDepartmentsData?.marketing?.['Panel Name'],
    ]
      .map((v) => String(v || '').trim())
      .find(Boolean);
    if (direct) return direct;
    const sched =
      job?.fields?.marketing?.excelPanelSchedule ||
      job?.allDepartmentsData?.marketing?.excelPanelSchedule ||
      job?.excelPanelSchedule ||
      job?.excelPanelRows ||
      [];
    if (Array.isArray(sched) && sched.length > 0) {
      const cleanNo = String(jobNoDisplay || '').trim().toLowerCase();
      const row =
        (cleanNo && sched.find((r) => cleanJobNo(r?.jobNo || r?.job_no || '').toLowerCase() === cleanNo)) ||
        sched[0];
      const rowName = String(
        row?.panelName || row?.panel_name || row?.['Name of Panel'] || row?.['Panel Name'] || ''
      ).trim();
      if (rowName) return rowName;
    }
    return '';
  })();
  const customerDisplay = job?.clientName || job?.client_name || job?.customer || '';
  const projectDisplay = job?.projectName || job?.project_name || '';
  const urlDeptParam = searchParams.get('department');
  const fromDeptKey = normalizeDeptKey(
    fromDepartment || urlDeptParam || job?.currentDepartment || job?.current_department || 'marketing'
  );
  const fromDeptLabel = HANDOVER_DEPARTMENTS.find((d) => d.key === fromDeptKey)?.label || fromDeptKey;
  const latestHandover = job?.handoverSummary?.latestHandover || null;
  const currentRespEngg =
    fromDeptKey === 'mechanical'
      ? (latestHandover?.handedOverBy || latestHandover?.fromUser || latestHandover?.fromEngineer || 'Electrical Design')
      : (job?.responsibleEnggName || job?.responsible_engg_name || '');
  const assignedUserDisplay = String(user?.name || user?.username || '').trim() || '-';

  const [handoverStatus, setHandoverStatus] = useState('');
  const [targetDepartment, setTargetDepartment] = useState(() => getNextDepartmentKey(fromDeptKey));
  const [deptUsers, setDeptUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [selectedEngineers, setSelectedEngineers] = useState([]);
  const selectedEngineer = selectedEngineers.join(', ');

  const [receivedDate, setReceivedDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');

  // Documents State
  const [documents, setDocuments] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Electrical Design 3-Item Deliverable Handover State (GA, CS / SLD, BOM / Indenting)
  const isDesignSource = fromDeptKey === 'design';
  const [allActiveUsers, setAllActiveUsers] = useState([]);
  const [deliverableChecked, setDeliverableChecked] = useState({ ga: false, sld: false, boq: false });
  const [deliverableTargets, setDeliverableTargets] = useState({ ga: '', sld: '', boq: '' });
  const [deliverableEndDates, setDeliverableEndDates] = useState({ ga: '', sld: '', boq: '' });
  const [designDates, setDesignDates] = useState({
    drawingSubmissionDate: '',
    finalApprovedDate: '',
    bomReleasedDate: '',
    clientSubmissionDate: '',
    clientSubmissionRev: 0,
  });
  const [deliverableSavingKey, setDeliverableSavingKey] = useState(null);

  const savedDeliverableHandovers =
    job?.fields?.design?.designDeliverableHandovers ||
    job?.allDepartmentsData?.design?.designDeliverableHandovers ||
    {};

  const targetDeptKey = normalizeDeptKey(targetDepartment);

  const hasUnsavedChanges = Boolean(
    handoverStatus ||
    selectedEngineers.length > 0 ||
    receivedDate ||
    endDate ||
    notes.trim()
  );

  const handleSafeClose = () => {
    if (loading) return;
    if (hasUnsavedChanges && !window.confirm('Discard unsaved handover details?')) {
      return;
    }
    onClose();
  };

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleSafeClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Reset defaults when modal opens for a job (Handover Status starts empty — no default)
  useEffect(() => {
    if (!isOpen || !job) return;
    setHandoverStatus('');
    setTargetDepartment(getNextDepartmentKey(fromDeptKey));
    setSelectedEngineers([]);
    setReceivedDate('');
    setEndDate('');
    setNotes('');
    setError('');
    setAttemptedSubmit(false);

    if (fromDeptKey === 'design') {
      const nextDates = {};
      const nextTargets = {};
      const existingMap =
        job?.fields?.design?.designDeliverableHandovers ||
        job?.allDepartmentsData?.design?.designDeliverableHandovers ||
        {};
      DESIGN_DELIVERABLE_ITEMS.forEach((item) => {
        const { latestEndDate } = getLatestRevisionInfo(job, item.trackPrefix);
        nextDates[item.key] = existingMap?.[item.key]?.endDate || latestEndDate || '';
        nextTargets[item.key] = existingMap?.[item.key]?.handedOverTo || '';
      });
      setDeliverableEndDates(nextDates);
      setDeliverableTargets(nextTargets);
      setDeliverableChecked({ ga: false, sld: false, boq: false });
      setDeliverableSavingKey(null);
      const designFields = job?.fields?.design || job?.allDepartmentsData?.design || {};
      let latestPdfRev = 0;
      for (let r = 0; r <= 10; r += 1) {
        if (
          String(designFields[`Rev R${r} PDF`] || '').trim() ||
          String(designFields[`Client Submission Date R${r}`] || designFields[`CLIENT SUBMISSION DATE R${r}`] || '').trim()
        ) {
          latestPdfRev = r;
        }
      }
      setDesignDates({
        drawingSubmissionDate: String(designFields['Drawing Submission Date'] || '').slice(0, 10),
        finalApprovedDate: String(designFields['Final Approved Drawings Received Date'] || '').slice(0, 10),
        bomReleasedDate: String(designFields['BOM Released To Purchase'] || '').slice(0, 10),
        clientSubmissionDate: String(
          designFields[`Client Submission Date R${latestPdfRev}`] ||
          designFields[`CLIENT SUBMISSION DATE R${latestPdfRev}`] ||
          ''
        ).slice(0, 10),
        clientSubmissionRev: latestPdfRev,
      });
    }
  }, [isOpen, job, fromDeptKey]);

  // Load all active users when handing over from Electrical Design (3-item popup)
  useEffect(() => {
    if (!isOpen || !isDesignSource) return undefined;
    let active = true;
    api.get('/users')
      .then((res) => {
        if (!active) return;
        const raw = Array.isArray(res.data) ? res.data : (res.data?.users || []);
        const normalized = raw
          .map((u) => ({
            id: u.id ?? u._id ?? null,
            name: String(u.name || u.username || '').trim(),
            dept: normalizeDeptKey(Array.isArray(u.departments) ? u.departments[0] : u.department),
          }))
          .filter((u) => Boolean(u.name));
        setAllActiveUsers(normalized);
      })
      .catch(() => {
        if (active) setAllActiveUsers([]);
      });
    return () => {
      active = false;
    };
  }, [isOpen, isDesignSource]);

  const handleDesignDeliverableHandover = async (itemKeys) => {
    if (!jobId || !Array.isArray(itemKeys) || itemKeys.length === 0) return;

    setError('');
    setDeliverableSavingKey(itemKeys.length === 1 ? itemKeys[0] : 'bulk');
    setLoading(true);
    try {
      const nowIso = new Date().toISOString();
      const nextMap = { ...(savedDeliverableHandovers || {}) };
      const groupsByDept = new Map();

      for (const key of itemKeys) {
        const item = DESIGN_DELIVERABLE_ITEMS.find((i) => i.key === key);
        if (!item) continue;
        const targetDept = item.key === 'boq' ? 'purchase' : item.key === 'sld' ? 'production' : 'mechanical';
        const matchedTargetUser =
          allActiveUsers.find((u) => normalizeDeptKey(u.dept) === targetDept) || null;
        const endDateVal = String(deliverableEndDates[key] || '').trim();

        if (endDateVal) {
          const { latestRev } = getLatestRevisionInfo(job, item.trackPrefix);
          await api.patch(`/jobs/${jobId}/field`, {
            department: 'design',
            field: `Rev R${latestRev} ${item.trackPrefix} End Date`,
            value: endDateVal,
          });
        }

        nextMap[key] = {
          label: item.label,
          handedOverTo: targetDept,
          handedOverToName: matchedTargetUser?.name || '',
          handedOverAt: nowIso,
          targetDepartment: targetDept,
          endDate: endDateVal,
        };

        if (!groupsByDept.has(targetDept)) {
          groupsByDept.set(targetDept, {
            targetDept,
            targetUser: matchedTargetUser,
            labels: [],
          });
        }
        groupsByDept.get(targetDept).labels.push(item.label);
      }

      const dateFieldEntries = [
        ['Drawing Submission Date', String(designDates.drawingSubmissionDate || '').trim()],
        ['Final Approved Drawings Received Date', String(designDates.finalApprovedDate || '').trim()],
        ['BOM Released To Purchase', String(designDates.bomReleasedDate || '').trim()],
        [`Client Submission Date R${designDates.clientSubmissionRev || 0}`, String(designDates.clientSubmissionDate || '').trim()],
      ];
      for (const [fieldKey, fieldVal] of dateFieldEntries) {
        if (fieldVal) {
          await api.patch(`/jobs/${jobId}/field`, {
            department: 'design',
            field: fieldKey,
            value: fieldVal,
          });
        }
      }

      await api.patch(`/jobs/${jobId}/field`, {
        department: 'design',
        field: 'designDeliverableHandovers',
        value: nextMap,
      });

      let latestRes = null;
      for (const group of groupsByDept.values()) {
        const delivText = group.labels.join(', ');
        latestRes = await api.post(`/jobs/${jobId}/handover/submit`, {
          targetDepartment: group.targetDept,
          fromDepartment: 'design',
          targetAssignedUserName: group.targetUser?.name || '',
          targetAssignedUserId: group.targetUser?.id || undefined,
          responsibleEngineer: group.targetUser?.name || '',
          deliverables: group.labels,
          checklist: {
            coreVerified: true,
            poVerified: true,
            deliverables: group.labels,
            jobNo: jobNoDisplay || String(jobId),
            gaOnly: group.labels.length === 1 && group.labels[0] === 'GA',
          },
          notes: notes.trim() || `Handover from Electrical Design (${delivText}) to ${group.targetDept}`,
        });
      }

      setDeliverableChecked({ ga: false, sld: false, boq: false });
      if (onSuccess) onSuccess(latestRes?.data || job);
      if (itemKeys.length > 1 || DESIGN_DELIVERABLE_ITEMS.every((i) => Boolean(nextMap[i.key]?.handedOverAt))) {
        onClose();
      }
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to handover selected item(s).');
    } finally {
      setDeliverableSavingKey(null);
      setLoading(false);
    }
  };

  // Dynamically fetch active users for target department
  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;

    async function loadDeptUsers() {
      try {
        setUsersLoading(true);
        const res = await api.get(`/users?department=${targetDeptKey}`);
        const raw = Array.isArray(res.data) ? res.data : (res.data?.users || []);
        const names = raw
          .map((u) => (u.name || u.username || '').trim())
          .filter(Boolean);
        if (active) {
          setDeptUsers(Array.from(new Set(names)));
        }
      } catch {
        if (active) {
          setDeptUsers([]);
        }
      } finally {
        if (active) setUsersLoading(false);
      }
    }

    loadDeptUsers();
    return () => {
      active = false;
    };
  }, [isOpen, targetDeptKey]);

  const engineerOptions = useMemo(() => {
    return Array.from(new Set(deptUsers));
  }, [deptUsers]);

  // Auto-select first target-department engineer when options load
  useEffect(() => {
    if (!isOpen || engineerOptions.length === 0) return;
    setSelectedEngineers((prev) => (prev.length === 0 ? [engineerOptions[0]] : prev));
  }, [isOpen, targetDeptKey, engineerOptions]);

  // Fetch job documents
  useEffect(() => {
    if (!isOpen || !jobId) return undefined;
    let active = true;

    async function fetchDocuments() {
      try {
        setDocsLoading(true);
        const res = await api.get(`/jobs/${jobId}/documents`);
        if (!active) return;
        const fetched = Array.isArray(res.data) ? res.data : (res.data?.documents || []);
        setDocuments(fetched);
        setSelectedDocIds(fetched.map((d) => d.id));
      } catch (err) {
        console.warn('Could not fetch job documents:', err);
      } finally {
        if (active) setDocsLoading(false);
      }
    }

    fetchDocuments();
    return () => {
      active = false;
    };
  }, [isOpen, jobId]);

  const handleUploadDocument = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !jobId) return;

    for (const file of files) {
      const ext = `.${String(file.name.split('.').pop() || '').toLowerCase()}`;
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        setError(`Unsupported file type "${file.name}". Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`);
        e.target.value = '';
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`File "${file.name}" exceeds 15 MB limit.`);
        e.target.value = '';
        return;
      }
    }

    try {
      setUploadingDoc(true);
      setError('');
      for (const file of files) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('document_type', 'Specification Document');
        formData.append('department', fromDeptKey);

        const res = await api.post(`/jobs/${jobId}/documents/upload`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });

        if (res.data?.document) {
          setDocuments((prev) => [res.data.document, ...prev]);
          setSelectedDocIds((prev) => [res.data.document.id, ...prev]);
        }
      }
    } catch (err) {
      console.error('Failed to upload document:', err);
      setError(err.response?.data?.detail || 'Failed to upload document.');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const handleRemoveDoc = (e, docId) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
  };

  const handleReceivedDateChange = (val) => {
    setReceivedDate(val);
    if (val && endDate && endDate < val) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val) => {
    if (receivedDate && val && val < receivedDate) {
      setEndDate(receivedDate);
      return;
    }
    setEndDate(val);
  };

  const isStatusValid = HANDOVER_STATUS_OPTIONS.includes(handoverStatus);
  const isReceivedDateValid = Boolean(receivedDate);
  const isEngineersValid = selectedEngineers.length > 0;
  const isFormValid = isStatusValid && isReceivedDateValid && isEngineersValid;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setAttemptedSubmit(true);
    if (!isFormValid) return;
    if (endDate && endDate < receivedDate) {
      setError('End Date cannot be earlier than Final Approved Drawings Received Date.');
      return;
    }

    const targetLabel = HANDOVER_DEPARTMENTS.find((d) => d.key === targetDepartment)?.label || targetDepartment;
    if (!window.confirm(`Confirm handover of Job ${jobNoDisplay || jobId} to ${targetLabel} (${selectedEngineer})?`)) {
      return;
    }

    try {
      setLoading(true);
      setError('');

      const res = await api.post(`/jobs/${jobId}/workflow/handover`, {
        fromDepartment: fromDeptKey,
        targetDepartment,
        handoverStatus,
        responsibleEngineer: selectedEngineer,
        responsibleEngineers: selectedEngineers,
        receivedDate,
        endDate: endDate || undefined,
        handoverNote: notes.trim(),
        notes: notes.trim(),
        selectedDocumentIds: selectedDocIds,
        tasks: []
      });

      if (onSuccess) {
        onSuccess(res.data);
      }
      onClose();
    } catch (err) {
      const detail = err.response?.data?.detail || err.response?.data?.error || (typeof err.response?.data === 'string' ? err.response.data : '');
      console.error('Handover failed:', detail || err);
      setError(detail || 'Failed to submit handover. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !job) return null;

  const attachedDocuments = documents.filter((doc) => selectedDocIds.includes(doc.id));
  const nextDeptKey = getNextDepartmentKey(fromDeptKey);
  const allowedTargetDepartments = HANDOVER_DEPARTMENTS.filter((d) => d.key === nextDeptKey);

  const labelCls = 'block text-[10.5px] font-semibold text-slate-700 mb-1';
  const inputCls =
    'w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:border-[#C8102E]';
  const sectionTitleCls = 'text-[10.5px] font-bold uppercase tracking-wider text-slate-500';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Handover to Next Department"
      onClick={handleSafeClose}
      className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl border border-slate-200 w-full max-w-[760px] max-h-[calc(100vh-1rem)] sm:max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
              {projectDisplay || jobNoDisplay || 'Handover'}
            </h3>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            aria-label="Close"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body (Full-width compact sections, laptop-friendly scroll) */}
        <form id="simple-handover-form" onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5 bg-white">
          {error && (
            <div className="px-3 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-[#C8102E] font-medium">
              {error}
            </div>
          )}

          {/* 1. Job Information (Single Row on Desktop) */}
          <section className="rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 space-y-1.5">
            <h4 className={sectionTitleCls}>Job Information</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs [&>*]:min-w-0">
              <div>
                <span className="text-[10px] text-slate-500 block">Job Number</span>
                <span className="font-bold text-[#C8102E] truncate block" title={jobNoDisplay || String(jobId)}>{jobNoDisplay || jobId}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Panel Name</span>
                <span className="font-semibold text-slate-900 truncate block" title={panelDisplay || '-'}>{panelDisplay || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Assigned User</span>
                <span className="font-semibold text-slate-900 truncate block" title={assignedUserDisplay}>{assignedUserDisplay}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">From Department</span>
                <span className="font-semibold text-slate-900 truncate block" title={fromDeptLabel}>{fromDeptLabel}</span>
              </div>
            </div>
          </section>

          {/* 1B. Electrical Design 3-Item Deliverable Handover (GA, CS / SLD, BOM / Indenting) */}
          {isDesignSource && (
            <section className="rounded-lg border border-[#C8102E]/25 bg-red-50/30 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#C8102E]">
                    Handover
                  </h4>
                </div>
                {Object.values(deliverableChecked).some(Boolean) && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      handleDesignDeliverableHandover(
                        DESIGN_DELIVERABLE_ITEMS.filter((i) => deliverableChecked[i.key]).map((i) => i.key)
                      )
                    }
                    className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {deliverableSavingKey === 'bulk'
                      ? 'Handing over...'
                      : `Handover Selected (${Object.values(deliverableChecked).filter(Boolean).length})`}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end pt-1">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                    Drawing Submission Date <span className="text-[#C8102E]">*</span>
                  </label>
                  <input
                    type="date"
                    value={designDates.drawingSubmissionDate}
                    onChange={(e) =>
                      setDesignDates((prev) => ({ ...prev, drawingSubmissionDate: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                    Final Approved Drawings Received Date <span className="text-[#C8102E]">*</span>
                  </label>
                  <input
                    type="date"
                    value={designDates.finalApprovedDate}
                    onChange={(e) =>
                      setDesignDates((prev) => ({ ...prev, finalApprovedDate: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                    BOM Released To Purchase <span className="text-[#C8102E]">*</span>
                  </label>
                  <input
                    type="date"
                    value={designDates.bomReleasedDate}
                    onChange={(e) =>
                      setDesignDates((prev) => ({ ...prev, bomReleasedDate: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-700 mb-1">
                    Client Submission Date R{designDates.clientSubmissionRev || 0}
                  </label>
                  <input
                    type="date"
                    value={designDates.clientSubmissionDate}
                    onChange={(e) =>
                      setDesignDates((prev) => ({ ...prev, clientSubmissionDate: e.target.value }))
                    }
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 focus:outline-none focus:border-[#C8102E]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {DESIGN_DELIVERABLE_ITEMS.map((item) => {
                  const savedInfo = savedDeliverableHandovers?.[item.key] || null;
                  const isItemSaving = deliverableSavingKey === item.key;
                  const { latestRev } = getLatestRevisionInfo(job, item.trackPrefix);
                  const destLabel = item.key === 'boq' ? 'Purchase' : item.key === 'sld' ? 'Production' : 'Mechanical Design';
                  const destBadgeCls =
                    item.key === 'boq'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : item.key === 'sld'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-blue-50 border-blue-200 text-blue-800';
                  return (
                    <div
                      key={item.key}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 grid grid-cols-1 lg:grid-cols-[210px_1fr_175px] items-center gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(deliverableChecked[item.key])}
                            onChange={(e) =>
                              setDeliverableChecked((prev) => ({
                                ...prev,
                                [item.key]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 rounded accent-[#C8102E] cursor-pointer"
                          />
                          <span className="text-xs font-bold text-slate-900">{item.label}</span>
                        </label>
                        <span className={`inline-block ml-6 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${destBadgeCls}`}>
                          → {destLabel}{item.key === 'ga' && jobNoDisplay ? ` · Job: ${jobNoDisplay}` : ''}
                        </span>
                      </div>

                      <div className="flex-1">
                        <div>
                          <span className="text-[10px] font-semibold text-slate-500 block">
                            {`${item.label} R${latestRev} End Date`}
                          </span>
                          <input
                            type="date"
                            value={deliverableEndDates[item.key] || ''}
                            onChange={(e) =>
                              setDeliverableEndDates((prev) => ({
                                ...prev,
                                [item.key]: e.target.value,
                              }))
                            }
                            className="w-full h-7 px-2 border border-slate-300 rounded text-xs text-slate-800 bg-white"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 justify-end">
                        {savedInfo?.handedOverTo && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            Sent to {savedInfo.handedOverTo}
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleDesignDeliverableHandover([item.key])}
                          className="h-8 w-full lg:w-[168px] px-2.5 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          {isItemSaving ? 'Sending...' : `Handover ${item.label}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 2–6. Legacy generic sections (hidden for Electrical Design; shown for other departments) */}
          {!isDesignSource && (
            <>
          {/* 2. Handover Status * & Target Department */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="handover-status-select" className={labelCls}>
                Handover Status <span className="text-[#C8102E]">*</span>
              </label>
              <div className="relative">
                <select
                  id="handover-status-select"
                  value={handoverStatus}
                  onChange={(e) => setHandoverStatus(e.target.value)}
                  aria-required="true"
                  aria-invalid={attemptedSubmit && !isStatusValid}
                  className={`w-full h-8 pl-2.5 pr-8 appearance-none bg-white border rounded-md text-xs font-medium focus:outline-none cursor-pointer ${
                    attemptedSubmit && !isStatusValid
                      ? 'border-[#C8102E] text-slate-900'
                      : handoverStatus
                      ? 'border-slate-300 text-slate-900 focus:border-[#C8102E]'
                      : 'border-slate-300 text-slate-500 focus:border-[#C8102E]'
                  }`}
                >
                  <option value="">Select Handover Status</option>
                  {HANDOVER_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={13}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                />
              </div>
              {attemptedSubmit && !isStatusValid && (
                <p className="mt-1 text-[10.5px] font-medium text-[#C8102E]">
                  Please select a Handover Status.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="handover-target-dept" className={labelCls}>
                Target Department
              </label>
              <div className="relative">
                <select
                  id="handover-target-dept"
                  value={targetDepartment}
                  onChange={(e) => {
                    setTargetDepartment(e.target.value);
                    setSelectedEngineers([]);
                  }}
                  className={`${inputCls} appearance-none pr-8 cursor-pointer`}
                >
                  {allowedTargetDepartments.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={13}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                />
              </div>
            </div>
          </div>

          {/* 3. Destination & Owner — Responsible Engineer(s) (Full Width) */}
          <section className="pt-2.5 border-t border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10.5px] font-semibold text-slate-700">
                Responsible Engineer(s){usersLoading ? ' (Loading...)' : ''}
              </label>
              <button
                type="button"
                onClick={() => setSelectedEngineers([])}
                className="text-[10.5px] font-semibold text-[#C8102E] hover:underline cursor-pointer"
              >
                Clear ({selectedEngineers.length})
              </button>
            </div>
            <div
              className={`border rounded-md p-2.5 max-h-[96px] overflow-y-auto bg-white ${
                attemptedSubmit && !isEngineersValid ? 'border-[#C8102E]' : 'border-slate-300'
              }`}
            >
              {engineerOptions.length === 0 ? (
                <span className="text-xs text-slate-400">No engineers found</span>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-3 gap-y-1.5">
                  {engineerOptions.map((eng) => {
                    const isChecked = selectedEngineers.some((s) => s.toLowerCase() === eng.toLowerCase());
                    return (
                      <label
                        key={eng}
                        className="flex items-center gap-1.5 text-[11.5px] text-slate-800 cursor-pointer select-none min-w-0"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() =>
                            setSelectedEngineers((prev) =>
                              isChecked
                                ? prev.filter((s) => s.toLowerCase() !== eng.toLowerCase())
                                : [...prev, eng]
                            )
                          }
                          className="w-3.5 h-3.5 rounded accent-[#C8102E] border-slate-300 shrink-0 cursor-pointer"
                        />
                        <span className="truncate" title={eng}>
                          {eng}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
            {attemptedSubmit && !isEngineersValid && (
              <p className="mt-1 text-[10.5px] font-medium text-[#C8102E]">
                Please select at least one Responsible Engineer.
              </p>
            )}
          </section>

          {/* 4. Handover Details */}
          <section className="pt-2.5 border-t border-slate-200 space-y-2">
            <h4 className={sectionTitleCls}>Handover Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="handover-received-date" className={labelCls}>
                  Final Approved Drawings Received Date <span className="text-[#C8102E]">*</span>
                </label>
                <input
                  id="handover-received-date"
                  type="date"
                  value={receivedDate}
                  onChange={(e) => handleReceivedDateChange(e.target.value)}
                  aria-required="true"
                  aria-invalid={attemptedSubmit && !isReceivedDateValid}
                  className={`w-full h-8 px-2.5 bg-white border rounded-md text-xs text-slate-900 focus:outline-none ${
                    attemptedSubmit && !isReceivedDateValid
                      ? 'border-[#C8102E] focus:border-[#C8102E]'
                      : 'border-slate-300 focus:border-[#C8102E]'
                  }`}
                />
                {receivedDate && (
                  <p className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                    Selected: {formatDateDMY(receivedDate, '')}
                  </p>
                )}
                {attemptedSubmit && !isReceivedDateValid && (
                  <p className="mt-1 text-[10.5px] font-medium text-[#C8102E]">
                    Please select the Final Approved Drawings Received Date.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="handover-end-date" className={labelCls}>
                  End Date
                </label>
                <input
                  id="handover-end-date"
                  type="date"
                  min={receivedDate || undefined}
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* 5. Documents */}
          <section className="pt-2.5 border-t border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Attached Documents ({attachedDocuments.length})
              </span>
              <label className="inline-flex items-center gap-1 px-2.5 h-7 rounded-md bg-white border border-[#C8102E] text-[#C8102E] hover:bg-slate-50 text-[11px] font-semibold cursor-pointer transition-colors">
                {uploadingDoc ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />}
                <span>{uploadingDoc ? 'Uploading...' : '+ Upload Document'}</span>
                <input
                  type="file"
                  multiple
                  accept={ALLOWED_EXTENSIONS.join(',')}
                  className="hidden"
                  onChange={handleUploadDocument}
                  disabled={uploadingDoc}
                />
              </label>
            </div>

            {docsLoading ? (
              <div className="py-1.5 text-xs text-slate-400">Loading documents...</div>
            ) : attachedDocuments.length > 0 ? (
              <div className="space-y-1 max-h-20 overflow-y-auto">
                {attachedDocuments.map((doc) => {
                  const docName = doc.originalName || doc.fileName || `Document #${doc.id}`;
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-800"
                    >
                      <span className="truncate font-medium" title={docName}>
                        {docName}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleRemoveDoc(e, doc.id)}
                        aria-label="Remove document"
                        className="p-0.5 text-slate-400 hover:text-[#C8102E] cursor-pointer shrink-0"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* 6. Handover Note / Remarks */}
          <section className="pt-2.5 border-t border-slate-200">
            <label htmlFor="handover-remarks" className={labelCls}>
              Handover Note / Remarks
            </label>
            <textarea
              id="handover-remarks"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter handover remarks (if any)..."
              className="w-full h-[52px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-[#C8102E] resize-none"
            />
          </section>
            </>
          )}
        </form>

        {/* 7. Footer Actions */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0 bg-white">
          <button
            type="button"
            onClick={handleSafeClose}
            disabled={loading}
            className="h-8 px-4 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {!isDesignSource && (
            <button
              type="submit"
              form="simple-handover-form"
              disabled={loading || !isFormValid}
              className="h-8 px-4 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {loading && <Loader2 size={12} className="animate-spin" />}
              <span>{loading ? 'Handing Over...' : 'Hand Over'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
