import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import { PieChart as PieChartIcon, Table as TableIcon } from 'lucide-react';
import { buildJobDetailPath } from '../../config/workflowConfig';
import { useAuth } from '../../context/AuthContext';
import { isAdminUser } from '../../config/authUtils';

export function MiniDonut({ title, centerValue, centerSub, data, legend }) {
  const nonZero = data.filter((d) => d.value > 0);
  const chartData = nonZero.length > 0
    ? nonZero
    : [{ name: 'No Data', value: 1, color: '#E2E8F0', isEmpty: true }];

  return (
    <div className="flex flex-col items-center bg-slate-50/60 border border-slate-100 rounded-xl p-2.5 min-w-0">
      <h4 className="text-[11px] font-bold text-slate-700 text-center leading-tight mb-1 truncate w-full" title={title}>
        {title}
      </h4>

      <div className="relative w-full h-[112px] min-w-[96px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={32}
              outerRadius={46}
              paddingAngle={nonZero.length > 1 ? 2 : 0}
              strokeWidth={0}
              isAnimationActive={false}
            >
              {chartData.map((entry, idx) => (
                <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
              ))}
            </Pie>
            {nonZero.length > 0 && (
              <Tooltip
                formatter={(val, name) => [val, name]}
                contentStyle={{
                  fontSize: '11px',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                  padding: '6px 10px',
                }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-base font-bold text-slate-900 tabular-nums leading-none">
            {centerValue}
          </span>
          {centerSub && (
            <span className="text-[9.5px] font-semibold text-slate-400 mt-0.5 uppercase tracking-wide">
              {centerSub}
            </span>
          )}
        </div>
      </div>

      <div className="w-full mt-1.5 space-y-1">
        {legend.map((item) => (
          <div key={item.label} className="flex items-center justify-between gap-1 text-[10.5px] leading-tight">
            <span className="flex items-center gap-1.5 text-slate-600 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="truncate">{item.label}</span>
            </span>
            <span className="font-bold text-slate-800 tabular-nums shrink-0">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DeptStatusDonutRow({
  deptKey = '',
  deptName,
  total = 0,
  notStarted = 0,
  inProgress = 0,
  completed = 0,
  handedOver = 0,
  onTime = 0,
  delayed = 0,
  rows = [],
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const [viewMode, setViewMode] = useState('chart'); // 'chart' | 'table'

  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const handoverPending = Math.max(0, total - handedOver);
  const handoverPct = total > 0 ? Math.round((handedOver / total) * 100) : 0;
  const trackedScheduleTotal = onTime + delayed;
  const onTimePct = trackedScheduleTotal > 0 ? Math.round((onTime / trackedScheduleTotal) * 100) : 0;

  const donuts = useMemo(() => ([
    {
      key: 'dept-status',
      title: `${deptName} Status`,
      centerValue: total,
      centerSub: 'Total',
      data: [
        { name: 'In Progress', value: inProgress, color: '#3B82F6' },
        { name: 'Not Started', value: notStarted, color: '#94A3B8' },
        { name: 'Completed', value: completed, color: '#10B981' },
      ],
      legend: [
        { label: 'In Progress', value: inProgress, color: '#3B82F6' },
        { label: 'Not Started', value: notStarted, color: '#94A3B8' },
        { label: 'Completed', value: completed, color: '#10B981' },
      ],
      tableSummary: {
        primary: `In Progress: ${inProgress}`,
        secondary: `Not Started: ${notStarted} · Done: ${completed}`,
        metric: `${total} Total`,
      },
    },
    {
      key: 'completion',
      title: 'Completion Status',
      centerValue: `${completionPct}%`,
      centerSub: 'Done',
      data: [
        { name: 'Completed', value: completed, color: '#10B981' },
        { name: 'Pending', value: Math.max(0, total - completed), color: '#E2E8F0' },
      ],
      legend: [
        { label: 'Completed', value: completed, color: '#10B981' },
        { label: 'Pending', value: Math.max(0, total - completed), color: '#CBD5E1' },
      ],
      tableSummary: {
        primary: `Completed: ${completed}`,
        secondary: `Pending: ${Math.max(0, total - completed)}`,
        metric: `${completionPct}%`,
      },
    },
    {
      key: 'handover',
      title: 'Handover Status',
      centerValue: `${handoverPct}%`,
      centerSub: 'Handed Over',
      data: [
        { name: 'Handed Over', value: handedOver, color: '#10B981' },
        { name: 'Pending', value: handoverPending, color: '#F59E0B' },
      ],
      legend: [
        { label: 'Handed Over', value: handedOver, color: '#10B981' },
        { label: 'Pending', value: handoverPending, color: '#F59E0B' },
      ],
      tableSummary: {
        primary: `Handed Over: ${handedOver}`,
        secondary: `Pending: ${handoverPending}`,
        metric: `${handoverPct}%`,
      },
    },
    {
      key: 'ontime',
      title: 'On Time vs Delayed',
      centerValue: `${onTimePct}%`,
      centerSub: 'On Time',
      data: [
        { name: 'On Time', value: onTime, color: '#10B981' },
        { name: 'Delayed', value: delayed, color: '#C8102E' },
      ],
      legend: [
        { label: 'On Time', value: onTime, color: '#10B981' },
        { label: 'Delayed', value: delayed, color: '#C8102E' },
      ],
      tableSummary: {
        primary: `On Time: ${onTime}`,
        secondary: `Delayed: ${delayed}`,
        metric: `${onTimePct}%`,
      },
    },
  ]), [deptName, total, inProgress, notStarted, completed, completionPct, handedOver, handoverPending, handoverPct, onTime, delayed, onTimePct]);

  return (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full">
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white truncate">
          {deptName} Status Monitoring
        </h3>
        <div className="inline-flex items-center bg-white/15 rounded-lg p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('chart')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'chart'
                ? 'bg-white text-[#C8102E] shadow-2xs'
                : 'text-white/90 hover:text-white'
            }`}
          >
            <PieChartIcon size={12} />
            <span>Chart</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'table'
                ? 'bg-white text-[#C8102E] shadow-2xs'
                : 'text-white/90 hover:text-white'
            }`}
          >
            <TableIcon size={12} />
            <span>Table</span>
          </button>
        </div>
      </div>

      <div className="p-3.5 flex-1">
        {viewMode === 'chart' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {donuts.map((d) => (
              <MiniDonut
                key={d.key}
                title={d.title}
                centerValue={d.centerValue}
                centerSub={d.centerSub}
                data={d.data}
                legend={d.legend}
              />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No jobs found in {deptName}.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-[260px] overflow-y-auto">
            <table className="w-full min-w-[640px] text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_0_#e2e8f0]">
                <tr className="text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-2.5 whitespace-nowrap">Job Name</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Job No.</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Project</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Assigned To</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Planned Date</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Delay</th>
                  <th className="py-2 px-2.5 whitespace-nowrap">Status</th>
                  <th className="py-2 px-2.5 whitespace-nowrap text-right">Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, idx) => (
                  <tr
                    key={r.id || idx}
                    onClick={() => r.job && navigate(buildJobDetailPath(r.job, { isAdmin, preferredDept: deptKey }))}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-2 px-2.5 font-medium text-slate-800 max-w-[130px] truncate" title={r.jobName}>
                      {r.jobName}
                    </td>
                    <td className="py-2 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                      {r.jobNo}
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 max-w-[110px] truncate" title={r.project}>
                      {r.project}
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 max-w-[110px] truncate" title={r.assignedTo}>
                      {r.assignedTo}
                    </td>
                    <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap tabular-nums">
                      {r.plannedDate}
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap tabular-nums">
                      {r.delayDays > 0 ? (
                        <span className="font-bold text-[#C8102E]">{r.delayDays}d</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${r.statusBadge}`}>
                        {r.statusLabel}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        r.handedOver
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}>
                        {r.handedOver ? 'Handed Over' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
