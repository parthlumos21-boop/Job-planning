import React, { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Briefcase, Clock, CheckCircle2, Building,
  ArrowRightLeft, X,
  RefreshCw, PlusCircle, FileSpreadsheet, ArrowRight
} from 'lucide-react';
import StatsCard from '../components/StatsCard';
import WorkflowRoadmap from '../components/WorkflowRoadmap';
import DepartmentHandoverModal from '../jobs/DepartmentHandoverModal';
import SearchJobsSection from '../components/SearchJobsSection';
import LiveActivityWidget from '../components/LiveActivityWidget';
import LiveMonitorWidget from '../components/LiveMonitorWidget';
import { isMarketingUser } from '../config/marketingFormConfig';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';
import MarketingJobDashboard from './MarketingJobDashboard';
import DepartmentDashboard, { resolveDepartmentKey } from './DepartmentDashboard';
import ProjectJobPlanningView from './components/job-planning/ProjectJobPlanningView';
import OverdueMonitoringSection from './components/OverdueMonitoringSection';
import ProjectJobStatusMonitor from './components/ProjectJobStatusMonitor';

const TRACKED_DEPTS = TRACKED_DEPARTMENTS.map((d) => d.key);

const DEPT_DISPLAY_NAMES = {
  marketing: 'Marketing',
  design: 'Design - Electrical',
  mechanical: 'Design - Mechanical',
  purchase: 'Procurement',
  production: 'Production & QC & Dispatch',
  dispatch: 'Production & QC & Dispatch',
  qc: 'Production & QC & Dispatch'
};

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const isKeval = useMemo(() => {
    const uname = (user?.username || '').trim().toLowerCase();
    const name = (user?.name || '').trim().toLowerCase();
    return ['keval v shah', 'keval', 'kevalvshah'].includes(uname) ||
           ['keval v shah', 'keval', 'kevalvshah'].includes(name) ||
           uname.includes('keval') ||
           name.includes('keval');
  }, [user]);

  const isAdmin = user?.role === 'admin' || user?.role === 'executive' || isKeval;
  const isMkt = isMarketingUser(user);

  const primaryDept = user?.departments?.[0] || '';
  const urlDept = searchParams.get('department');
  const isolatedDeptKey = isAdmin ? resolveDepartmentKey(urlDept) : null;
  const selectedDept = isAdmin
    ? (urlDept && TRACKED_DEPTS.includes(urlDept) ? urlDept : 'all')
    : primaryDept;

  const handleDeptChange = (newDept) => {
    if (!isAdmin) return;
    if (!newDept || newDept === 'all') {
      const next = new URLSearchParams(searchParams);
      next.delete('department');
      setSearchParams(next, { replace: true });
    } else {
      setSearchParams({ department: newDept }, { replace: true });
    }
  };

  const [viewMode, setViewMode] = useState('master');

  const [jobs, setJobs] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeHandoverJob, setActiveHandoverJob] = useState(null);

  const selectedDeptLabel = useMemo(() => {
    if (selectedDept === 'all') return 'All Departments';
    const found = TRACKED_DEPARTMENTS.find((d) => d.key === selectedDept);
    return found?.label || DEPT_DISPLAY_NAMES[selectedDept] || selectedDept;
  }, [selectedDept]);

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const query = isAdmin && selectedDept !== 'all' ? `?department=${selectedDept}` : '';
      const res = await api.get(`/export/xlsx${query}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `job-planning-${selectedDept || 'all'}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export report:', err);
    } finally {
      setExporting(false);
    }
  };

  const fetchData = async ({ signal } = {}) => {
    if ((isMkt && !isAdmin) || isolatedDeptKey) return;
    try {
      setRefreshing(true);
      const deptParam = (isAdmin && selectedDept !== 'all')
        ? `?department=${selectedDept}`
        : (!isAdmin && primaryDept ? `?department=${primaryDept}` : '');

      const jobsPromise = api
        .get(`/jobs${deptParam}`, { signal })
        .then((jobsRes) => {
          if (signal?.aborted) return;
          const rawJobs = jobsRes.data?.jobs || (Array.isArray(jobsRes.data) ? jobsRes.data : []);
          setJobs(rawJobs);
        })
        .catch((err) => {
          if (!signal?.aborted && err?.code !== 'ERR_CANCELED') {
            console.error('Failed to fetch dashboard jobs:', err);
          }
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });

      const statsPromise = api
        .get('/jobs/stats', { signal })
        .then((statsRes) => {
          if (signal?.aborted) return;
          setStats(statsRes.data);
        })
        .catch((err) => {
          if (!signal?.aborted && err?.code !== 'ERR_CANCELED') {
            console.error('Failed to fetch dashboard stats:', err);
          }
        });

      await Promise.allSettled([jobsPromise, statsPromise]);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchData({ signal: controller.signal });
    return () => controller.abort();
  }, [selectedDept, isMkt, isAdmin, isolatedDeptKey]);

  // Unique clients count
  const uniqueClientsCount = useMemo(() => {
    const clients = new Set();
    jobs.forEach(j => {
      if (j.clientName) clients.add(j.clientName.trim());
    });
    return clients.size;
  }, [jobs]);

  const totalJobsCount = stats?.overall?.total || jobs.length;
  const completedJobsCount = stats?.overall?.completed || jobs.filter(j => (j.departmentStatus || {}).dispatch === 'completed').length;
  const inProgressJobsCount = stats?.overall?.pending || (totalJobsCount - completedJobsCount);
  const pendingHandoversCount = useMemo(() => {
    return jobs.filter(j => j.handoverStatus === 'submitted').length;
  }, [jobs]);

  if (isMkt && !isAdmin) {
    return <MarketingJobDashboard />;
  }

  if (isolatedDeptKey) {
    return <DepartmentDashboard departmentKey={isolatedDeptKey} />;
  }

  if (viewMode === 'marketing') {
    return (
      <div className="space-y-4">
        {isAdmin && (
          <div className="flex justify-end pt-2">
            <button
              onClick={() => setViewMode('master')}
              className="text-xs font-bold text-[#C8102E] bg-[#F8FAFC] hover:bg-[#E2E8F0] border border-[#C8102E]/20 px-3 py-1.5 rounded-lg transition-all"
            >
              ← Back to Master Planning Register
            </button>
          </div>
        )}
        <MarketingJobDashboard />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">

      {/* Handover Attention Banner */}
      {pendingHandoversCount > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="p-2 bg-amber-100 text-amber-700 rounded-lg shrink-0">
              <ArrowRightLeft size={18} />
            </span>
            <div>
              <p className="text-xs sm:text-sm font-bold text-amber-900">
                {pendingHandoversCount} Job{pendingHandoversCount > 1 ? 's' : ''} Awaiting Planning Acceptance
              </p>
              <p className="text-xs text-amber-700">
                Pending review or owner assignment.
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              onClick={() => navigate('/admin/dashboard')}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              Open Planning Center →
            </button>
          )}
        </div>
      )}

      {/* Scope Header & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              {selectedDeptLabel}
            </h2>
            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
              <span>Welcome,</span>
              <span className="font-semibold text-slate-800">
                {user?.name || user?.username || 'User'}
              </span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#C8102E]/10 text-[#C8102E] border border-[#C8102E]/20">
                {isAdmin ? 'Admin' : (DEPT_DISPLAY_NAMES[primaryDept] || primaryDept || 'User')}
              </span>
            </div>
          </div>
          {isAdmin && selectedDept !== 'all' && (
            <button
              onClick={() => handleDeptChange('all')}
              className="text-xs font-semibold text-[#C8102E] hover:text-[#9E0B22] inline-flex items-center gap-1 cursor-pointer bg-[#F8FAFC] px-2.5 py-1 rounded-full border border-[#C8102E]/20 shrink-0"
            >
              <X size={12} /> Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              onClick={handleExportExcel}
              disabled={exporting}
              className="h-[34px] px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold text-[#C8102E] bg-[#F8FAFC] border border-[#C8102E]/20 hover:bg-[#E2E8F0] transition-all cursor-pointer shrink-0 disabled:opacity-60"
              title="Export Excel Report"
            >
              <FileSpreadsheet size={14} strokeWidth={2} />
              <span className="whitespace-nowrap">{exporting ? 'Exporting...' : 'Export Report'}</span>
            </button>
          )}

          <button
            onClick={fetchData}
            disabled={refreshing}
            className={`h-[34px] px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 shadow-2xs hover:bg-slate-50 transition-all cursor-pointer shrink-0 ${
              refreshing ? 'opacity-70' : ''
            }`}
            title="Refresh Data"
          >
            <RefreshCw
              size={13}
              strokeWidth={2}
              className={`text-slate-500 ${refreshing ? 'animate-spin text-[#C8102E]' : ''}`}
            />
            <span className="whitespace-nowrap">Refresh</span>
          </button>

          <button
            onClick={() => navigate(isAdmin ? '/admin/jobs/new' : '/jobs/new')}
            className="h-[34px] px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold text-white bg-[#C8102E] hover:bg-[#9E0B22] shadow-xs transition-all cursor-pointer shrink-0"
            title="Create Job"
          >
            <PlusCircle size={14} strokeWidth={2.2} />
            <span className="whitespace-nowrap">Create Job</span>
          </button>
        </div>
      </div>

      {/* Combined Compact Top Row: KPI Summary Cards + Job Workflow Roadmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        <div className="lg:col-span-5 min-w-0 grid grid-cols-2 gap-2.5 h-full">
          <StatsCard
            title="Total Jobs"
            value={totalJobsCount}
            icon={<Briefcase size={13} strokeWidth={2} />}
          />
          <StatsCard
            title="In Progress"
            value={inProgressJobsCount}
            icon={<Clock size={13} strokeWidth={2} />}
          />
          <StatsCard
            title="Completed"
            value={completedJobsCount}
            icon={<CheckCircle2 size={13} strokeWidth={2} />}
          />
          <StatsCard
            title="Active Clients"
            value={uniqueClientsCount}
            icon={<Building size={13} strokeWidth={2} />}
          />
        </div>

        <div className="lg:col-span-7 min-w-0">
          <WorkflowRoadmap jobs={jobs} stats={stats} />
        </div>
      </div>

      {/* Project Job Planning (Clean Tree + Planning Details + Planning List) */}
      <ProjectJobPlanningView jobs={jobs} isAdmin={isAdmin} onRefresh={fetchData} />

      {/* Overdue Tracking & Department Timelines */}
      <OverdueMonitoringSection
        isAdmin={isAdmin}
        currentUser={user}
        previewMode={isAdmin}
        previewLimit={5}
        viewAllPath="/admin/overdue-monitoring"
      />

      {/* Project & Job Status Monitoring (5-category donut chart + KPIs + filtered table) */}
      {isAdmin && (
        <ProjectJobStatusMonitor
          previewMode
          defaultPageSize={5}
          viewAllPath="/admin/project-job-status"
          isAdmin={isAdmin}
        />
      )}

      {/* Main Content Grid: Jobs Register + Live Activity & Quick Reports */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className={isAdmin ? 'xl:col-span-8 min-w-0' : 'xl:col-span-12 min-w-0'}>
          <SearchJobsSection
            jobs={jobs}
            loading={loading}
            onRefresh={fetchData}
            isAdmin={isAdmin}
            selectedDept={selectedDept}
            onDeptChange={handleDeptChange}
            userDeptName={isAdmin ? '' : (DEPT_DISPLAY_NAMES[primaryDept] || (primaryDept ? primaryDept.toUpperCase() : ''))}
            onHandoverClick={(job) => setActiveHandoverJob(job)}
          />
        </div>

        {isAdmin && (
          <div className="xl:col-span-4 space-y-4 min-w-0">
            <LiveMonitorWidget selectedDept={selectedDept} />

            <LiveActivityWidget
              selectedDept={selectedDept}
              viewAllPath={isKeval ? '/admin/live-activity' : '/admin/live-monitor'}
            />

            {/* Quick Reports Card */}
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
                    <FileSpreadsheet size={14} strokeWidth={2.2} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 truncate">Reports &amp; Export</h3>
                </div>
                <Link
                  to="/admin/reports"
                  className="text-[11px] font-semibold text-[#C8102E] hover:text-[#9E0B22] inline-flex items-center gap-1 shrink-0"
                >
                  <span>Full Reports</span>
                  <ArrowRight size={12} />
                </Link>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Download an Excel register for <strong className="text-slate-700">{selectedDeptLabel}</strong> or open the full Reports center for PDF and department-wise tables.
              </p>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exporting}
                className="w-full h-9 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet size={14} />
                <span>{exporting ? 'Generating Excel...' : `Download ${selectedDeptLabel} Excel`}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Department Handover Modal */}
      {activeHandoverJob && (
        <DepartmentHandoverModal
          job={activeHandoverJob}
          isOpen={Boolean(activeHandoverJob)}
          onClose={() => setActiveHandoverJob(null)}
          onHandoverSuccess={() => {
            setActiveHandoverJob(null);
            fetchData();
          }}
        />
      )}
    </div>
  );
}
