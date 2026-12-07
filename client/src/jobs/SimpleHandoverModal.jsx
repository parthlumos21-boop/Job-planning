import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';
import { DEPARTMENT_USER_OPTIONS } from './departmentUserOptions';
import { cleanJobNo } from '../config/marketingFormConfig';
import {
  X, Send, CheckCircle2, AlertCircle, Loader2, ArrowRightLeft,
  Upload, FileText, FileSpreadsheet, Image as ImageIcon, Eye, Download
} from 'lucide-react';
import DocumentPreviewModal from '../components/DocumentPreviewModal';

function getDocumentIcon(doc) {
  const name = String(doc?.originalName || doc?.fileName || '').toLowerCase();
  if (/\.(png|jpe?g|webp|gif|bmp|svg)$/.test(name)) {
    return <ImageIcon size={14} className="text-[#0000AA] shrink-0" />;
  }
  if (/\.(xlsx?|csv)$/.test(name)) {
    return <FileSpreadsheet size={14} className="text-emerald-600 shrink-0" />;
  }
  return <FileText size={14} className="text-[#0000AA] shrink-0" />;
}

const HANDOVER_DEPARTMENTS = [
  ...TRACKED_DEPARTMENTS.map((d) => ({ key: d.key, label: d.label })),
  { key: 'dispatch', label: 'Dispatch' }
];

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'design';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || s.includes('design')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod') || s.includes('qc')) return 'production';
  return s;
}

function getNextDepartmentKey(currentDept) {
  const cur = normalizeDeptKey(currentDept);
  const idx = HANDOVER_DEPARTMENTS.findIndex((d) => d.key === cur);
  if (idx >= 0 && idx < HANDOVER_DEPARTMENTS.length - 1) {
    return HANDOVER_DEPARTMENTS[idx + 1].key;
  }
  return 'design';
}

function buildDynamicTaskTemplate(deptKey, jobNo, panelName, clientName) {
  const prefix = jobNo ? `${jobNo}: ` : '';
  const context = [panelName, clientName].filter(Boolean).join(' — ');
  const templates = {
    marketing: {
      title: `${prefix}Commercial & Specification Review`,
      instructions: `Review customer specs and commercial terms${context ? ` for ${context}` : ''}.`
    },
    design: {
      title: `${prefix}Electrical GA & Single Line Diagram`,
      instructions: `Review specifications and prepare baseline electrical drawings${context ? ` for ${context}` : ''}.`
    },
    mechanical: {
      title: `${prefix}3D Enclosure & Busbar Routing Layout`,
      instructions: `Verify mechanical clearances, cutout dimensions, and mounting details${context ? ` for ${context}` : ''}.`
    },
    purchase: {
      title: `${prefix}BOM Verification & PO Processing`,
      instructions: `Source switchgear and components as per approved BOM${context ? ` for ${context}` : ''}.`
    },
    production: {
      title: `${prefix}Panel Fabrication, Wiring & QC Testing`,
      instructions: `Assemble panel, complete wiring, and conduct routine QC testing${context ? ` for ${context}` : ''}.`
    },
    dispatch: {
      title: `${prefix}Final Packing & Dispatch Clearance`,
      instructions: `Verify packing list, inspection clearance, and dispatch schedule${context ? ` for ${context}` : ''}.`
    }
  };
  return templates[deptKey] || templates.design;
}

function defaultTargetDate(job) {
  const candidate = job?.stageDueDate || job?.deliveryDate || job?.plannedEndAt;
  if (candidate) {
    const d = new Date(candidate);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  }
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.toISOString().split('T')[0];
}

export default function SimpleHandoverModal({
  job,
  isOpen,
  onClose,
  onSuccess
}) {
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const jobId = job?.id || job?.externalId || job?.external_id;
  const jobNoDisplay = cleanJobNo(job?.jobNo || job?.job_no || '');
  const panelDisplay = job?.panelName || job?.panel_name || '';
  const customerDisplay = job?.clientName || job?.client_name || job?.customer || '';
  const currentRespEngg = job?.responsibleEnggName || job?.responsible_engg_name || '';
  const urlDeptParam = searchParams.get('department');
  const fromDeptKey = normalizeDeptKey(urlDeptParam || job?.currentDepartment || job?.current_department || 'marketing');
  const fromDeptLabel = HANDOVER_DEPARTMENTS.find((d) => d.key === fromDeptKey)?.label || fromDeptKey;

  const [targetDepartment, setTargetDepartment] = useState(() => getNextDepartmentKey(fromDeptKey));
  const [deptUsers, setDeptUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [selectedEngineers, setSelectedEngineers] = useState(() =>
    currentRespEngg ? currentRespEngg.split(',').map((s) => s.trim()).filter(Boolean) : []
  );
  const selectedEngineer = selectedEngineers.join(', ');
  const [notes, setNotes] = useState('Technical package ready for receiving department review.');

  // Documents State
  const [documents, setDocuments] = useState([]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);

  // Task State
  const [includeTask, setIncludeTask] = useState(true);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignedUser, setTaskAssignedUser] = useState('');
  const [taskTargetDate, setTaskTargetDate] = useState(() => defaultTargetDate(job));
  const [taskEstimatedHours, setTaskEstimatedHours] = useState('8');
  const [taskInstructions, setTaskInstructions] = useState('');

  const targetDeptKey = normalizeDeptKey(targetDepartment);

  // Reset defaults when modal opens for a job
  useEffect(() => {
    if (!isOpen || !job) return;
    setTargetDepartment(getNextDepartmentKey(job?.currentDepartment || job?.current_department));
    const rawEng = job?.responsibleEnggName || job?.responsible_engg_name || '';
    setSelectedEngineers(rawEng ? rawEng.split(',').map((s) => s.trim()).filter(Boolean) : []);
    setTaskTargetDate(defaultTargetDate(job));
    setError('');
    setSuccess('');
  }, [isOpen, job]);

  // Dynamically fetch active users for target department
  useEffect(() => {
    if (!isOpen) return;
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
          const fallback = DEPARTMENT_USER_OPTIONS[targetDeptKey] || [];
          const merged = Array.from(new Set([...names, ...(names.length === 0 ? fallback : [])]));
          setDeptUsers(merged);
        }
      } catch {
        if (active) {
          setDeptUsers(DEPARTMENT_USER_OPTIONS[targetDeptKey] || []);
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
    const set = new Set(deptUsers);
    if (currentRespEngg) set.add(currentRespEngg);
    return Array.from(set);
  }, [deptUsers, currentRespEngg]);

  // Auto-select engineer if current selection is empty
  useEffect(() => {
    if (!selectedEngineer && engineerOptions.length > 0) {
      setSelectedEngineer(engineerOptions[0]);
    }
  }, [engineerOptions, selectedEngineer]);

  // Sync taskAssignedUser with selectedEngineer
  useEffect(() => {
    if (selectedEngineer) {
      setTaskAssignedUser(selectedEngineer);
    }
  }, [selectedEngineer]);

  // Dynamically build job-aware task defaults when target department or job changes
  useEffect(() => {
    const tpl = buildDynamicTaskTemplate(targetDeptKey, jobNoDisplay, panelDisplay, customerDisplay);
    setTaskTitle(tpl.title);
    setTaskInstructions(tpl.instructions);
  }, [targetDeptKey, jobNoDisplay, panelDisplay, customerDisplay]);

  // Fetch job documents
  useEffect(() => {
    if (!isOpen || !jobId) return;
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
    const file = e.target.files?.[0];
    if (!file || !jobId) return;

    try {
      setUploadingDoc(true);
      setError('');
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
    } catch (err) {
      console.error('Failed to upload document:', err);
      setError(err.response?.data?.detail || 'Failed to upload document.');
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  };

  const toggleDocSelection = (docId) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handlePreviewDoc = (e, doc) => {
    e.preventDefault();
    e.stopPropagation();
    setPreviewDoc({
      originalName: doc.originalName || doc.fileName || `Document #${doc.id}`,
      url: doc.staticUrl || doc.fileUrl || '',
      size: doc.fileSizeKb ? doc.fileSizeKb * 1024 : null
    });
  };

  const handleDownloadDoc = async (e, doc) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await api.get(`/jobs/${jobId}/documents/${doc.id}/download`, {
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', doc.originalName || doc.fileName || `document-${doc.id}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download failed:', err);
      setError('Failed to download document.');
    }
  };

  const handleCancelDoc = (e, docId) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError('');
      setSuccess('');

      const tasksPayload = includeTask && taskTitle.trim()
        ? [
            {
              taskName: taskTitle.trim(),
              assignedUser: taskAssignedUser || selectedEngineer || currentRespEngg || '',
              targetDate: taskTargetDate,
              estimatedEffort: parseFloat(taskEstimatedHours) || 8.0,
              instructions: taskInstructions.trim()
            }
          ]
        : [];

      const res = await api.post(`/jobs/${jobId}/workflow/handover`, {
        fromDepartment: fromDeptKey,
        targetDepartment,
        responsibleEngineer: selectedEngineer,
        responsibleEngineers: selectedEngineers,
        handoverNote: notes.trim(),
        notes: notes.trim(),
        selectedDocumentIds: selectedDocIds,
        tasks: tasksPayload
      });

      const targetLabel = HANDOVER_DEPARTMENTS.find((d) => d.key === targetDeptKey)?.label || targetDepartment;
      setSuccess(`Job ${jobNoDisplay || jobId} handed over to ${targetLabel} successfully!`);

      if (onSuccess) {
        onSuccess(res.data);
      }

      setTimeout(() => {
        onClose();
        setSuccess('');
      }, 1000);
    } catch (err) {
      console.error('Handover failed:', err);
      setError(err.response?.data?.detail || 'Failed to submit handover. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !job) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Sticky Modal Header + Compact Summary Strip */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 shrink-0 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-[#0000AA] text-white shrink-0">
                <ArrowRightLeft size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                  Handover to Next Department
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {jobNoDisplay || `Job #${jobId}`}
                  {panelDisplay ? ` · ${panelDisplay}` : ''}
                  {customerDisplay ? ` · ${customerDisplay}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X size={17} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 font-semibold">
              From: {fromDeptLabel}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#F0F0FF] border border-[#0000AA]/20 text-[#0000AA] font-semibold">
              Resp. Engg: {currentRespEngg || 'Unassigned'}
            </span>
          </div>
        </div>

        {/* Scrollable 2-Column Body */}
        <form id="simple-handover-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2 font-medium">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2 font-bold">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Destination & Task */}
            <div className="lg:col-span-7 space-y-4 min-w-0">
              {/* Destination */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Destination &amp; Owner
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                      Target Department
                    </label>
                    <select
                      value={targetDepartment}
                      onChange={(e) => setTargetDepartment(e.target.value)}
                      className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA]"
                    >
                      {HANDOVER_DEPARTMENTS.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[11px] font-semibold text-slate-500">
                        Responsible Engineer(s) {usersLoading ? '(Loading...)' : ''}
                      </label>
                      {selectedEngineers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedEngineers([])}
                          className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Clear ({selectedEngineers.length})
                        </button>
                      )}
                    </div>
                    <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                      {engineerOptions.length === 0 ? (
                        <span className="text-[11px] text-slate-400">No engineers found</span>
                      ) : (
                        engineerOptions.map((eng) => {
                          const isChecked = selectedEngineers.some((s) => s.toLowerCase() === eng.toLowerCase());
                          return (
                            <button
                              key={eng}
                              type="button"
                              onClick={() =>
                                setSelectedEngineers((prev) =>
                                  isChecked
                                    ? prev.filter((s) => s.toLowerCase() !== eng.toLowerCase())
                                    : [...prev, eng]
                                )
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                isChecked
                                  ? 'bg-[#0000AA] text-white border-[#0000AA]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-[#0000AA]/40 hover:text-[#0000AA]'
                              }`}
                            >
                              {eng}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Attach Task */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Task for Receiving Department
                  </h4>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0000AA] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeTask}
                      onChange={(e) => setIncludeTask(e.target.checked)}
                      className="rounded border-slate-300 text-[#0000AA] focus:ring-[#0000AA]"
                    />
                    <span>Attach Task</span>
                  </label>
                </div>

                {includeTask && (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Task Title *
                      </label>
                      <input
                        type="text"
                        required={includeTask}
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                          Assigned To
                        </label>
                        <select
                          value={taskAssignedUser}
                          onChange={(e) => setTaskAssignedUser(e.target.value)}
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA]"
                        >
                          <option value="">Select User</option>
                          {engineerOptions.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                          Target Date
                        </label>
                        <input
                          type="date"
                          value={taskTargetDate}
                          onChange={(e) => setTaskTargetDate(e.target.value)}
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA]"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                          Est. Hours
                        </label>
                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          value={taskEstimatedHours}
                          onChange={(e) => setTaskEstimatedHours(e.target.value)}
                          className="w-full h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-500 block mb-1">
                        Instructions / Requirements
                      </label>
                      <textarea
                        rows={2}
                        value={taskInstructions}
                        onChange={(e) => setTaskInstructions(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA] resize-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Documents & Remarks */}
            <div className="lg:col-span-5 space-y-4 min-w-0">
              {/* Documents */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Documents ({selectedDocIds.length})
                  </h4>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0F0FF] hover:bg-blue-100 text-[#0000AA] border border-[#0000AA]/20 text-[11px] font-semibold cursor-pointer transition-colors">
                    {uploadingDoc ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                    <span>{uploadingDoc ? 'Uploading...' : '+ Upload Doc'}</span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={handleUploadDocument}
                      disabled={uploadingDoc}
                    />
                  </label>
                </div>

                {docsLoading ? (
                  <div className="py-4 text-center text-xs text-slate-400">Loading documents...</div>
                ) : documents.length === 0 ? (
                  <div className="py-4 px-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-center text-[11px] text-slate-400">
                    No documents attached yet. Click <strong>+ Upload Doc</strong> to add specifications.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {documents.map((doc) => {
                      const checked = selectedDocIds.includes(doc.id);
                      const docName = doc.originalName || doc.fileName || `Document #${doc.id}`;
                      return (
                        <div
                          key={doc.id}
                          onClick={() => toggleDocSelection(doc.id)}
                          className={`flex items-center justify-between gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-[#F0F0FF]/70 border-[#0000AA]/30 text-slate-900'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDocSelection(doc.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded border-slate-300 text-[#0000AA] focus:ring-[#0000AA] shrink-0"
                            />
                            {getDocumentIcon(doc)}
                            <span className="truncate font-medium" title={docName}>
                              {docName}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handlePreviewDoc(e, doc)}
                              className="p-1 rounded-md text-slate-500 hover:text-[#0000AA] hover:bg-white transition-colors cursor-pointer"
                              title="View"
                              aria-label="View document"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleDownloadDoc(e, doc)}
                              className="p-1 rounded-md text-slate-500 hover:text-[#0000AA] hover:bg-white transition-colors cursor-pointer"
                              title="Download"
                              aria-label="Download document"
                            >
                              <Download size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleCancelDoc(e, doc.id)}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white transition-colors cursor-pointer"
                              title="Remove from handover"
                              aria-label="Remove document"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Handover Remarks */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
                  Handover Note / Remarks
                </label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Technical package ready for receiving department review..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0000AA] focus:border-[#0000AA] resize-none"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Sticky Modal Footer */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="simple-handover-form"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0000AA] hover:bg-[#000088] disabled:bg-slate-300 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Transferring...</span>
              </>
            ) : (
              <>
                <Send size={13} />
                <span>Confirm Handover &amp; Send Task</span>
              </>
            )}
          </button>
        </div>
      </div>

      {previewDoc && (
        <DocumentPreviewModal
          file={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
