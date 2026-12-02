import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import PlanningDashboardHeader from './components/planning/PlanningDashboardHeader';
import PlanningKpiSection from './components/planning/PlanningKpiSection';
import { STAGE_CONFIG, STAGES } from './components/planning/planningConstants';
import JobRegisterSection from './components/planning/JobRegisterSection';

export { STAGE_CONFIG, STAGES };

export default function PlanningHandoverInbox() {
  const { user } = useAuth();

  const [jobs, setJobs] = useState([]);
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());

  // Filters
  const [activeStageFilter, setActiveStageFilter] = useState('ALL');
  const [myActionFilter, setMyActionFilter] = useState(null); // 'waiting_for_me', 'assigned_to_me', 'returned_to_me', 'due_today', 'overdue'
  const [search, setSearch] = useState('');
  const [selectedRespEngg, setSelectedRespEngg] = useState('all');
  const [selectedOwner, setSelectedOwner] = useState('all');
  const [selectedPriority, setSelectedPriority] = useState('all');
  const [startingJobId, setStartingJobId] = useState(null);
  const [attentionFilter, setAttentionFilter] = useState('all'); // 'missing_info', 'unassigned', 'overdue', 'returned', 'ready'
  const [viewMode, setViewMode] = useState('cards'); // 'cards' | 'table'

  // Modals state
  const [modalState, setModalState] = useState({
    assignOpen: false,
    reassignOpen: false,
    clarificationOpen: false,
    correctionOpen: false,
    releaseOpen: false,
    universalOpen: false,
    targetJob: null
  });

  const fetchJobsAndSummary = async () => {
    try {
      setRefreshing(true);
      const [jobsRes, summaryRes] = await Promise.allSettled([
        api.get('/jobs'),
        api.get('/jobs/control-center/summary')
      ]);

      if (jobsRes.status === 'fulfilled') {
        const all = Array.isArray(jobsRes.value.data) ? jobsRes.value.data : (jobsRes.value.data.jobs || []);
        setJobs(all);
      }
      if (summaryRes.status === 'fulfilled' && summaryRes.value.data) {
        setSummaryData(summaryRes.value.data);
      }
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to load Control Center data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchJobsAndSummary();

    // Real-Time SSE
    let evtSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        evtSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        evtSource.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            if (payload.event_type && (
              payload.event_type.startsWith('HANDOVER_') ||
              payload.event_type.startsWith('STAGE_') ||
              payload.event_type.startsWith('JOB_') ||
              payload.event_type.startsWith('PLANNING_')
            )) {
              fetchJobsAndSummary();
            }
          } catch (e) {
            // ignore parsing error
          }
        };
        evtSource.onerror = () => {
          if (evtSource && evtSource.readyState === EventSource.CLOSED) {
            evtSource.close();
          }
        };
      } catch (err) {
        console.warn('SSE not connected:', err);
      }
    }

    return () => {
      if (evtSource) evtSource.close();
    };
  }, []);

  // Compute Stage Counts fallback
  const stageCounts = useMemo(() => {
    if (summaryData?.stageCounts) return summaryData.stageCounts;
    const counts = { INCOMING: 0, VERIFICATION: 0, PLANNING_READY: 0, PLANNING_ASSIGNED: 0, PLANNING_ACTIVE: 0, NEEDS_CLARIFICATION: 0, RELEASED: 0, total: jobs.length };
    jobs.forEach(j => {
      const st = (j.currentStage || 'INCOMING').toUpperCase();
      if (counts[st] !== undefined) counts[st]++;
      else counts.INCOMING++;
    });
    return counts;
  }, [jobs, summaryData]);

  // Compute My Action Counts fallback
  const myActionCounts = useMemo(() => {
    if (summaryData?.myActions) return summaryData.myActions;
    const currentName = user?.name || user?.username || '';
    let waiting = 0, assigned = 0, returned = 0, dueToday = 0, overdue = 0;
    const todayStr = new Date().toISOString().split('T')[0];

    jobs.forEach(j => {
      const isOwner = j.planningOwnerName && j.planningOwnerName.toLowerCase() === currentName.toLowerCase();
      const isResp = j.responsibleEnggName && j.responsibleEnggName.toLowerCase() === currentName.toLowerCase();
      const st = (j.currentStage || 'INCOMING').toUpperCase();

      if (isOwner) assigned++;
      if (isResp && st === 'NEEDS_CLARIFICATION') returned++;
      if (isOwner && (st === 'PLANNING_ASSIGNED' || st === 'PLANNING_ACTIVE')) waiting++;
      if (!j.planningOwnerName && (st === 'INCOMING' || st === 'VERIFICATION')) waiting++;

      if (j.stageDueDate) {
        const dueDate = j.stageDueDate.split('T')[0];
        if (dueDate === todayStr) dueToday++;
        else if (dueDate < todayStr && st !== 'RELEASED') overdue++;
      }
    });

    return { waitingForMe: waiting, assignedToMe: assigned, returnedToMe: returned, dueToday, overdue };
  }, [jobs, summaryData, user]);

  // Filter options lists
  const engineers = useMemo(() => {
    const set = new Set();
    jobs.forEach(j => { if (j.responsibleEnggName) set.add(j.responsibleEnggName); });
    return Array.from(set).sort();
  }, [jobs]);

  const planningOwners = useMemo(() => {
    const set = new Set();
    jobs.forEach(j => { if (j.planningOwnerName) set.add(j.planningOwnerName); });
    return Array.from(set).sort();
  }, [jobs]);

  // Filtered jobs
  const filteredJobs = useMemo(() => {
    const currentName = (user?.name || user?.username || '').toLowerCase();
    const todayStr = new Date().toISOString().split('T')[0];

    return jobs.filter(j => {
      const stage = (j.currentStage || 'INCOMING').toUpperCase();

      // Stage Filter
      if (activeStageFilter !== 'ALL' && stage !== activeStageFilter) return false;

      // My Action Filter
      if (myActionFilter === 'waiting_for_me') {
        const isOwner = j.planningOwnerName && j.planningOwnerName.toLowerCase() === currentName;
        const isWaiting = (isOwner && (stage === 'PLANNING_ASSIGNED' || stage === 'PLANNING_ACTIVE')) ||
          (!j.planningOwnerName && (stage === 'INCOMING' || stage === 'VERIFICATION'));
        if (!isWaiting) return false;
      } else if (myActionFilter === 'assigned_to_me') {
        if (!j.planningOwnerName || j.planningOwnerName.toLowerCase() !== currentName) return false;
      } else if (myActionFilter === 'returned_to_me') {
        const isResp = j.responsibleEnggName && j.responsibleEnggName.toLowerCase() === currentName;
        if (!isResp || stage !== 'NEEDS_CLARIFICATION') return false;
      } else if (myActionFilter === 'due_today') {
        if (!j.stageDueDate || j.stageDueDate.split('T')[0] !== todayStr) return false;
      } else if (myActionFilter === 'overdue') {
        if (!j.stageDueDate || j.stageDueDate.split('T')[0] >= todayStr || stage === 'RELEASED') return false;
      }

      // Attention Filters
      if (attentionFilter === 'missing_info') {
        const hasMissing = stage === 'NEEDS_CLARIFICATION' || !j.clientName || !j.poDate;
        if (!hasMissing) return false;
      } else if (attentionFilter === 'unassigned') {
        if (j.planningOwnerName) return false;
      } else if (attentionFilter === 'overdue') {
        if (!j.stageDueDate || j.stageDueDate.split('T')[0] >= todayStr || stage === 'RELEASED') return false;
      } else if (attentionFilter === 'returned') {
        if (stage !== 'NEEDS_CLARIFICATION') return false;
      } else if (attentionFilter === 'ready') {
        if (stage !== 'PLANNING_READY') return false;
      }

      // Dropdown Filters
      if (selectedRespEngg !== 'all' && j.responsibleEnggName !== selectedRespEngg) return false;
      if (selectedOwner !== 'all' && j.planningOwnerName !== selectedOwner) return false;
      if (selectedPriority !== 'all' && (j.priority || 'Normal') !== selectedPriority) return false;

      // Full Text Search
      if (search) {
        const q = search.toLowerCase();
        const match =
          (j.jobNo || '').toLowerCase().includes(q) ||
          (j.panelName || '').toLowerCase().includes(q) ||
          (j.clientName || '').toLowerCase().includes(q) ||
          (j.projectName || '').toLowerCase().includes(q) ||
          (j.responsibleEnggName || '').toLowerCase().includes(q) ||
          (j.planningOwnerName || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [
    jobs, activeStageFilter, myActionFilter, attentionFilter,
    selectedRespEngg, selectedOwner, selectedPriority, search, user
  ]);

  // Actions
  const handleStartPlanning = async (job) => {
    try {
      setStartingJobId(job.id);
      const res = await api.post(`/jobs/${job.id}/control/start-planning`, {
        note: 'Planning work initiated'
      });
      if (res.data?.job) {
        handleJobSuccess(res.data.job);
      }
    } catch (err) {
      console.error('Failed to start planning milestone:', err);
      alert(err.response?.data?.detail || 'Failed to start planning milestone');
    } finally {
      setStartingJobId(null);
    }
  };

  const handleJobSuccess = (updatedJob) => {
    if (!updatedJob) return;
    setJobs(prev => prev.map(j => (j.id === updatedJob.id ? { ...j, ...updatedJob } : j)));
    fetchJobsAndSummary();
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* 1. COMPACT PAGE HEADER */}
      <PlanningDashboardHeader
        onRefresh={fetchJobsAndSummary}
        refreshing={refreshing}
        lastUpdated={lastUpdated}
        isLive={true}
      />

      {/* 2. COMPACT KPI SUMMARY CARDS (Single row on desktop) */}
      <PlanningKpiSection
        totalJobs={jobs.length}
        stageCounts={stageCounts}
        activeStageFilter={activeStageFilter}
        myActionFilter={myActionFilter}
        onSelectFilter={(stageKey) => {
          setActiveStageFilter(stageKey);
          setMyActionFilter(null);
        }}
      />

      {/* 3. STRICTLY PROTECTED JOB REGISTER */}
      <JobRegisterSection
        search={search}
        setSearch={setSearch}
        selectedRespEngg={selectedRespEngg}
        setSelectedRespEngg={setSelectedRespEngg}
        engineers={engineers}
        selectedOwner={selectedOwner}
        setSelectedOwner={setSelectedOwner}
        planningOwners={planningOwners}
        selectedPriority={selectedPriority}
        setSelectedPriority={setSelectedPriority}
        viewMode={viewMode}
        setViewMode={setViewMode}
        attentionFilter={attentionFilter}
        setAttentionFilter={setAttentionFilter}
        loading={loading}
        filteredJobs={filteredJobs}
        handleStartPlanning={handleStartPlanning}
        startingJobId={startingJobId}
        modalState={modalState}
        setModalState={setModalState}
        handleJobSuccess={handleJobSuccess}
      />
    </div>
  );
}
