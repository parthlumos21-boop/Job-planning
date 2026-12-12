import React, { useState, useEffect, useCallback } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import api from '../services/api';
import JobGanttTimeline from '../components/timeline/JobGanttTimeline';
import ActiveJobTimelineDrawer from '../components/timeline/ActiveJobTimelineDrawer';

const PIE_COLORS = ['#C8102E', '#2B4FA8', '#18A058', '#D97706', '#64748B', '#9E0B22'];

export default function OverdueAnalyticsCharts({ isAdmin = true }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [drawerJobId, setDrawerJobId] = useState(null);
  const [filters, setFilters] = useState({
    project: '',
    department: '',
    engineer: '',
    startDate: '',
    endDate: '',
  });

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v && String(v).trim()) params[k] = String(v).trim();
      });
      const res = await api.get('/analytics/overdue-summary', { params });
      setSummary(res.data || null);
    } catch (err) {
      console.error('Failed to load overdue analytics:', err);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const charts = summary?.charts || {};
  const ganttJobs = summary?.ganttJobs || [];
  const overdueByDept = charts.overdueByDepartment || [];
  const delayReasons = charts.delayReasonDistribution || [];
  const monthlyTrend = charts.monthlyOverdueTrend || [];
  const onTimeVsLate = (charts.onTimeVsLate || []).filter((d) => d.value > 0);
  const plannedVsActual = charts.plannedVsActual || [];

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center">
        <input
          type="text"
          value={filters.project}
          onChange={(e) => setFilters((f) => ({ ...f, project: e.target.value }))}
          placeholder="Filter Project..."
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
        />
        <select
          value={filters.department}
          onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#C8102E]"
        >
          <option value="">All Departments</option>
          <option value="marketing">Marketing</option>
          <option value="design">Electrical Design</option>
          <option value="mechanical">Mechanical Design</option>
          <option value="purchase">Procurement</option>
          <option value="production">Production</option>
          <option value="qc">QC</option>
          <option value="dispatch">Dispatch</option>
        </select>
        <input
          type="text"
          value={filters.engineer}
          onChange={(e) => setFilters((f) => ({ ...f, engineer: e.target.value }))}
          placeholder="Filter Engineer..."
          className="h-[32px] px-2.5 rounded-[5px] border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#C8102E]"
        />
        <input
          type="date"
          value={filters.startDate}
          onChange={(e) => setFilters((f) => ({ ...f, startDate: e.target.value }))}
          className="h-[32px] px-2 rounded-[5px] border border-slate-300 text-xs text-slate-700"
        />
        <input
          type="date"
          value={filters.endDate}
          onChange={(e) => setFilters((f) => ({ ...f, endDate: e.target.value }))}
          className="h-[32px] px-2 rounded-[5px] border border-slate-300 text-xs text-slate-700"
        />
        <button
          type="button"
          onClick={() => setFilters({ project: '', department: '', engineer: '', startDate: '', endDate: '' })}
          className="h-[32px] px-3 rounded-[5px] bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-semibold cursor-pointer"
        >
          Reset Filters
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-400">
          Loading live overdue analytics...
        </div>
      ) : (
        <>
          {/* Charts Grid (Charts 2 - 6) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 2. Job-wise Planned vs Actual Timeline */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Job-wise Planned vs Actual Duration (Days)
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={plannedVsActual}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="jobNo" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="plannedDays" name="Planned Days" fill="#2B4FA8" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="actualDays" name="Actual Days" fill="#18A058" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="overdueDays" name="Overdue Days" fill="#C8102E" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 3. Overdue Days by Department */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Overdue Days by Department
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overdueByDept}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="overdueDays" name="Overdue Days" fill="#C8102E" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="overdueCount" name="Delayed Stages" fill="#D97706" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 4. Delay Reasons Distribution */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Delay Reasons Distribution
              </h3>
              <div className="h-[240px]">
                {delayReasons.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No delay reasons submitted for the selected filters.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={delayReasons} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="reason" type="category" width={140} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Occurrences" fill="#C8102E" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* 5. Monthly Overdue Trend */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Monthly Overdue Trend
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="overdueCount" name="Overdue" stroke="#C8102E" strokeWidth={2} />
                    <Line type="monotone" dataKey="completedOnTime" name="Completed On Time" stroke="#18A058" strokeWidth={2} />
                    <Line type="monotone" dataKey="completedLate" name="Completed Late" stroke="#D97706" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 6. Completed On Time vs Completed Late */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 lg:col-span-2">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                Completed On Time vs Completed Late &amp; Active Status
              </h3>
              <div className="h-[240px]">
                {onTimeVsLate.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No schedule status data available yet.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={onTimeVsLate}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        paddingAngle={2}
                        label
                      >
                        {onTimeVsLate.map((entry, idx) => (
                          <Cell key={entry.name} fill={entry.color || PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* 1. Department-wise Gantt Timeline */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider px-1">
              Department-wise Gantt Timeline (Click any row to drill down)
            </h3>
            {ganttJobs.slice(0, 6).map((gj) => (
              <JobGanttTimeline
                key={gj.jobId}
                schedules={gj.schedules}
                jobTitle={`#${gj.jobNo} · ${gj.panelName}`}
                onSelectSchedule={() => setDrawerJobId(gj.jobId)}
              />
            ))}
          </div>
        </>
      )}

      <ActiveJobTimelineDrawer
        jobId={drawerJobId}
        isOpen={Boolean(drawerJobId)}
        onClose={() => setDrawerJobId(null)}
        isAdmin={isAdmin}
        onTimelineUpdated={loadAnalytics}
      />
    </div>
  );
}
