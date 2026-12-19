import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Briefcase, UserCheck, Pencil, Factory,
  ArrowRight, FileSpreadsheet,
  Clock, Activity, ShieldAlert
} from 'lucide-react';
import WorkflowRoadmap from '../components/WorkflowRoadmap';
import DepartmentHandoverModal from '../jobs/DepartmentHandoverModal';
import {
  isMarketingHandoverSource,
  submitDirectMarketingToRohitHandover,
} from '../jobs/utils/directMarketingHandover';
import { isMarketingUser, cleanJobNo } from '../config/marketingFormConfig';
import { isAdminUser, isKevalUser } from '../config/authUtils';
import { formatDateDMY } from '../utils/dateFormat';
import MarketingJobDashboard from './MarketingJobDashboard';
import DepartmentDashboard, { resolveDepartmentKey } from './DepartmentDashboard';
import IncomingHandoverPanel from './components/IncomingHandoverPanel';
import DepartmentOverviewDonut from './components/DepartmentOverviewDonut';
import AllDepartmentJobPlanningOverview from './components/AllDepartmentJobPlanningOverview';
import ProjectJobTree from './components/job-planning/ProjectJobTree';
import AddJobsToProjectModal from './components/job-planning/AddJobsToProjectModal';
import SearchJobsSection from '../components/SearchJobsSection';
import {
  formatActivityTimestamp,
  formatRelativeTime,
  formatActivitySummary
} from './components/DepartmentActivityModal';

const ACTIVITY_DOT_COLORS = [
  'bg-[#C8102E]',
  'bg-emerald-500',
  'bg-blue-500',
  'bg-amber-500',
  'bg-purple-500',
];

function getActivityEmployeeName(act) {
  const nv = act?.newValue && typeof act.newValue === 'object' ? act.newValue : {};
  return String(nv.senderName || act?.performedBy || act?.performed_by || act?.updated_by || 'System').trim();
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isKeval = useMemo(() => isKevalUser(user), [user]);
  const isAdmin = useMemo(() => isAdminUser(user), [user]);
  const isMkt = isMarketingUser(user);

  const urlDept = searchParams.get('department');
  const isolatedDeptKey = isAdmin ? resolveDepartmentKey(urlDept) : null;

  const [jobs, setJobs] = useState([]);
  const [stats, setStats] = useState(null);
  const [handoverStats, setHandoverStats] = useState(null);
  const [incomingItems, setIncomingItems] = useState([]);
  const [overdueItems, setOverdueItems] = useState([]);
  const [activities, setActivities] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [overviewViewMode, setOverviewViewMode] = useState('table');
  const [exporting, setExporting] = useState(false);
  const [activeHandoverJob, setActiveHandoverJob] = useState(null);
  const [handoverTab, setHandoverTab] = useState('pending');
  const [addJobsProject, setAddJobsProject] = useState('');
  const [approvingHandoverJobId, setApprovingHandoverJobId] = useState(null);
  const [registerDeptFilter, setRegisterDeptFilter] = useState('all');

  const userDeptLabel = useMemo(() => {
    const raw = String((Array.isArray(user?.departments) && user.departments[0]) || '').trim().toLowerCase();
    if (!raw) return 'Department';
    if (raw === 'design' || raw.includes('elect')) return 'Electrical Design';
    if (raw.includes('mech')) return 'Mechanical Design';
    if (raw.includes('purch') || raw.includes('proc')) return 'Purchase';
    if (raw.includes('prod')) return 'Production';
    if (raw === 'qc' || raw.includes('test')) return 'Testing / QC';
    if (raw.includes('disp')) return 'Dispatch';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [user?.departments]);

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const res = await api.get('/export/xlsx', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'job-planning-all-departments.xlsx');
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

  const fetchData = useCallback(async ({ signal } = {}) => {
    if ((isMkt && !isAdmin) || isolatedDeptKey) return;

    const jobsPromise = api
      .get('/jobs', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        const raw = res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
        setJobs(raw);
      })
      .catch(() => {});

    const statsPromise = api
      .get('/jobs/stats', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        setStats(res.data || null);
      })
      .catch(() => {});

    const handoverStatsPromise = api
      .get('/jobs/handovers/stats', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        setHandoverStats(res.data || null);
      })
      .catch(() => {});

    const incomingPromise = api
      .get('/jobs/incoming/list', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        const raw = res.data?.items || res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
        setIncomingItems(raw);
      })
      .catch(() => {});

    const overduePromise = api
      .get('/analytics/overdue-summary', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        setOverdueItems(Array.isArray(res.data?.items) ? res.data.items : []);
      })
      .catch(() => {});

    const actPromise = api
      .get('/jobs/activities/all?limit=25', { signal })
      .then((res) => {
        if (signal?.aborted) return;
        setActivities(Array.isArray(res.data?.activities) ? res.data.activities : []);
      })
      .catch(() => {});

    const deptsPromise = isAdmin
      ? api
          .get('/departments', { signal })
          .then((res) => {
            if (signal?.aborted) return;
            const raw = res.data?.departments || (Array.isArray(res.data) ? res.data : []);
            setDepartments(Array.isArray(raw) ? raw : []);
          })
          .catch(() => {})
      : Promise.resolve();

    await Promise.allSettled([
      jobsPromise,
      statsPromise,
      handoverStatsPromise,
      incomingPromise,
      overduePromise,
      actPromise,
      deptsPromise,
    ]);
  }, [isMkt, isAdmin, isolatedDeptKey]);

  useEffect(() => {
    const controller = new AbortController();
    let sseTimer = null;
    fetchData({ signal: controller.signal });

    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token && !isolatedDeptKey && !(isMkt && !isAdmin)) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onmessage = () => {
          clearTimeout(sseTimer);
          sseTimer = setTimeout(() => {
            fetchData({ signal: controller.signal });
          }, 400);
        };
      } catch {
        // silent fallback
      }
    }

    return () => {
      controller.abort();
      clearTimeout(sseTimer);
      if (eventSource) eventSource.close();
    };
  }, [fetchData, isolatedDeptKey, isMkt, isAdmin]);

  // Deduplicated unique jobs from PostgreSQL
  const uniqueJobs = useMemo(() => {
    const seen = new Set();
    return jobs.filter((j) => {
      const id = j?.id ?? j?._id;
      if (id === undefined || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [jobs]);

  const isElectricalDesignUser = !isAdmin && userDeptLabel === 'Electrical Design';

  const registerJobs = useMemo(() => {
    if (!isAdmin || registerDeptFilter === 'all') return uniqueJobs;
    return uniqueJobs.filter((j) => {
      const cur = String(j?.currentDepartment || '').toLowerCase();
      const tgt = String(j?.targetDepartment || '').toLowerCase();
      const vis = Array.isArray(j?.visibleToDepartments) ? j.visibleToDepartments.map((d) => String(d).toLowerCase()) : [];
      return cur === registerDeptFilter || tgt === registerDeptFilter || vis.includes(registerDeptFilter);
    });
  }, [uniqueJobs, isAdmin, registerDeptFilter]);

  // 3 Dynamic KPI Counts
  const totalJobsCount = stats?.overall?.total ?? uniqueJobs.length;

  const inDesignCount = useMemo(() => {
    return uniqueJobs.filter((j) => {
      const ds = j?.departmentStatus || {};
      const isDone = String(j?.lifecycleStatus || '').toLowerCase() === 'completed' || ds.dispatch === 'completed';
      if (isDone) return false;
      return ds.design === 'in_progress' || ds.mechanical === 'in_progress'
        || (ds.marketing === 'completed' && ds.design !== 'completed');
    }).length;
  }, [uniqueJobs]);

  const inProductionCount = useMemo(() => {
    return uniqueJobs.filter((j) => {
      const ds = j?.departmentStatus || {};
      const isDone = String(j?.lifecycleStatus || '').toLowerCase() === 'completed' || ds.dispatch === 'completed';
      if (isDone) return false;
      return ds.production === 'in_progress' || ds.qc === 'in_progress' || ds.dispatch === 'in_progress'
        || (ds.design === 'completed' && ds.production !== 'completed');
    }).length;
  }, [uniqueJobs]);

  // Overdue items strictly from /api/analytics/overdue-summary
  const overdueOnly = useMemo(() => {
    return overdueItems.filter((item) => {
      const s = String(item?.overdueStatus || '').toLowerCase();
      return s.includes('overdue') || s.includes('late') || Number(item?.overdueDays || 0) > 0;
    });
  }, [overdueItems]);

  if (isMkt && !isAdmin) {
    return <MarketingJobDashboard />;
  }

  if (isolatedDeptKey) {
    return <DepartmentDashboard departmentKey={isolatedDeptKey} />;
  }

  const kpiCards = [
    {
      key: 'total',
      label: 'Total Jobs',
      value: totalJobsCount,
      Icon: Briefcase,
      circleCls: 'bg-[#C8102E] text-white',
      bgCls: 'bg-gradient-to-br from-white via-white to-rose-50/70',
    },
    {
      key: 'design',
      label: 'In Design',
      value: inDesignCount,
      Icon: Pencil,
      circleCls: 'bg-rose-700 text-white',
      bgCls: 'bg-gradient-to-br from-white via-white to-pink-50/70',
    },
    {
      key: 'production',
      label: 'In Production',
      value: inProductionCount,
      Icon: Factory,
      circleCls: 'bg-emerald-500 text-white',
      bgCls: 'bg-gradient-to-br from-white via-white to-emerald-50/70',
    },
  ];

  const jobsRegisterNode = (
    <SearchJobsSection
      jobs={registerJobs}
      onRefresh={() => fetchData()}
      isAdmin={isAdmin}
      selectedDept={registerDeptFilter}
      onDeptChange={setRegisterDeptFilter}
      userDeptName={isAdmin ? 'Global Master' : userDeptLabel}
    />
  );

  return (
    <div className="space-y-3.5 pb-6">
      {/* ROW 1 — 3 Colored-Circle KPI Cards (Compact, Non-Clickable) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {kpiCards.map(({ key, label, value, Icon, circleCls, bgCls }) => (
          <div
            key={key}
            className={`text-left rounded-xl border border-slate-200/90 px-3 py-1.5 shadow-2xs flex items-center gap-2.5 min-w-0 select-none ${bgCls}`}
          >
            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 shadow-xs ${circleCls}`}>
              <Icon size={14} strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <span className="text-base sm:text-lg font-bold text-slate-900 tabular-nums leading-none block">
                {value}
              </span>
              <span className="text-[11px] font-semibold text-slate-600 block truncate mt-0.5">
                {label}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* ROW 2 — Icon-Only Complete Job Workflow Strip (Non-Clickable, Compact; Hidden for Keval V Shah) */}
      {!isKeval && (
        <WorkflowRoadmap
          mode="unified"
          jobs={uniqueJobs}
          stats={stats}
        />
      )}

      {/* ROWS 3 & 4 — Main 9/3 Split Matching Uploaded Reference */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT 9 COLUMNS: (Handover + Dept Overview) over (Project & Job Structure + Overdue Monitoring) */}
        <div className="xl:col-span-9 space-y-4 min-w-0">
          {/* Row 3 Left: Incoming Job (Department Users Only; Jobs Register removed for Admins on main dashboard) */}
          {!isAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-12 min-w-0">
                <IncomingHandoverPanel
                  jobs={uniqueJobs}
                  incomingItems={incomingItems}
                  overdueItems={overdueItems}
                  activeTab={isElectricalDesignUser ? 'all' : handoverTab}
                  onTabChange={setHandoverTab}
                  onReviewHandover={async (job) => {
                    if (isMarketingHandoverSource(user)) {
                      try {
                        const { rohitName } = await submitDirectMarketingToRohitHandover(job);
                        alert(`Handed over to ${rohitName} (Electrical Design).`);
                        await fetchData();
                      } catch (err) {
                        alert(err?.response?.data?.detail || 'Failed to handover job to Rohit.');
                      }
                      return;
                    }
                    setActiveHandoverJob(job);
                  }}
                  onApproveHandover={async (job) => {
                    const targetId = job?.id ?? job?.externalId;
                    if (!targetId) return;
                    setApprovingHandoverJobId(targetId);
                    try {
                      await api.post(`/jobs/${targetId}/incoming/accept`, {});
                      await fetchData();
                    } catch (err) {
                      alert(err.response?.data?.detail || 'Failed to approve handover.');
                    } finally {
                      setApprovingHandoverJobId(null);
                    }
                  }}
                  approvingJobId={approvingHandoverJobId}
                  showDesignClientCols={isAdmin || isElectricalDesignUser}
                  isElectricalDesignUser={isElectricalDesignUser}
                  currentUser={user}
                  isAdmin={isAdmin}
                  onViewAll={() => navigate(isAdmin ? '/admin/my-tasks' : '/my-tasks')}
                />
              </div>
            </div>
          )}

          {/* Row 4 Left: Admin Control Center (All Dept Overview 7/12 + Donut 5/12) or Non-Admin (Overdue Monitoring + Project Tree) */}
          {isAdmin ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className={`${overviewViewMode === 'timeline' ? 'lg:col-span-12' : 'lg:col-span-7'} min-w-0`}>
                <AllDepartmentJobPlanningOverview
                  jobs={uniqueJobs}
                  overdueItems={overdueOnly}
                  departments={departments}
                  onViewModeChange={setOverviewViewMode}
                  onSelectDepartment={(deptKey) =>
                    navigate(`/admin/dashboard?department=${encodeURIComponent(deptKey)}`)
                  }
                />
              </div>
              <div className={`${overviewViewMode === 'timeline' ? 'lg:col-span-12' : 'lg:col-span-5'} min-w-0`}>
                <DepartmentOverviewDonut
                  jobs={uniqueJobs}
                  onViewAll={() => navigate('/admin/project-job-status')}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className={`${isElectricalDesignUser ? 'lg:col-span-12' : 'lg:col-span-7'} min-w-0`}>
                <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full">
                  {/* Solid #C8102E Header Bar */}
                  <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldAlert size={15} className="text-white shrink-0" />
                      <h3 className="text-sm font-bold text-white truncate">
                        Overdue Monitoring &amp; Department Timelines
                      </h3>
                    </div>
                    <Link
                      to="/admin/overdue-monitoring"
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
                    >
                      <span>View All ({overdueItems.length})</span>
                      <ArrowRight size={13} />
                    </Link>
                  </div>

                  {/* Big Overdue Callout */}
                  <div className="px-4 pt-3 pb-2 flex items-center gap-3 border-b border-slate-100">
                    <div className="w-10 h-10 rounded-full bg-red-50 text-[#C8102E] flex items-center justify-center shrink-0">
                      <Clock size={20} strokeWidth={2} />
                    </div>
                    <div>
                      <div className="text-xl font-bold text-[#C8102E] tabular-nums leading-none">
                        {overdueOnly.length}
                      </div>
                      <div className="text-xs font-semibold text-slate-600 mt-0.5">
                        Overdue Jobs
                      </div>
                    </div>
                  </div>

                  {/* Compact Overdue Table */}
                  <div className="p-3.5 flex-1 min-w-0">
                    {overdueOnly.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        No overdue jobs right now.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[500px] text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                              <th className="py-2 px-2.5 whitespace-nowrap">Job No.</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Project</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Department</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Engineer</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Original End</th>
                              <th className="py-2 px-2.5 whitespace-nowrap">Delay Reason</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {overdueOnly.slice(0, 5).map((item, idx) => (
                              <tr
                                key={item.scheduleId || `${item.jobId}-${idx}`}
                                onClick={() => {
                                  if (!item.jobId) return;
                                  const deptQs = item.department ? `?department=${encodeURIComponent(String(item.department).toLowerCase())}` : '';
                                  navigate(`/admin/jobs/${item.jobId}${deptQs}`);
                                }}
                                className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                              >
                                <td className="py-2 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                                  {cleanJobNo(item.jobNo) || '—'}
                                </td>
                                <td className="py-2 px-2.5 text-slate-700 max-w-[115px] truncate" title={item.projectName}>
                                  {item.projectName || '—'}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap">
                                  {item.departmentLabel || item.department || '—'}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600 max-w-[105px] truncate" title={item.responsibleEngineer}>
                                  {item.responsibleEngineer || 'Unassigned'}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                                  {formatDateDMY(item.originalEndDate, '—')}
                                </td>
                                <td className="py-2 px-2.5 text-slate-600 max-w-[120px] truncate" title={item.latestDelayReason}>
                                  {item.latestDelayReason || 'Pending Reason'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {!isElectricalDesignUser && (
                <div className="lg:col-span-5 min-w-0">
                  <ProjectJobTree
                    jobs={uniqueJobs}
                    onOpenJob={(j) => {
                      const dept = encodeURIComponent((j.currentDepartment || j.targetDepartment || 'marketing').toLowerCase());
                      navigate(`/jobs/${j.id}?department=${dept}`);
                    }}
                    onAddJobToProject={(projectName) => setAddJobsProject(projectName)}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT 3 COLUMNS: Live Activity + Reports & Export */}
        <aside className={`xl:col-span-3 flex flex-col gap-4 min-w-0 ${isKeval ? 'self-start' : ''}`}>
          {/* Live Activity */}
          <section className={`bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 ${isKeval ? '' : 'flex-1'}`}>
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Activity size={15} className="text-white shrink-0" />
                <h3 className="text-sm font-bold text-white truncate">Live Activity</h3>
              </div>
              <Link
                to={isKeval ? '/admin/live-activity' : '/admin/live-monitor'}
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
              >
                <span>View All</span>
                <ArrowRight size={13} />
              </Link>
            </div>

            <div className={`p-3.5 overflow-y-auto max-h-[520px] ${isKeval ? '' : 'flex-1'}`}>
              {activities.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">No recent activity.</p>
              ) : (
                <ol className="relative border-l-2 border-slate-100 ml-2 space-y-4">
                  {activities.slice(0, 6).map((act, idx) => {
                    const dotCls = ACTIVITY_DOT_COLORS[idx % ACTIVITY_DOT_COLORS.length];
                    const jobNo = act.jobNo ? cleanJobNo(act.jobNo) : '';
                    const empName = getActivityEmployeeName(act);
                    const ts = formatActivityTimestamp(act.timestamp);
                    const rel = formatRelativeTime(act.timestamp);
                    return (
                      <li key={act.id || idx} className="ml-4 relative">
                        <span className={`absolute -left-[22px] top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${dotCls}`} />
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {jobNo ? (
                            act.jobId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const deptQs = act.department ? `?department=${encodeURIComponent(String(act.department).toLowerCase())}` : '';
                                  navigate(`/admin/jobs/${act.jobId}${deptQs}`);
                                }}
                                className="hover:text-[#C8102E] cursor-pointer"
                              >
                                Job #{jobNo}
                              </button>
                            ) : (
                              <span>Job #{jobNo}</span>
                            )
                          ) : (
                            <span>{empName}</span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-snug line-clamp-2">
                          {formatActivitySummary(act)}
                        </p>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {ts || rel}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </section>

          {/* Reports & Export */}
          <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden shrink-0">
            <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet size={15} className="text-white shrink-0" />
                <h3 className="text-sm font-bold text-white truncate">Reports &amp; Export</h3>
              </div>
              <Link
                to="/admin/reports"
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0"
              >
                <span>View All</span>
                <ArrowRight size={13} />
              </Link>
            </div>
            <div className="p-3.5 space-y-3">
              <p className="text-xs text-slate-500 leading-relaxed">
                Download an Excel register for <strong className="text-slate-700">All Departments</strong> or open the full Reports center for PDF and department-wise tables.
              </p>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exporting}
                className="w-full h-9 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <FileSpreadsheet size={14} />
                <span>{exporting ? 'Generating Excel...' : 'Download All Departments Excel'}</span>
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* Unified Jobs Register (Non-Admin Department Users, Excluding Electrical Design) */}
      {!isAdmin && !isElectricalDesignUser && jobsRegisterNode}

      {/* Add Job(s) to Project Modal (reused unchanged for ProjectJobTree '+' button) */}
      <AddJobsToProjectModal
        isOpen={Boolean(addJobsProject)}
        onClose={() => setAddJobsProject('')}
        projectName={addJobsProject}
        existingJobs={uniqueJobs}
        onSaved={fetchData}
      />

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
