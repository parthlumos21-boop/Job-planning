import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import {
  Search, X, RefreshCw, Megaphone, Compass, Settings,
  ShoppingBag, Factory, Calendar, User, ArrowRight,
  Briefcase, Layers
} from 'lucide-react';
import { cleanJobNo } from '../config/marketingFormConfig';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';

const DEPT_ICON_MAP = {
  marketing: Megaphone,
  design: Compass,
  mechanical: Settings,
  purchase: ShoppingBag,
  production: Factory
};

const DEPARTMENTS = TRACKED_DEPARTMENTS.map((d) => ({
  key: d.key,
  name: d.label,
  icon: DEPT_ICON_MAP[d.key] || Megaphone
}));

export default function SearchJobsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQuery = searchParams.get('search') || '';
  const urlDept = searchParams.get('department') || 'all';
  const validDeptKeys = useMemo(() => new Set(DEPARTMENTS.map((d) => d.key)), []);
  const selectedDeptFilter = validDeptKeys.has(urlDept) ? urlDept : 'all';

  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Sync url param if provided
  useEffect(() => {
    setSearchQuery(urlQuery);
  }, [urlQuery]);

  const handleDeptSelect = (deptKey) => {
    const next = new URLSearchParams(searchParams);
    if (!deptKey || deptKey === 'all') {
      next.delete('department');
    } else {
      next.set('department', deptKey);
    }
    setSearchParams(next, { replace: true });
  };

  const handleSearchInput = (val) => {
    setSearchQuery(val);
    const next = new URLSearchParams(searchParams);
    if (val.trim()) {
      next.set('search', val);
    } else {
      next.delete('search');
    }
    setSearchParams(next, { replace: true });
  };

  const fetchJobs = useCallback(async () => {
    try {
      setRefreshing(true);
      const res = await api.get('/jobs');
      const rawJobs = res.data?.jobs || (Array.isArray(res.data) ? res.data : []);
      setJobs(rawJobs);
    } catch (err) {
      console.error('Failed to load jobs for search:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  // Helper to determine which department a job currently belongs to
  const getJobDepartmentKey = (job) => {
    const cur = (job.currentDepartment || '').toLowerCase().trim();
    if (cur) {
      if (cur === 'dispatch' || cur === 'qc') return 'production';
      return cur;
    }
    const tgt = (job.targetDepartment || '').toLowerCase().trim();
    if (tgt) {
      if (tgt === 'dispatch' || tgt === 'qc') return 'production';
      return tgt;
    }
    // Check departmentStatus if available
    const statusMap = job.departmentStatus || {};
    if (statusMap.production === 'in_progress') return 'production';
    if (statusMap.purchase === 'in_progress') return 'purchase';
    if (statusMap.mechanical === 'in_progress') return 'mechanical';
    if (statusMap.design === 'in_progress') return 'design';
    return 'marketing';
  };

  // Filtered jobs by search query
  const filteredJobs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return jobs;

    return jobs.filter(j => {
      const jNo = (j.jobNo || '').toLowerCase();
      const cleanJNo = cleanJobNo(j.jobNo).toLowerCase();
      const pName = (j.projectName || '').toLowerCase();
      const cName = (j.clientName || '').toLowerCase();
      const panName = (j.panelName || '').toLowerCase();
      const engName = (j.responsibleEnggName || '').toLowerCase();
      const poNo = (j.poNo || '').toLowerCase();

      return (
        jNo.includes(q) ||
        cleanJNo.includes(q) ||
        pName.includes(q) ||
        cName.includes(q) ||
        panName.includes(q) ||
        engName.includes(q) ||
        poNo.includes(q)
      );
    });
  }, [jobs, searchQuery]);

  // Group filtered jobs by department
  const jobsByDepartment = useMemo(() => {
    const map = {
      marketing: [],
      design: [],
      mechanical: [],
      purchase: [],
      production: []
    };

    filteredJobs.forEach(job => {
      const deptKey = getJobDepartmentKey(job);
      if (map[deptKey]) {
        map[deptKey].push(job);
      } else {
        map.marketing.push(job);
      }
    });

    return map;
  }, [filteredJobs]);

  const activeDeptMeta = DEPARTMENTS.find((d) => d.key === selectedDeptFilter);
  const visibleCount = selectedDeptFilter === 'all'
    ? filteredJobs.length
    : (jobsByDepartment[selectedDeptFilter] || []).length;

  return (
    <div className="space-y-5 pb-12">
      {/* Top Filter Bar with Department Jump Pills */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200/90 shadow-2xs space-y-3.5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              {activeDeptMeta ? `Search Jobs — ${activeDeptMeta.name}` : 'Search Jobs — All Departments'}
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/15">
              {visibleCount} Job{visibleCount !== 1 ? 's' : ''}
            </span>
            {activeDeptMeta && (
              <button
                type="button"
                onClick={() => handleDeptSelect('all')}
                className="text-xs font-semibold text-[#C8102E] hover:text-[#9E0B22] inline-flex items-center gap-1 cursor-pointer bg-[#F8FAFC] px-2.5 py-0.5 rounded-full border border-[#C8102E]/20"
              >
                <X size={12} /> Show All
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search job no, customer, panel..."
                value={searchQuery}
                onChange={(e) => handleSearchInput(e.target.value)}
                className="w-full h-8 pl-8 pr-7 bg-slate-50 border border-slate-200/90 rounded-full text-xs focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] transition-all font-medium text-slate-800 placeholder-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchInput('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  title="Clear search"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={fetchJobs}
              disabled={refreshing}
              className="h-8 px-3 flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-full text-xs font-semibold transition-all cursor-pointer shrink-0"
              title="Refresh Jobs"
            >
              <RefreshCw size={12} className={refreshing ? 'animate-spin text-[#C8102E]' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Department Jump Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2.5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleDeptSelect('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
              selectedDeptFilter === 'all'
                ? 'bg-[#C8102E] text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
            }`}
          >
            <span>All Departments</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${selectedDeptFilter === 'all' ? 'bg-white/20 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>
              {filteredJobs.length}
            </span>
          </button>

          {DEPARTMENTS.map(d => {
            const count = (jobsByDepartment[d.key] || []).length;
            const isSelected = selectedDeptFilter === d.key;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => handleDeptSelect(isSelected ? 'all' : d.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-[#C8102E] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                <span>{d.name}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-700 border border-slate-200'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* DEPARTMENT SECTIONS LIST */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-16 text-center text-slate-400 text-xs font-medium space-y-2">
          <RefreshCw size={26} className="animate-spin text-[#C8102E] mx-auto" />
          <p>Loading jobs across departments...</p>
        </div>
      ) : (
        <div className="space-y-5">
          {DEPARTMENTS.filter(d => selectedDeptFilter === 'all' || selectedDeptFilter === d.key).map(dept => {
            const rawDeptJobs = jobsByDepartment[dept.key] || [];
            // LIFO order (latest jobs first)
            const deptJobs = [...rawDeptJobs].sort((a, b) => {
              if (b.createdAt && a.createdAt) {
                return new Date(b.createdAt) - new Date(a.createdAt);
              }
              return (Number(b.id) || 0) - (Number(a.id) || 0);
            });
            const DeptIcon = dept.icon;
            const isIsolated = selectedDeptFilter !== 'all';

            return (
              <div
                key={dept.key}
                className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden"
              >
                {/* Department Section Header */}
                <div className="px-4 sm:px-5 py-3.5 bg-slate-50/70 border-b border-slate-200/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center font-bold shrink-0">
                      <DeptIcon size={16} />
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                      <span>{dept.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/15">
                        {deptJobs.length} Job{deptJobs.length !== 1 ? 's' : ''}
                      </span>
                      {!isIsolated && deptJobs.length > 6 && (
                        <span className="text-[11px] font-medium text-slate-400">
                          (Scroll for more)
                        </span>
                      )}
                    </h2>
                  </div>
                </div>

                {/* Section Content */}
                <div className="p-4 sm:p-5">
                  {deptJobs.length === 0 ? (
                    <div className="py-8 text-center text-slate-400 text-xs font-medium">
                      No jobs found in {dept.name}.
                    </div>
                  ) : (
                    <div className={isIsolated ? '' : 'max-h-[425px] overflow-y-auto pr-1'}>
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                        {deptJobs.map((job) => {
                          const cleanNo = cleanJobNo(job.jobNo);
                          const expDate = job.stageDueDate || job.plannedEndAt || job.deliveryDate || '—';

                          return (
                            <div
                              key={job.id}
                              onClick={() => navigate(`/jobs/${job.id}`)}
                              className="bg-white rounded-xl border border-slate-200 border-l-4 border-l-[#C8102E] p-4 hover:border-[#C8102E]/60 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between"
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="font-mono text-sm font-black text-[#C8102E]">
                                      {cleanNo}
                                    </span>
                                    {job.projectName && (
                                      <p className="text-xs font-bold text-slate-800 line-clamp-1 mt-0.5" title={job.projectName}>
                                        {job.projectName}
                                      </p>
                                    )}
                                  </div>
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
                                    {job.lifecycleStatus || 'Active'}
                                  </span>
                                </div>

                                <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                                  <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                    <Briefcase size={12} className="text-slate-400 shrink-0" />
                                    <span className="font-semibold text-slate-900 truncate">
                                      {job.clientName || 'General Customer'}
                                    </span>
                                  </div>

                                  {job.panelName && (
                                    <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                      <Layers size={12} className="text-slate-400 shrink-0" />
                                      <span className="truncate" title={job.panelName}>
                                        {job.panelName}
                                      </span>
                                    </div>
                                  )}

                                  {job.responsibleEnggName && (
                                    <div className="flex items-center gap-1.5 text-slate-600 truncate">
                                      <User size={12} className="text-[#C8102E] shrink-0" />
                                      <span className="truncate">
                                        {job.responsibleEnggName}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                                <div className="flex items-center gap-1 text-[11px] text-slate-400">
                                  <Calendar size={11} className="shrink-0" />
                                  <span>{expDate}</span>
                                </div>

                                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C8102E]">
                                  <span>View</span>
                                  <ArrowRight size={12} />
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
