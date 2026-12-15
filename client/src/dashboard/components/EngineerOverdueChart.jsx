import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import api from '../../services/api';

const CATEGORIES = [
  { key: 'open', label: 'Open', color: '#999999' },
  { key: 'in_progress', label: 'In progress', color: '#FF9800' },
  { key: 'done', label: 'Done', color: '#3B82C4' },
  { key: 'closed', label: 'Closed', color: '#7CB342' },
];

const RADIAN = Math.PI / 180;

function renderInnerLabel({ cx, cy, midAngle, innerRadius, outerRadius, percent }) {
  if (!percent || percent < 0.05) return null;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text
      x={x}
      y={y}
      fill="#FFFFFF"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={16}
      fontWeight={600}
    >
      {`${Math.round(percent * 100)}%`}
    </text>
  );
}

export default function EngineerOverdueChart({ deptKey = '', deptName = 'Department' }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const params = deptKey ? { department: deptKey } : {};
      const res = await api.get('/analytics/overdue-summary', { params });
      setItems(Array.isArray(res.data?.items) ? res.data.items : []);
    } catch (err) {
      console.error('Failed to load tasks donut chart:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [deptKey]);

  useEffect(() => {
    loadData();
    const id = setInterval(() => loadData({ silent: true }), 30000);
    return () => clearInterval(id);
  }, [loadData]);

  const { chartData, totalTasks, unassignedTasks, overdueTasks, overdueEngineers } = useMemo(() => {
    const counts = { open: 0, in_progress: 0, done: 0, closed: 0 };
    let unassigned = 0;
    let overdue = 0;
    const overdueByEng = new Map();

    items.forEach((item) => {
      const status = item.overdueStatus || '';
      if (status === 'Pending Deadline') {
        counts.open += 1;
      } else if (status === 'Completed') {
        counts.closed += 1;
      } else if (status === 'Completed Late') {
        counts.done += 1;
      } else {
        counts.in_progress += 1;
      }

      const rawEng = String(item.responsibleEngineer || '').trim();
      if (!rawEng || rawEng.toLowerCase() === 'unassigned') {
        unassigned += 1;
      }

      if (status === 'Overdue') {
        overdue += 1;
        const names = (rawEng || 'Unassigned')
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);
        (names.length ? names : ['Unassigned']).forEach((name) => {
          overdueByEng.set(name, (overdueByEng.get(name) || 0) + 1);
        });
      }
    });

    const total = items.length;
    const data = CATEGORIES.map((cat) => ({
      ...cat,
      value: counts[cat.key],
      pct: total > 0 ? Math.round((counts[cat.key] / total) * 100) : 0,
    }));

    const engList = Array.from(overdueByEng.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return {
      chartData: data,
      totalTasks: total,
      unassignedTasks: unassigned,
      overdueTasks: overdue,
      overdueEngineers: engList,
    };
  }, [items]);

  const nonZeroData = chartData.filter((d) => d.value > 0);
  const displayData = nonZeroData.length > 0 ? nonZeroData : [{ key: 'empty', label: 'No Tasks', value: 1, color: '#E2E8F0', pct: 0 }];

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-slate-900 leading-tight">Tasks</h3>
          <p className="text-xs text-slate-500 mt-0.5">{deptName} · Live status overview</p>
        </div>
        <button
          type="button"
          onClick={() => loadData()}
          className="h-[30px] px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin text-[#C8102E]' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Donut Chart + Right-Side Legend */}
      {loading ? (
        <div className="py-16 text-center text-xs text-slate-400">Loading tasks overview...</div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-10 py-1">
          <div className="w-[260px] h-[260px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={displayData}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  startAngle={90}
                  endAngle={-270}
                  innerRadius={70}
                  outerRadius={120}
                  stroke="#FFFFFF"
                  strokeWidth={2.5}
                  labelLine={false}
                  label={nonZeroData.length > 0 ? renderInnerLabel : false}
                  isAnimationActive={false}
                >
                  {displayData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                {nonZeroData.length > 0 && (
                  <Tooltip
                    formatter={(value, name) => {
                      const pct = totalTasks > 0 ? Math.round((value / totalTasks) * 100) : 0;
                      return [`${value} (${pct}%)`, name];
                    }}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                    }}
                  />
                )}
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-row sm:flex-col flex-wrap justify-center gap-3.5 sm:gap-4">
            {CATEGORIES.map((cat) => {
              const stat = chartData.find((d) => d.key === cat.key);
              return (
                <div key={cat.key} className="flex items-center gap-3 min-w-[140px]">
                  <span
                    className="w-10 h-6 rounded-[5px] shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="text-sm font-medium text-slate-800">{cat.label}</span>
                  <span className="text-xs font-semibold text-slate-400 ml-auto">
                    {stat?.value ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom 3-Column Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between sm:justify-center gap-6 py-2 sm:py-1 sm:px-4">
          <span className="text-sm text-slate-700 leading-tight">
            Total<br className="hidden sm:inline" /> tasks
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{totalTasks}</span>
        </div>
        <div className="flex items-center justify-between sm:justify-center gap-6 py-2 sm:py-1 sm:px-4">
          <span className="text-sm text-slate-700 leading-tight">
            Unassigned<br className="hidden sm:inline" /> tasks
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{unassignedTasks}</span>
        </div>
        <div className="flex items-center justify-between sm:justify-center gap-6 py-2 sm:py-1 sm:px-4">
          <span className="text-sm text-slate-700 leading-tight">
            Overdue<br className="hidden sm:inline" /> tasks
          </span>
          <span className="text-2xl font-bold text-slate-900 tabular-nums">{overdueTasks}</span>
        </div>
      </div>

      {/* Overdue by Engineer Name Strip */}
      {!loading && overdueEngineers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 bg-red-50/70 border border-red-100 rounded-lg px-3 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C8102E] mr-1">
            <AlertTriangle size={12} />
            Overdue by Engineer:
          </span>
          {overdueEngineers.map((eng) => (
            <span
              key={eng.name}
              className="px-2 py-0.5 rounded-full bg-white border border-red-200 text-[11px] font-semibold text-slate-800"
            >
              {eng.name}: <strong className="text-[#C8102E]">{eng.count}</strong>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
