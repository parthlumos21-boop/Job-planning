import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Briefcase, Search, RefreshCw, Loader2, ExternalLink,
  BarChart3, History, X, MessageSquare, ArrowRightLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { isAdminUser } from '../config/authUtils';
import { cleanJobNo, isMarketingUser } from '../config/marketingFormConfig';
import {
  DEFAULT_DEPARTMENT_REQUIRED_FIELDS,
  getMissingDepartmentFields
} from '../config/departmentRequiredFields';
import { getDepartmentRegisters } from './components/job-detail/jobDetailConfig';
import JobWorkflowTracker from './components/job-detail/JobWorkflowTracker';
import HandoverInfoBar from './components/job-detail/HandoverInfoBar';
import CoreCommercialSpecs from './components/job-detail/CoreCommercialSpecs';
import RegisterFieldEditor from './components/job-detail/RegisterFieldEditor';
import ElectricalDesignPanel from './components/job-detail/ElectricalDesignPanel';
import ActivityHistoryModal, { ActivityEventItem } from './components/job-detail/ActivityHistoryModal';
import { ClarificationModal } from './ControlCenterModals';
import SimpleHandoverModal from './SimpleHandoverModal';

const DEPT_LABELS = {
  marketing: 'Marketing',
  design: 'Design - Electrical',
  mechanical: 'Design - Mechanical',
  purchase: 'Procurement',
  production: 'Production & QC & Dispatch'
};

function normalizeDeptSlug(rawSlug) {
  const raw = String(rawSlug || '').trim().toLowerCase();
  if (!raw || raw.includes('market')) return 'marketing';
  if (raw.includes('mech')) return 'mechanical';
  if (raw.includes('elect') || raw.includes('design')) return 'design';
  if (raw.includes('purch') || raw.includes('proc')) return 'purchase';
  if (raw.includes('prod') || raw.includes('qc') || raw.includes('disp')) return 'production';
  return 'marketing';
}

export default function MyJobs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');

  const [selectedJobId, setSelectedJobId] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [timelineEvents, setTimelineEvents] = useState([]);
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [clarificationOpen, setClarificationOpen] = useState(false);
  const [simpleHandoverOpen, setSimpleHandoverOpen] = useState(false);
  const [requiredFields, setRequiredFields] = useState([]);

  const isAdmin = isAdminUser(user);
  const userNameLower = (user?.name || user?.username || '').toLowerCase();
  const userUnameLower = (user?.username || '').toLowerCase().trim();
  const userDepts = useMemo(
    () => new Set((user?.departments || []).map((d) => String(d).toLowerCase())),
    [user]
  );

  const activeDeptKey = useMemo(() => {
    const paramDept = searchParams.get('department');
    if (paramDept) return normalizeDeptSlug(paramDept);
    return normalizeDeptSlug(user?.departments?.[0] || 'marketing');
  }, [searchParams, user?.departments]);

  useEffect(() => {
    if (!searchParams.get('department') && activeDeptKey) {
      setSearchParams({ department: activeDeptKey }, { replace: true });
    }
  }, [searchParams, activeDeptKey, setSearchParams]);

  const fetchJobs = useCallback(async () => {
    try {
      setRefreshing(true);
      const res = await api.get('/jobs');
      const all = Array.isArray(res.data) ? res.data : (res.data?.jobs || []);
      setJobs(all);
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    let cancelled = false;
    api.get(`/departments/${encodeURIComponent(activeDeptKey)}/required-fields`)
      .then((res) => {
        if (!cancelled && Array.isArray(res.data?.fields) && res.data.fields.length > 0) {
          setRequiredFields(res.data.fields);
        } else if (!cancelled) {
          setRequiredFields(DEFAULT_DEPARTMENT_REQUIRED_FIELDS[activeDeptKey] || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRequiredFields(DEFAULT_DEPARTMENT_REQUIRED_FIELDS[activeDeptKey] || []);
        }
      });
    return () => { cancelled = true; };
  }, [activeDeptKey]);

  const myJobs = useMemo(() => {
    const matched = jobs.filter((j) => {
      if (isAdmin) return true;
      const creatorName = (j.createdBy || j.creator || '').toLowerCase().trim();
      const isCreator = Boolean(creatorName && (creatorName === userUnameLower || creatorName === userNameLower));
      const isResp = (j.responsibleEnggName || '').toLowerCase().trim() === userNameLower || j.assignedEngineerId === user?.id;
      const isPlanOwner = (j.planningOwnerName || '').toLowerCase().trim() === userNameLower || j.planningOwnerId === user?.id;
      const isWorker = j.currentWorkerId === user?.id;
      const isAssigned =
        (j.assignedUserName || '').toLowerCase().trim() === userUnameLower ||
        (j.assignedUserName || '').toLowerCase().trim() === userNameLower ||
        j.assignedUserId === user?.id;
      const visibleDepts = (j.visibleToDepartments || []).map((d) => String(d).toLowerCase().trim());
      const inDept = visibleDepts.some((d) => userDepts.has(d)) || userDepts.has((j.targetDepartment || '').toLowerCase().trim());
      return isResp || isPlanOwner || isWorker || isAssigned || isCreator || inDept;
    });

    const seen = new Set();
    return matched.filter((j) => {
      const key = j.jobNo ? String(j.jobNo).trim() : `id-${j.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [jobs, userNameLower, userUnameLower, user?.id, userDepts, isAdmin]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return myJobs;
    return myJobs.filter((j) =>
      (j.jobNo || '').toLowerCase().includes(q) ||
      cleanJobNo(j.jobNo).toLowerCase().includes(q) ||
      (j.panelName || '').toLowerCase().includes(q) ||
      (j.clientName || '').toLowerCase().includes(q) ||
      (j.responsibleEnggName || '').toLowerCase().includes(q)
    );
  }, [myJobs, search]);

  useEffect(() => {
    if (filteredJobs.length === 0) {
      setSelectedJobId(null);
      setSelectedJob(null);
      setTimelineEvents([]);
      return;
    }
    const stillVisible = filteredJobs.some(
      (j) => String(j.id || j._id || j.externalId) === String(selectedJobId)
    );
    if (!stillVisible) {
      const firstId = filteredJobs[0].id || filteredJobs[0]._id || filteredJobs[0].externalId;
      setSelectedJobId(firstId);
    }
  }, [filteredJobs, selectedJobId]);

  const loadSelectedJobDetail = useCallback(async (jobId) => {
    if (!jobId) return;
    try {
      setDetailLoading(true);
      const [jobRes, timelineRes] = await Promise.allSettled([
        api.get(`/jobs/${jobId}`),
        api.get(`/jobs/${jobId}/control/timeline`)
      ]);
      if (jobRes.status === 'fulfilled') {
        setSelectedJob(jobRes.value.data);
      }
      if (timelineRes.status === 'fulfilled') {
        setTimelineEvents(Array.isArray(timelineRes.value.data?.events) ? timelineRes.value.data.events : []);
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedJobId) {
      loadSelectedJobDetail(selectedJobId);
    }
  }, [selectedJobId, loadSelectedJobDetail]);

  const handleJobUpdated = (jobId, department, field, value) => {
    const applyPatch = (prev) => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        allDepartmentsData: {
          ...(prev.allDepartmentsData || {}),
          [department]: {
            ...((prev.allDepartmentsData || {})[department] || {}),
            [field]: value
          }
        },
        fields: {
          ...(prev.fields || {}),
          [department]: {
            ...((prev.fields || {})[department] || {}),
            [field]: value
          }
        }
      };
      if (department === 'marketing') {
        updated[field] = value;
        if (field === 'Job No.' || field === 'jobNo') updated.jobNo = value;
        if (field === 'Name of Panel' || field === 'panelName') updated.panelName = value;
        if (field === 'Customer Name' || field === 'clientName') updated.clientName = value;
        if (field === 'Responsible Engg. Name' || field === 'responsibleEnggName') updated.responsibleEnggName = value;
        if (field === 'Project Name' || field === 'projectName') updated.projectName = value;
        if (field === 'Qty.' || field === 'qty') updated.qty = value;
      }
      return updated;
    };

    setSelectedJob((prev) => applyPatch(prev));
    setJobs((prevJobs) =>
      prevJobs.map((j) => {
        const jId = j.id || j._id || j.externalId;
        return String(jId) === String(jobId) ? applyPatch(j) : j;
      })
    );
  };

  const canEditMarketing = isAdmin || user?.departments?.includes('marketing') || (isMarketingUser(user) && !isAdmin);
  const canEditMechanical = isAdmin || (user?.departments || []).some((d) => String(d).toLowerCase().includes('mech'));
  const canEditDesign = isAdmin || (user?.departments || []).some((d) => {
    const s = String(d).toLowerCase();
    return s.includes('elect') || (s.includes('design') && !s.includes('mech'));
  });
  const canEditProduction = isAdmin || (user?.departments || []).some((d) => {
    const s = String(d).toLowerCase();
    return s.includes('prod') || s.includes('qc') || s.includes('disp');
  });
  const canEditPurchase = isAdmin || (user?.departments || []).some((d) => {
    const s = String(d).toLowerCase();
    return s.includes('purch') || s.includes('proc');
  });

  const mechanicalRegisters = useMemo(() => getDepartmentRegisters('mechanical'), []);
  const productionRegisters = useMemo(() => getDepartmentRegisters('production'), []);
  const purchaseRegisters = useMemo(() => getDepartmentRegisters('purchase'), []);

  const missingFields = useMemo(
    () => (selectedJob ? getMissingDepartmentFields(selectedJob, activeDeptKey, requiredFields) : []),
    [selectedJob, activeDeptKey, requiredFields]
  );

  const handleOpenHandover = () => {
    if (missingFields.length > 0) {
      setClarificationOpen(true);
      return;
    }
    setSimpleHandoverOpen(true);
  };

  return (
    <div className="w-full space-y-4 pb-12">
      {/* Header Card */}
      <div className="bg-white rounded-xl border border-slate-200/90 border-t-2 border-t-[#C8102E] shadow-2xs p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#C8102E] text-white flex items-center justify-center shrink-0">
              <Briefcase size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  My Assigned Jobs
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20">
                  {DEPT_LABELS[activeDeptKey] || activeDeptKey}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                Select any assigned job below to view, edit, and track your department updates
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchJobs}
              disabled={refreshing}
              className="h-8 px-3 inline-flex items-center gap-1.5 bg-[#F8FAFC] hover:bg-[#E2E2FF] text-[#C8102E] border border-[#C8102E]/20 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <Link
              to={isAdmin ? '/admin/jobs/new' : '/jobs/new'}
              className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <span>+ New Job</span>
            </Link>
          </div>
        </div>

        {/* Search & Job Selector Pills */}
        <div className="flex flex-col md:flex-row md:items-center gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="relative w-full md:w-72 shrink-0">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search job no, panel, client..."
              className="w-full pl-8 pr-7 h-8 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {filteredJobs.map((j) => {
              const jId = j.id || j._id || j.externalId;
              const isSelected = String(jId) === String(selectedJobId);
              return (
                <button
                  key={jId}
                  type="button"
                  onClick={() => setSelectedJobId(jId)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 border ${
                    isSelected
                      ? 'bg-[#C8102E] text-white border-[#C8102E] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-[#F8FAFC] hover:text-[#C8102E]'
                  }`}
                  title={`${cleanJobNo(j.jobNo)} • ${j.panelName || ''} • ${j.clientName || ''}`}
                >
                  {cleanJobNo(j.jobNo) || `Job #${jId}`} · {j.clientName || j.panelName || 'Panel'}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Workspace Matching /jobs/:id?department=... */}
      {loading || (detailLoading && !selectedJob) ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
          <Loader2 size={24} className="animate-spin text-[#C8102E]" />
          <span>Loading job workspace...</span>
        </div>
      ) : !selectedJob ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-xs text-slate-500">
          No assigned jobs found matching your search.
        </div>
      ) : (
        <div className="space-y-4">
          <JobWorkflowTracker
            currentStage={(selectedJob.currentStage || 'INCOMING').toUpperCase()}
            job={selectedJob}
            isAdmin={isAdmin}
            user={user}
            onJobUpdated={handleJobUpdated}
            onOpenHandover={handleOpenHandover}
            missingMarketingFields={missingFields}
          />

          <HandoverInfoBar job={selectedJob} activeDepartment={activeDeptKey} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Workspace */}
          <section className="lg:col-span-8 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 sm:p-5 min-w-0">
            {activeDeptKey === 'mechanical' ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Design - Mechanical</h3>
                  <p className="text-[11px] text-slate-500">Auto-saves on edit • Press Enter to move to next field</p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {mechanicalRegisters.map((reg) => (
                    <RegisterFieldEditor
                      key={reg.key}
                      job={selectedJob}
                      department="mechanical"
                      registerName={reg.name}
                      fields={reg.fields}
                      canEdit={canEditMechanical}
                      onJobUpdated={handleJobUpdated}
                      requiredFields={requiredFields}
                    />
                  ))}
                </div>
              </div>
            ) : activeDeptKey === 'design' ? (
              <ElectricalDesignPanel
                job={selectedJob}
                canEdit={canEditDesign}
                onJobUpdated={handleJobUpdated}
                requiredFields={requiredFields}
              />
            ) : activeDeptKey === 'production' ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Production &amp; QC &amp; Dispatch</h3>
                  <p className="text-[11px] text-slate-500">Hover to edit • Auto-saves on change • Press Enter to move to next field</p>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {productionRegisters.map((reg) => (
                    <RegisterFieldEditor
                      key={reg.key}
                      job={selectedJob}
                      department="production"
                      registerName={reg.name}
                      fields={reg.fields}
                      canEdit={canEditProduction}
                      onJobUpdated={handleJobUpdated}
                      requiredFields={requiredFields}
                    />
                  ))}
                </div>
              </div>
            ) : activeDeptKey === 'purchase' ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Procurement Details</h3>
                  <p className="text-[11px] text-slate-500">Hover to edit • Auto-saves on change • Press Enter to move to next field</p>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {purchaseRegisters.map((reg) => (
                    <RegisterFieldEditor
                      key={reg.key}
                      job={selectedJob}
                      department="purchase"
                      registerName={reg.name}
                      fields={reg.fields}
                      canEdit={canEditPurchase}
                      onJobUpdated={handleJobUpdated}
                      requiredFields={requiredFields}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <CoreCommercialSpecs
                job={selectedJob}
                canEdit={canEditMarketing}
                onJobUpdated={handleJobUpdated}
                requiredFields={requiredFields}
              />
            )}
          </section>

          {/* Right: Job Summary & User's Activity Updates */}
          <aside className="lg:col-span-4 space-y-4 min-w-0">
            <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <BarChart3 size={15} className="text-[#C8102E] shrink-0" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
                    Job Summary
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/jobs/${selectedJobId}?department=${encodeURIComponent(activeDeptKey)}`)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C8102E] hover:underline shrink-0 cursor-pointer"
                >
                  <span>Full View</span>
                  <ExternalLink size={11} />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Job No.</span>
                  <span className="font-bold text-[#C8102E]">{cleanJobNo(selectedJob.jobNo) || '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Panel</span>
                  <span className="font-semibold text-slate-900 truncate max-w-[60%] text-right">
                    {selectedJob.panelName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Client</span>
                  <span className="font-semibold text-slate-900 truncate max-w-[60%] text-right">
                    {selectedJob.clientName || '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Responsible Engineer</span>
                  <span className="font-semibold text-slate-900 truncate max-w-[55%] text-right">
                    {selectedJob.responsibleEnggName || 'Unassigned'}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Required Status</span>
                  {missingFields.length === 0 ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      All Required Filled
                    </span>
                  ) : (
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 truncate max-w-[65%]"
                      title={`Missing: ${missingFields.join(', ')}`}
                    >
                      {missingFields.length} Missing: {missingFields[0]}
                    </span>
                  )}
                </div>
                <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setClarificationOpen(true)}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E]/40 hover:bg-[#F8FAFC] text-slate-700 hover:text-[#C8102E] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <MessageSquare size={12} />
                    <span>Clarification</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenHandover}
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#C8102E]/40 hover:bg-[#F8FAFC] text-slate-700 hover:text-[#C8102E] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    <ArrowRightLeft size={12} />
                    <span>Handover</span>
                  </button>
                </div>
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
                  {timelineEvents.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 shrink-0">
                      {timelineEvents.length}
                    </span>
                  )}
                </div>
                {timelineEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActivityModalOpen(true)}
                    className="text-[11px] font-bold text-[#C8102E] hover:underline shrink-0 cursor-pointer"
                  >
                    View All
                  </button>
                )}
              </div>

              {timelineEvents.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-1">No activity recorded yet.</p>
              ) : (
                <ul className="space-y-2.5">
                  {timelineEvents.slice(0, 5).map((evt, idx) => (
                    <ActivityEventItem key={`${evt.type || 'evt'}-${evt.id || idx}`} evt={evt} />
                  ))}
                </ul>
              )}
            </div>
          </aside>
          </div>
        </div>
      )}

      <ActivityHistoryModal
        isOpen={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
        events={timelineEvents}
        jobNo={selectedJob?.jobNo || selectedJobId}
      />

      {clarificationOpen && selectedJob && (
        <ClarificationModal
          job={selectedJob}
          isOpen={clarificationOpen}
          onClose={() => setClarificationOpen(false)}
          onSuccess={() => {
            setClarificationOpen(false);
            fetchJobs();
            loadSelectedJobDetail(selectedJobId);
          }}
          missingFields={missingFields}
        />
      )}

      {simpleHandoverOpen && selectedJob && (
        <SimpleHandoverModal
          job={selectedJob}
          isOpen={simpleHandoverOpen}
          onClose={() => setSimpleHandoverOpen(false)}
          onSuccess={(updated) => {
            const nextJob = updated?.job || updated;
            if (nextJob && typeof nextJob === 'object') {
              setSelectedJob((prev) => ({ ...prev, ...nextJob }));
            }
            fetchJobs();
            loadSelectedJobDetail(selectedJobId);
          }}
        />
      )}
    </div>
  );
}
