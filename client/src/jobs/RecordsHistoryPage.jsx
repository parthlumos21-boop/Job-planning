import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, History, Loader2, Search } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { cleanJobNo } from '../config/marketingFormConfig';
import { formatDateDMY } from '../utils/dateFormat';
import { buildJobDetailUrl } from '../utils/departmentRoutes';

const DEPT_TABS = [
  { key: 'all', label: 'All Departments' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'design', label: 'Electrical Design' },
  { key: 'mechanical', label: 'Mechanical' },
  { key: 'purchase', label: 'Purchase' },
  { key: 'production', label: 'Production' },
];

const DEPT_NEXT_MAP = {
  marketing: 'Electrical Design',
  design: 'Mechanical / Purchase',
  mechanical: 'Production',
  purchase: 'Production',
  production: 'Dispatch',
};

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return 'marketing';
  if (s.includes('market')) return 'marketing';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || s.includes('design')) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('prod') || s.includes('qc') || s.includes('disp')) return 'production';
  return s;
}

function getDeptLabel(key) {
  return DEPT_TABS.find((t) => t.key === key)?.label || key;
}

function isDeptHandedOver(job, deptKey) {
  if (!job) return false;
  const ds = job.departmentStatus || job.department_status || {};
  if (String(ds[deptKey] || '').toLowerCase() === 'completed') return true;

  if (deptKey === 'marketing') {
    if (job.handedOverToDesign || job.fields?.marketing?.handedOverAt) return true;
  }
  if (deptKey === 'design') {
    const delivs = job.fields?.design?.designDeliverableHandovers || job.allDepartmentsData?.design?.designDeliverableHandovers || {};
    if (Object.values(delivs).some((v) => v && v.handedOverAt)) return true;
  }
  return false;
}

function getHandoverDate(job, deptKey) {
  if (deptKey === 'design') {
    const delivs = job.fields?.design?.designDeliverableHandovers || job.allDepartmentsData?.design?.designDeliverableHandovers || {};
    const dates = Object.values(delivs).map((v) => v?.handedOverAt).filter(Boolean).sort();
    if (dates.length > 0) return formatDateDMY(dates[dates.length - 1]);
  }
  const ts = job.updatedAt || job.updated_at || job.createdAt || job.created_at;
  return ts ? formatDateDMY(ts) : '—';
}

function resolvePanelName(job, jobNo) {
  const directCandidates = [
    job?.panelName,
    job?.panel_name,
    job?.fields?.marketing?.['Name of Panel'],
    job?.fields?.marketing?.['Panel Name'],
    job?.allDepartmentsData?.marketing?.['Name of Panel'],
    job?.allDepartmentsData?.marketing?.['Panel Name'],
  ];
  for (const val of directCandidates) {
    const s = String(val || '').trim();
    if (s) return s;
  }

  const sched =
    job?.fields?.marketing?.excelPanelSchedule ||
    job?.allDepartmentsData?.marketing?.excelPanelSchedule ||
    job?.excelPanelSchedule ||
    job?.excelPanelRows ||
    job?.fields?.marketing?.excelPanelRows ||
    job?.allDepartmentsData?.marketing?.excelPanelRows ||
    [];

  if (Array.isArray(sched) && sched.length > 0) {
    const cleanNo = String(jobNo || '').trim().toLowerCase();
    const matched = cleanNo
      ? sched.find((r) => cleanJobNo(r?.jobNo || r?.job_no || '').toLowerCase() === cleanNo)
      : null;
    const row = matched || sched[0];
    const rowVal =
      row?.panelName ||
      row?.panel_name ||
      row?.['Name of Panel'] ||
      row?.['Panel Name'] ||
      '';
    if (String(rowVal).trim()) return String(rowVal).trim();
  }

  return '—';
}

export default function RecordsHistoryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const role = String(user?.role || '').toLowerCase();
  const isAdmin = role === 'admin' || role === 'superadmin' || role === 'executive';

  const userDeptKey = useMemo(() => {
    const list = Array.isArray(user?.departments) && user.departments.length > 0
      ? user.departments
      : [user?.department];
    return normalizeDeptKey(list[0]);
  }, [user]);

  const [activeDeptTab, setActiveDeptTab] = useState(isAdmin ? 'all' : userDeptKey);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewAll, setViewAll] = useState(false);
  const pageSize = 10;

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.get('/jobs')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : (res.data?.jobs || []);
        setJobs(list);
      })
      .catch(() => {
        if (active) setJobs([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const historyRows = useMemo(() => {
    const effectiveDept = isAdmin ? activeDeptTab : userDeptKey;
    const rows = [];

    jobs.forEach((job) => {
      const deptsToCheck = effectiveDept === 'all'
        ? ['marketing', 'design', 'mechanical', 'purchase', 'production']
        : [effectiveDept];

      deptsToCheck.forEach((dept) => {
        if (!isDeptHandedOver(job, dept)) return;
        const jobNo = cleanJobNo(job.jobNo || job.job_no || String(job.id));
        const panelName = resolvePanelName(job, jobNo);
        rows.push({
          rowKey: `${job.id}-${dept}`,
          id: job.id,
          dept,
          jobNo,
          panelName,
          handedTo: DEPT_NEXT_MAP[dept] || 'Next Dept',
          date: getHandoverDate(job, dept),
        });
      });
    });

    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      r.jobNo.toLowerCase().includes(q) ||
      r.panelName.toLowerCase().includes(q) ||
      r.handedTo.toLowerCase().includes(q)
    );
  }, [jobs, isAdmin, activeDeptTab, userDeptKey, search]);

  const totalPages = Math.max(1, Math.ceil(historyRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleRows = viewAll
    ? historyRows
    : historyRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={18} className="text-[#C8102E]" />
            <h1 className="text-sm font-bold text-slate-900">
              Records History — {isAdmin ? getDeptLabel(activeDeptTab) : getDeptLabel(userDeptKey)}
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-[#C8102E] border border-red-200">
              {historyRows.length} Records
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Job No. or Panel..."
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center gap-1.5 overflow-x-auto">
            {DEPT_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveDeptTab(tab.key);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                  activeDeptTab === tab.key
                    ? 'bg-[#C8102E] text-white border-[#C8102E]'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <th className="px-4 py-2.5 w-12">#</th>
                <th className="px-4 py-2.5">Job No.</th>
                <th className="px-4 py-2.5">Name of Panel</th>
                {isAdmin && activeDeptTab === 'all' && <th className="px-4 py-2.5">Department</th>}
                <th className="px-4 py-2.5">Handed To</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    <Loader2 size={18} className="animate-spin inline-block mr-2 text-[#C8102E]" />
                    Loading records history...
                  </td>
                </tr>
              ) : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No handed-over records found for this department yet.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, idx) => (
                  <tr key={row.rowKey} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-slate-500 font-medium">
                      {viewAll ? idx + 1 : (safePage - 1) * pageSize + idx + 1}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-[#C8102E] whitespace-nowrap">{row.jobNo}</td>
                    <td className="px-4 py-2.5 text-slate-800 font-medium">{row.panelName}</td>
                    {isAdmin && activeDeptTab === 'all' && (
                      <td className="px-4 py-2.5 text-slate-600">{getDeptLabel(row.dept)}</td>
                    )}
                    <td className="px-4 py-2.5 text-slate-700 font-medium">{row.handedTo}</td>
                    <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{row.date}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Handed Over
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(buildJobDetailUrl(row.id, user, row.dept))}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:border-[#C8102E] hover:text-[#C8102E] text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {historyRows.length > pageSize && (
          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={viewAll || safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="text-slate-600">
                {viewAll ? `Showing all ${historyRows.length} records` : `Page ${safePage} of ${totalPages}`}
              </span>
              <button
                type="button"
                disabled={viewAll || safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2.5 rounded border border-slate-300 bg-white text-slate-700 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
            <button
              type="button"
              onClick={() => setViewAll((v) => !v)}
              className="h-7 px-3 rounded border border-[#C8102E]/30 bg-red-50 text-[#C8102E] font-bold cursor-pointer"
            >
              {viewAll ? 'Paginate (10/page)' : `View All (${historyRows.length})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
