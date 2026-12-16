import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import {
  ArrowRight,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Eye,
  Plus,
  User,
  X,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { isKevalUser } from '../../config/authUtils';
import Pagination from '../../components/common/Pagination';
import JobManagementCards from '../../components/jobs/JobManagementCards';
import JobManagementModal from '../../components/jobs/JobManagementModal';
import AddJobsToProjectModal from './job-planning/AddJobsToProjectModal';
import { formatDateDMY } from '../../utils/dateFormat';

const PROJECT_COLORS = [
  '#2B4FA8', '#F97316', '#18A058', '#7C3AED', '#C8102E',
  '#0EA5E9', '#EAB308', '#14B8A6', '#EC4899', '#64748B',
];

const CATEGORY_META = [
  { key: 'planned', label: 'Planned Jobs', shortLabel: 'Planned', color: '#94A3B8', badge: 'bg-slate-100 text-slate-700 border-slate-300', kpiKey: 'plannedJobs' },
  { key: 'in_progress', label: 'In Progress Jobs', shortLabel: 'In Progress', color: '#F97316', badge: 'bg-orange-50 text-orange-700 border-orange-200', kpiKey: 'inProgressJobs' },
  { key: 'completed', label: 'Completed Jobs', shortLabel: 'Completed', color: '#3B82C4', badge: 'bg-blue-50 text-blue-700 border-blue-200', kpiKey: 'completedJobs' },
  { key: 'on_hold', label: 'On Hold Jobs', shortLabel: 'On Hold', color: '#7C3AED', badge: 'bg-purple-50 text-purple-700 border-purple-200', kpiKey: 'onHoldJobs' },
  { key: 'overdue', label: 'Overdue Jobs', shortLabel: 'Overdue', color: '#C8102E', badge: 'bg-red-50 text-[#C8102E] border-red-200', kpiKey: 'overdueJobs' },
];

const CATEGORY_BY_KEY = CATEGORY_META.reduce((acc, c) => {
  acc[c.key] = c;
  return acc;
}, {});

const DEPT_OPTIONS = [
  { value: '', label: 'All Departments' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'design', label: 'Electrical Design' },
  { value: 'mechanical', label: 'Mechanical Design' },
  { value: 'purchase', label: 'Procurement' },
  { value: 'production', label: 'Production & QC & Dispatch' },
  { value: 'qc', label: 'QC' },
  { value: 'dispatch', label: 'Dispatch' },
];

const RADIAN = Math.PI / 180;

function renderInnerPercent({ cx, cy, midAngle, innerRadius, outerRadius, percent }) {
  if (!percent || percent < 0.05) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.52;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      fill="#FFFFFF"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={10}
      fontWeight={700}
    >
      {`${Math.round(percent * 100)}%`}
    </text>
  );
}

function formatLastUpdated(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = formatDateDMY(isoStr);
  const timePart = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${datePart} ${timePart}`;
}

export default function ProjectJobStatusMonitor({
  defaultDepartment = '',
  defaultProject = '',
  defaultStatus = '',
  defaultStartDate = '',
  defaultEndDate = '',
  previewMode = true,
  defaultPageSize = 5,
  pageSizeOptions = [5, 10, 20, 50],
  viewAllPath = '/admin/project-job-status',
  lockDepartment = false,
  isAdmin = true,
  hideHeader = false,
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isKeval = isKevalUser(user);

  const [data, setData] = useState(null);
  const [ganttJobs, setGanttJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [project, setProject] = useState(defaultProject);
  const [selectedProjectFilter, setSelectedProjectFilter] = useState('');
  const [department, setDepartment] = useState(defaultDepartment);
  const [statusFilter, setStatusFilter] = useState(defaultStatus);
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate] = useState(defaultStartDate);
  const [endDate] = useState(defaultEndDate);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [modalState, setModalState] = useState(null); // { job, initialPanel }
  const [collapsedProjects, setCollapsedProjects] = useState({});
  const [projectStatusFilters, setProjectStatusFilters] = useState({});
  const [addJobProjectName, setAddJobProjectName] = useState('');

  useEffect(() => {
    setDepartment(defaultDepartment);
  }, [defaultDepartment]);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);
      const params = {};
      if (project) params.project = project;
      if (department) params.department = department;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      // Fetch both aggregated job status and per-job schedule timelines in parallel
      const [statusRes, summaryRes] = await Promise.all([
        api.get('/analytics/project-job-status', { params }),
        api.get('/analytics/overdue-summary').catch(() => ({ data: { ganttJobs: [] } })),
      ]);
      setData(statusRes.data || null);
      setGanttJobs(Array.isArray(summaryRes.data?.ganttJobs) ? summaryRes.data.ganttJobs : []);
    } catch (err) {
      console.error('Failed to load project & job status monitoring:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [project, department, startDate, endDate]);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => loadData({ silent: true }), 30000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    setCurrentPage(1);
  }, [project, department, statusFilter, searchQuery, startDate, endDate]);

  const kpis = data?.kpis || {
    totalProjects: 0,
    totalJobs: 0,
    plannedJobs: 0,
    inProgressJobs: 0,
    completedJobs: 0,
    onHoldJobs: 0,
    overdueJobs: 0,
  };
  const distribution = useMemo(() => data?.distribution || CATEGORY_META.map((c) => ({ ...c, count: 0, percentage: 0 })), [data]);
  const projectOptions = data?.projects || [];
  const allJobs = useMemo(() => data?.jobs || [], [data]);

  const jobsByNormalizedProject = useMemo(() => {
    const map = new Map();
    allJobs.forEach((j) => {
      const key = ((j.projectName || 'Unassigned').trim() || 'Unassigned').toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(j);
    });
    return map;
  }, [allJobs]);

  const scopedByProjectJobs = useMemo(() => {
    if (!selectedProjectFilter) return allJobs;
    return allJobs.filter((j) => ((j.projectName || 'Unassigned').trim() || 'Unassigned') === selectedProjectFilter);
  }, [allJobs, selectedProjectFilter]);

  const filteredJobs = useMemo(() => {
    let list = statusFilter ? scopedByProjectJobs.filter((j) => j.dashboardCategory === statusFilter) : scopedByProjectJobs;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    const qNoHash = q.startsWith('#') ? q.slice(1).trim() : q;
    return list.filter((j) => {
      const haystack = [
        j.projectName,
        j.jobNo,
        j.jobName,
        j.departmentLabel,
        j.responsibleEngineer,
        j.originalStatus,
        j.dashboardCategoryLabel,
        j.overdueReason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q) || (qNoHash && haystack.includes(qNoHash));
    });
  }, [scopedByProjectJobs, statusFilter, searchQuery]);

  const schedulesByJobKey = useMemo(() => {
    const map = new Map();
    ganttJobs.forEach((gj) => {
      const scheds = Array.isArray(gj.schedules) ? gj.schedules : [];
      if (gj.jobId !== undefined && gj.jobId !== null) map.set(`id:${gj.jobId}`, scheds);
      if (gj.jobNo) map.set(`no:${String(gj.jobNo).trim().toLowerCase()}`, scheds);
    });
    return map;
  }, [ganttJobs]);

  const getSchedulesForJob = useCallback((job) => {
    if (!job) return [];
    const byNo = job.jobNo ? schedulesByJobKey.get(`no:${String(job.jobNo).trim().toLowerCase()}`) : null;
    if (byNo) return byNo;
    return schedulesByJobKey.get(`id:${job.jobId}`) || [];
  }, [schedulesByJobKey]);

  const detailPath = (jobId) => (isAdmin ? `/admin/jobs/${jobId}` : `/jobs/${jobId}`);

  const nonZeroSlices = distribution.filter((d) => d.count > 0);
  const donutData = nonZeroSlices.length > 0
    ? nonZeroSlices
    : [{ key: 'empty', label: 'No Jobs', count: 1, percentage: 0, color: '#E2E8F0' }];

  const totalFiltered = filteredJobs.length;
  const effectivePageSize = previewMode ? 5 : pageSize;
  const startIndex = previewMode ? 0 : (currentPage - 1) * effectivePageSize;
  const paginatedJobs = filteredJobs.slice(startIndex, startIndex + effectivePageSize);

  const handleToggleStatus = (key) => {
    setStatusFilter((prev) => (prev === key ? '' : key));
  };

  const handleReset = () => {
    setProject('');
    if (!lockDepartment) setDepartment('');
    setStatusFilter('');
    setStartDate('');
    setEndDate('');
  };

  const handleViewAll = () => {
    const params = new URLSearchParams();
    if (project) params.set('project', project);
    if (department) params.set('department', department);
    if (statusFilter) params.set('status', statusFilter);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const qs = params.toString();
    navigate(qs ? `${viewAllPath}?${qs}` : viewAllPath);
  };

  const activeCategoryMeta = statusFilter ? CATEGORY_BY_KEY[statusFilter] : null;

  const projectDonutData = useMemo(() => {
    const map = new Map();
    allJobs.forEach((j) => {
      const pName = (j.projectName || 'Unassigned').trim() || 'Unassigned';
      map.set(pName, (map.get(pName) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count], idx) => ({
        name,
        count,
        color: PROJECT_COLORS[idx % PROJECT_COLORS.length],
      }))
      .sort((a, b) => b.count - a.count);
  }, [allJobs]);

  const projectChartSeries = projectDonutData.length > 0
    ? projectDonutData
    : [{ name: 'No Projects', count: 1, color: '#E2E8F0' }];

  const timelineDonutStats = useMemo(() => {
    const counts = { planned: 0, in_progress: 0, completed: 0, on_hold: 0, overdue: 0 };
    scopedByProjectJobs.forEach((j) => {
      if (counts[j.dashboardCategory] !== undefined) counts[j.dashboardCategory] += 1;
    });
    const total = scopedByProjectJobs.length;
    const rows = CATEGORY_META.map((cat) => ({
      ...cat,
      count: counts[cat.key],
      pct: total > 0 ? Math.round((counts[cat.key] / total) * 100) : 0,
    }));
    const nonZero = rows.filter((r) => r.count > 0);
    return { total, rows, nonZero };
  }, [scopedByProjectJobs]);

  const timelineChartSeries = timelineDonutStats.nonZero.length > 0
    ? timelineDonutStats.nonZero
    : [{ key: 'empty', shortLabel: 'No Jobs', count: 1, color: '#E2E8F0' }];

  const handleToggleProject = (name) => {
    setSelectedProjectFilter((prev) => (prev === name ? '' : name));
    setCurrentPage(1);
  };

  const toggleProjectCollapse = (name) => {
    setCollapsedProjects((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const toggleProjectStatusFilter = (projectName, statusKey) => {
    setProjectStatusFilters((prev) => ({
      ...prev,
      [projectName]: prev[projectName] === statusKey ? '' : statusKey,
    }));
  };

  const deriveProjectStatus = (jobs) => {
    if (!jobs.length) return { label: 'No Jobs', badge: 'bg-slate-100 text-slate-500 border-slate-200' };
    if (jobs.some((j) => j.dashboardCategory === 'overdue')) {
      return { label: 'Overdue', badge: 'bg-red-50 text-[#C8102E] border-red-200' };
    }
    if (jobs.every((j) => j.dashboardCategory === 'completed')) {
      return { label: 'Completed', badge: 'bg-blue-50 text-blue-700 border-blue-200' };
    }
    if (jobs.every((j) => j.dashboardCategory === 'on_hold')) {
      return { label: 'On Hold', badge: 'bg-purple-50 text-purple-700 border-purple-200' };
    }
    if (jobs.some((j) => j.dashboardCategory === 'in_progress')) {
      return { label: 'In Progress', badge: 'bg-orange-50 text-orange-700 border-orange-200' };
    }
    return { label: 'Planned', badge: 'bg-slate-100 text-slate-700 border-slate-300' };
  };

  const overallStructureStats = useMemo(() => {
    const counts = { planned: 0, in_progress: 0, completed: 0, on_hold: 0, overdue: 0 };
    allJobs.forEach((j) => {
      if (counts[j.dashboardCategory] !== undefined) counts[j.dashboardCategory] += 1;
    });
    const total = allJobs.length;
    const rows = CATEGORY_META.map((cat) => ({
      key: cat.key,
      label: cat.label,
      shortLabel: cat.shortLabel,
      color: cat.color,
      count: counts[cat.key],
      pct: total > 0 ? Math.round((counts[cat.key] / total) * 100) : null,
    }));
    const nonZero = rows.filter((r) => r.count > 0);
    return { total, rows, nonZero };
  }, [allJobs]);

  const projectStructure = useMemo(() => {
    const colorMap = new Map();
    projectDonutData.forEach((p) => colorMap.set(p.name, p.color));

    const source = statusFilter
      ? scopedByProjectJobs.filter((j) => j.dashboardCategory === statusFilter)
      : scopedByProjectJobs;

    const map = new Map();
    source.forEach((j) => {
      const pName = (j.projectName || 'Unassigned').trim() || 'Unassigned';
      if (!map.has(pName)) map.set(pName, []);
      map.get(pName).push(j);
    });

    return Array.from(map.entries()).map(([projectName, jobs], idx) => {
      const counts = { planned: 0, in_progress: 0, completed: 0, on_hold: 0, overdue: 0 };
      jobs.forEach((j) => {
        if (counts[j.dashboardCategory] !== undefined) counts[j.dashboardCategory] += 1;
      });
      const statusSeries = CATEGORY_META.map((cat) => ({
        key: cat.key,
        label: cat.shortLabel,
        count: counts[cat.key],
        color: cat.color,
      })).filter((s) => s.count > 0);
      return {
        projectName,
        color: colorMap.get(projectName) || PROJECT_COLORS[idx % PROJECT_COLORS.length],
        jobs,
        overdueCount: counts.overdue,
        statusSeries: statusSeries.length > 0 ? statusSeries : [{ key: 'empty', label: 'No Jobs', count: 1, color: '#E2E8F0' }],
        hasData: statusSeries.length > 0,
      };
    });
  }, [projectDonutData, scopedByProjectJobs, statusFilter]);

  const totalStructureJobs = useMemo(
    () => projectStructure.reduce((sum, p) => sum + p.jobs.length, 0),
    [projectStructure]
  );

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3 sm:p-4 space-y-3">
      {/* Compact Title / View All bar (only in dashboard preview mode) */}
      {!hideHeader && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
            Project &amp; Job Status Monitoring
          </h2>
          {previewMode && (
            <button
              type="button"
              onClick={handleViewAll}
              className="h-[30px] px-3 rounded-full border border-[#C8102E]/30 bg-[#C8102E]/5 hover:bg-[#C8102E] text-[#C8102E] hover:text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>View All ({totalFiltered})</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>
      )}

      {/* Dual Compact Donut Charts (Keval V Shah): 1. Total Projects | 2. Total Jobs with Project Name & 5 Timeline Statuses */}
      {isKeval && !loading && (
        <div className="flex flex-wrap items-start gap-3">
          {/* Donut 1: Total Projects (click to filter Donut 2 & job cards) */}
          <div className="inline-flex flex-col sm:flex-row items-center gap-4 w-fit max-w-full bg-slate-50/70 border border-slate-200 rounded-xl p-2.5">
            <div className="relative w-[112px] h-[112px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={projectChartSeries}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius={32}
                    outerRadius={50}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    isAnimationActive={false}
                    onClick={(entry) => {
                      if (entry?.name && entry.name !== 'No Projects') handleToggleProject(entry.name);
                    }}
                  >
                    {projectChartSeries.map((entry) => {
                      const isDimmed = selectedProjectFilter && entry.name !== selectedProjectFilter && entry.name !== 'No Projects';
                      return (
                        <Cell
                          key={entry.name}
                          fill={entry.color}
                          opacity={isDimmed ? 0.35 : 1}
                          className={entry.name !== 'No Projects' ? 'cursor-pointer outline-none' : ''}
                        />
                      );
                    })}
                  </Pie>
                  {projectDonutData.length > 0 && (
                    <Tooltip
                      formatter={(value, name) => [`${value} ${value === 1 ? 'job' : 'jobs'}`, name]}
                      contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[8px] font-semibold uppercase text-slate-500">Projects</span>
                <span className="text-lg font-bold text-slate-900 leading-none tabular-nums">
                  {kpis.totalProjects}
                </span>
              </div>
            </div>

            {projectDonutData.length > 0 && (
              <div className="flex flex-col gap-1 max-h-[112px] overflow-y-auto pr-1">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Total Projects ({kpis.totalProjects})
                </span>
                {projectDonutData.map((p) => {
                  const active = selectedProjectFilter === p.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => handleToggleProject(p.name)}
                      className={`flex items-center gap-2 text-[11px] whitespace-nowrap px-1.5 py-0.5 rounded transition-colors cursor-pointer text-left ${
                        active ? 'bg-white ring-1 ring-slate-300 font-semibold' : 'hover:bg-white/80'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="font-medium text-slate-700 truncate max-w-[140px]" title={p.name}>
                        {p.name}
                      </span>
                      <span className="font-bold text-slate-900 ml-auto tabular-nums">
                        {p.count} {p.count === 1 ? 'job' : 'jobs'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Donut 2: Total Jobs with Active Project Name & 5 Timeline Statuses */}
          <div className="inline-flex flex-col sm:flex-row items-center gap-4 w-fit max-w-full bg-slate-50/70 border border-slate-200 rounded-xl p-2.5">
            <div className="relative w-[112px] h-[112px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={timelineChartSeries}
                    dataKey="count"
                    nameKey="shortLabel"
                    cx="50%"
                    cy="50%"
                    startAngle={90}
                    endAngle={-270}
                    innerRadius={32}
                    outerRadius={50}
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    isAnimationActive={false}
                    onClick={(entry) => {
                      if (entry?.key && entry.key !== 'empty') handleToggleStatus(entry.key);
                    }}
                  >
                    {timelineChartSeries.map((entry) => {
                      const isDimmed = statusFilter && entry.key !== statusFilter && entry.key !== 'empty';
                      return (
                        <Cell
                          key={entry.key}
                          fill={entry.color}
                          opacity={isDimmed ? 0.35 : 1}
                          className={entry.key !== 'empty' ? 'cursor-pointer outline-none' : ''}
                        />
                      );
                    })}
                  </Pie>
                  {timelineDonutStats.nonZero.length > 0 && (
                    <Tooltip
                      formatter={(value, name) => {
                        const pct = timelineDonutStats.total > 0 ? Math.round((value / timelineDonutStats.total) * 100) : 0;
                        return [`${value} ${value === 1 ? 'job' : 'jobs'} (${pct}%)`, name];
                      }}
                      contentStyle={{ fontSize: '11px', borderRadius: '8px', border: '1px solid #E2E8F0' }}
                    />
                  )}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
                <span className="text-[8px] font-semibold uppercase text-slate-500 truncate max-w-[60px]" title={selectedProjectFilter || 'Total Jobs'}>
                  {selectedProjectFilter || 'Total Jobs'}
                </span>
                <span className="text-lg font-bold text-slate-900 leading-none tabular-nums">
                  {timelineDonutStats.total}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600 truncate max-w-[190px]" title={selectedProjectFilter || 'All Projects'}>
                  Total Jobs: {timelineDonutStats.total} — {selectedProjectFilter || 'All Projects'}
                </span>
                {selectedProjectFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProjectFilter('');
                      setCurrentPage(1);
                    }}
                    aria-label="Clear project filter"
                    className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              {timelineDonutStats.rows.map((r) => {
                const active = statusFilter === r.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => handleToggleStatus(r.key)}
                    className={`flex items-center gap-2 text-[11px] whitespace-nowrap px-1.5 py-0.5 rounded transition-colors cursor-pointer text-left ${
                      active ? 'bg-white ring-1 ring-slate-300 font-semibold' : 'hover:bg-white/80'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: r.color }} />
                    <span className="font-medium text-slate-700">{r.shortLabel}</span>
                    <span className="font-bold text-slate-900 ml-auto tabular-nums">{r.count}</span>
                    <span className="text-[10px] text-slate-500 w-7 text-right tabular-nums">{r.pct}%</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Project & Job Structure · Overall Donut + Individual Project Cards with Donuts & Job Sub-Cards */}
      {isKeval && !loading && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Project &amp; Job Structure
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                {projectStructure.length} {projectStructure.length === 1 ? 'Project' : 'Projects'} · {totalStructureJobs} {totalStructureJobs === 1 ? 'Job' : 'Jobs'}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>

          {/* 1. Overall Job Status Donut (all unique jobs) */}
          <div className="px-4 py-3 bg-white border-b border-slate-200">
            <div className="inline-flex flex-col sm:flex-row items-center gap-5 w-fit max-w-full">
              <div className="relative w-[108px] h-[108px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={
                        overallStructureStats.nonZero.length > 0
                          ? overallStructureStats.nonZero
                          : [{ key: 'empty', shortLabel: 'No Jobs', count: 1, color: '#E2E8F0' }]
                      }
                      dataKey="count"
                      nameKey="shortLabel"
                      cx="50%"
                      cy="50%"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={30}
                      outerRadius={48}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      isAnimationActive={false}
                      onClick={(entry) => {
                        if (entry?.key && entry.key !== 'empty') handleToggleStatus(entry.key);
                      }}
                    >
                      {(overallStructureStats.nonZero.length > 0
                        ? overallStructureStats.nonZero
                        : [{ key: 'empty', color: '#E2E8F0' }]
                      ).map((entry) => (
                        <Cell
                          key={entry.key}
                          fill={entry.color}
                          opacity={statusFilter && entry.key !== statusFilter && entry.key !== 'empty' ? 0.35 : 1}
                          className={entry.key !== 'empty' ? 'cursor-pointer outline-none' : ''}
                        />
                      ))}
                    </Pie>
                    {overallStructureStats.nonZero.length > 0 && (
                      <Tooltip
                        formatter={(value, name) => {
                          const pct = overallStructureStats.total > 0 ? Math.round((value / overallStructureStats.total) * 100) : 0;
                          return [`${value} ${value === 1 ? 'job' : 'jobs'} (${pct}%)`, name];
                        }}
                        contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #E2E8F0' }}
                      />
                    )}
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-[8px] font-semibold uppercase text-slate-500">Total Jobs</span>
                  <span className="text-lg font-bold text-slate-900 leading-none tabular-nums">
                    {overallStructureStats.total}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 mb-0.5">
                  Overall Job Status (All Unique Jobs)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1">
                  {overallStructureStats.rows.map((r) => {
                    const active = statusFilter === r.key;
                    return (
                      <button
                        key={r.key}
                        type="button"
                        onClick={() => handleToggleStatus(r.key)}
                        className={`flex items-center gap-2 text-[11px] whitespace-nowrap px-1.5 py-0.5 rounded transition-colors cursor-pointer text-left ${
                          active ? 'bg-slate-100 ring-1 ring-slate-300 font-semibold' : 'hover:bg-slate-50'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: r.color }} />
                        <span className="font-medium text-slate-700">{r.label}</span>
                        <span className="font-bold text-slate-900 ml-auto tabular-nums">{r.count}</span>
                        {r.pct !== null && (
                          <span className="text-[10px] text-slate-500 w-8 text-right tabular-nums">{r.pct}%</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Individual Project Cards (Responsive Grid) */}
          {projectStructure.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No projects or jobs match the current selection.
            </div>
          ) : (
            <div className="p-3.5 grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
              {projectStructure.map((proj) => {
                const projStatus = deriveProjectStatus(proj.jobs);
                const localFilter = projectStatusFilters[proj.projectName] || '';
                const visibleJobs = localFilter
                  ? proj.jobs.filter((j) => j.dashboardCategory === localFilter)
                  : proj.jobs;
                const projTotal = proj.jobs.length;
                const projSeriesWithPct = CATEGORY_META.map((cat) => {
                  const count = proj.jobs.filter((j) => j.dashboardCategory === cat.key).length;
                  return {
                    key: cat.key,
                    label: cat.shortLabel,
                    color: cat.color,
                    count,
                    pct: projTotal > 0 ? Math.round((count / projTotal) * 100) : null,
                  };
                });
                const projNonZero = projSeriesWithPct.filter((s) => s.count > 0);

                return (
                  <div
                    key={proj.projectName}
                    className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3"
                  >
                    {/* Project Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: proj.color }}
                          />
                          <h4 className="text-sm font-bold text-slate-900 truncate" title={proj.projectName}>
                            {proj.projectName}
                          </h4>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 whitespace-nowrap">
                            {projTotal} {projTotal === 1 ? 'Job' : 'Jobs'}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${projStatus.badge}`}>
                            {projStatus.label}
                          </span>
                        </div>
                      </div>

                      {(isAdmin || isKeval) && (
                        <button
                          type="button"
                          onClick={() => setAddJobProjectName(proj.projectName)}
                          className="h-[28px] px-2.5 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shadow-2xs shrink-0"
                        >
                          <Plus size={12} strokeWidth={2.5} />
                          <span>Add Job</span>
                        </button>
                      )}
                    </div>

                    {/* Project Job Status Donut */}
                    <div className="flex flex-wrap items-center gap-4 bg-slate-50/70 border border-slate-200/80 rounded-lg p-2.5">
                      <div className="relative w-[88px] h-[88px] shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={
                                projNonZero.length > 0
                                  ? projNonZero
                                  : [{ key: 'empty', label: 'No Jobs', count: 1, color: '#E2E8F0' }]
                              }
                              dataKey="count"
                              nameKey="label"
                              cx="50%"
                              cy="50%"
                              startAngle={90}
                              endAngle={-270}
                              innerRadius={25}
                              outerRadius={40}
                              stroke="#FFFFFF"
                              strokeWidth={2}
                              isAnimationActive={false}
                              onClick={(entry) => {
                                if (entry?.key && entry.key !== 'empty') {
                                  toggleProjectStatusFilter(proj.projectName, entry.key);
                                }
                              }}
                            >
                              {(projNonZero.length > 0
                                ? projNonZero
                                : [{ key: 'empty', color: '#E2E8F0' }]
                              ).map((entry) => (
                                <Cell
                                  key={entry.key}
                                  fill={entry.color}
                                  opacity={localFilter && entry.key !== localFilter && entry.key !== 'empty' ? 0.35 : 1}
                                  className={entry.key !== 'empty' ? 'cursor-pointer outline-none' : ''}
                                />
                              ))}
                            </Pie>
                            {projNonZero.length > 0 && (
                              <Tooltip
                                formatter={(value, name) => {
                                  const pct = projTotal > 0 ? Math.round((value / projTotal) * 100) : 0;
                                  return [`${value} ${value === 1 ? 'job' : 'jobs'} (${pct}%)`, name];
                                }}
                                contentStyle={{ fontSize: '11px', borderRadius: '6px', border: '1px solid #E2E8F0' }}
                              />
                            )}
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-[7px] font-semibold uppercase text-slate-500">Jobs</span>
                          <span className="text-sm font-bold text-slate-900 leading-none tabular-nums">
                            {projTotal}
                          </span>
                        </div>
                      </div>

                      {projNonZero.length === 0 ? (
                        <span className="text-xs text-slate-400">No jobs in this project yet.</span>
                      ) : (
                        <div className="flex flex-col gap-0.5 flex-1 min-w-[140px]">
                          {projNonZero.map((s) => {
                            const active = localFilter === s.key;
                            return (
                              <button
                                key={s.key}
                                type="button"
                                onClick={() => toggleProjectStatusFilter(proj.projectName, s.key)}
                                className={`flex items-center gap-2 text-[11px] px-1.5 py-0.5 rounded transition-colors cursor-pointer text-left ${
                                  active ? 'bg-white ring-1 ring-slate-300 font-semibold' : 'hover:bg-white/80'
                                }`}
                              >
                                <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: s.color }} />
                                <span className="text-slate-700 font-medium">{s.label}</span>
                                <span className="font-bold text-slate-900 ml-auto tabular-nums">{s.count}</span>
                                <span className="text-[10px] text-slate-500 w-8 text-right tabular-nums">{s.pct}%</span>
                              </button>
                            );
                          })}
                          {localFilter && (
                            <button
                              type="button"
                              onClick={() => toggleProjectStatusFilter(proj.projectName, localFilter)}
                              className="inline-flex items-center gap-1 text-[10px] text-[#C8102E] font-semibold mt-1 hover:underline cursor-pointer w-fit"
                            >
                              <X size={10} />
                              Clear filter
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Individual Job Cards */}
                    <div className="space-y-2">
                      {visibleJobs.map((job) => {
                        const catMeta = CATEGORY_BY_KEY[job.dashboardCategory] || CATEGORY_META[0];
                        const eng = job.responsibleEngineer || 'Unassigned';
                        const isUnassigned = eng.toLowerCase() === 'unassigned';
                        return (
                          <div
                            key={`${job.jobId}-${job.jobNo}`}
                            className="rounded-lg border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 p-3 space-y-1.5 transition-colors"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-xs font-bold text-slate-900 shrink-0">
                                  #{job.jobNo}
                                </span>
                                <span className="text-xs font-semibold text-slate-800 truncate" title={job.jobName}>
                                  {job.jobName || '—'}
                                </span>
                              </div>
                              <span className={`px-2 py-0.5 rounded-[3px] border text-[10px] font-bold whitespace-nowrap shrink-0 ${catMeta.badge}`}>
                                {catMeta.shortLabel}
                                {job.overdueDays > 0 ? ` (${job.overdueDays}d)` : ''}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                                <span className={`inline-flex items-center gap-1 ${isUnassigned ? 'text-slate-400 italic' : 'font-medium text-slate-700'}`}>
                                  <User size={11} className={isUnassigned ? 'text-slate-300' : 'text-slate-500'} />
                                  {eng}
                                </span>
                                <span className="text-slate-500">{job.departmentLabel || '—'}</span>
                                <span className="font-mono text-[10.5px] text-slate-600">
                                  End: {formatDateDMY(job.plannedEndDate)}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => navigate(detailPath(job.jobId))}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C8102E] hover:text-[#9E0B22] hover:underline cursor-pointer shrink-0"
                              >
                                <span>View Job</span>
                                <ArrowRight size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Active Segment Filter Chip */}
      {activeCategoryMeta && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">Filtered by status:</span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${activeCategoryMeta.badge}`}>
            {activeCategoryMeta.label} ({totalFiltered})
            <button
              type="button"
              onClick={() => setStatusFilter('')}
              aria-label="Clear status filter"
              className="hover:opacity-75 cursor-pointer"
            >
              <X size={12} />
            </button>
          </span>
        </div>
      )}

      {/* Inline 3-Card-Per-Job List (Replaces Table & Popup) */}
      <div className="space-y-4">
        {loading ? (
          <div className="py-10 text-center text-xs text-slate-400 border border-slate-200 rounded-xl bg-slate-50/40">
            Loading job cards...
          </div>
        ) : paginatedJobs.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400 border border-slate-200 rounded-xl bg-slate-50/40">
            No jobs match the selected filters.
          </div>
        ) : (
          paginatedJobs.map((job) => {
            const jobSchedules = getSchedulesForJob(job);
            const cleanProjName = (job.projectName || 'Unassigned').trim() || 'Unassigned';
            const siblingJobs = jobsByNormalizedProject.get(cleanProjName.toLowerCase()) || [job];
            return (
              <div
                key={`${job.jobId}-${job.jobNo}`}
                className="bg-slate-50/70 rounded-xl border border-slate-200 p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <p className="text-sm text-slate-600 truncate">
                      Project: <strong className="font-bold text-slate-900">{cleanProjName}</strong>
                      {job.departmentLabel ? <span className="text-slate-500"> &middot; {job.departmentLabel}</span> : null}
                    </p>
                    <h3 className="text-xs text-slate-600 truncate mt-0.5">
                      <strong className="font-bold text-slate-900">Job #{job.jobNo}</strong>
                      <span> &mdash; {job.jobName || 'Unnamed Job'}</span>
                    </h3>
                  </div>

                  {siblingJobs.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1 text-[10.5px] shrink-0">
                      <span className="text-slate-500 font-medium mr-0.5">
                        Jobs ({siblingJobs.length}):
                      </span>
                      {siblingJobs.map((sib) => {
                        const isCurrent = String(sib.jobId) === String(job.jobId);
                        return (
                          <button
                            key={`${sib.jobId}-${sib.jobNo}`}
                            type="button"
                            onClick={() => {
                              if (!isCurrent) {
                                setModalState({
                                  job: sib,
                                  initialPanel: 'cards',
                                  schedules: getSchedulesForJob(sib)
                                });
                              }
                            }}
                            className={`px-1.5 py-0.5 rounded font-mono font-bold border transition-colors ${
                              isCurrent
                                ? 'bg-[#C8102E] text-white border-[#C8102E]'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E] cursor-pointer'
                            }`}
                          >
                            #{sib.jobNo}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <JobManagementCards
                  job={job}
                  schedules={jobSchedules}
                  loading={loading}
                  onViewDetails={() => navigate(detailPath(job.jobId))}
                  onViewTimeline={() => setModalState({ job, initialPanel: 'timeline', schedules: jobSchedules })}
                  onViewAnalytics={() => setModalState({ job, initialPanel: 'analytics', schedules: jobSchedules })}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Bottom-right View All footer in preview mode, full pagination otherwise */}
      {!loading && totalFiltered > 0 && previewMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <span className="text-xs text-slate-500">
            Showing latest {Math.min(5, totalFiltered)} of {totalFiltered} {totalFiltered === 1 ? 'job' : 'jobs'}
          </span>
          <button
            type="button"
            onClick={handleViewAll}
            className="h-[32px] px-4 rounded-lg bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>View All ({totalFiltered})</span>
            <ArrowRight size={14} />
          </button>
        </div>
      ) : (
        !loading && totalFiltered > 0 && (
          <Pagination
            currentPage={currentPage}
            totalItems={totalFiltered}
            pageSize={pageSize}
            pageSizeOptions={pageSizeOptions}
            onPageChange={(page) => setCurrentPage(page)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setCurrentPage(1);
            }}
          />
        )
      )}

      {/* Detailed Timeline / Analytics Panel Modal (skips the 3-card step) */}
      <JobManagementModal
        job={modalState?.job || null}
        isAdmin={isAdmin}
        initialPanel={modalState?.initialPanel || 'timeline'}
        initialSchedules={modalState?.schedules ?? null}
        onClose={() => setModalState(null)}
      />

      {/* Existing Add Jobs To Project Modal (pre-selects Project Name & refreshes real DB data) */}
      <AddJobsToProjectModal
        isOpen={Boolean(addJobProjectName)}
        projectName={addJobProjectName}
        existingJobs={allJobs.map((j) => ({
          ...j,
          panelName: j.jobName,
          responsibleEnggName: j.responsibleEngineer === 'Unassigned' ? '' : j.responsibleEngineer,
        }))}
        onClose={() => setAddJobProjectName('')}
        onSaved={async () => {
          setAddJobProjectName('');
          await loadData({ silent: true });
        }}
      />
    </section>
  );
}
