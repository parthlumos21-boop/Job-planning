import { useMemo } from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { Building2, ArrowRight } from 'lucide-react';

const DEPT_COLORS = [
  { key: 'marketing', label: 'Marketing', color: '#2B7CD3' },
  { key: 'planning', label: 'Planning', color: '#F59E0B' },
  { key: 'design', label: 'Design', color: '#C8102E' },
  { key: 'production', label: 'Production', color: '#10B981' },
  { key: 'testing', label: 'Testing', color: '#7C3AED' },
  { key: 'dispatch', label: 'Dispatch', color: '#0EA5E9' },
];

export default function DepartmentOverviewDonut({ jobs = [], onViewAll }) {
  const { totalUnique, legend, chartData } = useMemo(() => {
    const seen = new Set();
    const unique = jobs.filter((j) => {
      const id = j?.id ?? j?._id;
      if (id === undefined || seen.has(id)) return false;
      seen.add(id);
      return true;
    });

    const counts = {
      marketing: 0,
      planning: 0,
      design: 0,
      production: 0,
      testing: 0,
      dispatch: 0,
    };

    unique.forEach((j) => {
      const ds = j?.departmentStatus || {};
      const stage = String(j?.currentStage || '').toUpperCase();
      const curDept = String(j?.currentDepartment || '').toLowerCase();
      const targetDept = String(j?.targetDepartment || '').toLowerCase();
      const hStatus = String(j?.handoverStatus || '').toLowerCase();
      const lifecycle = String(j?.lifecycleStatus || '').toLowerCase();

      if (
        lifecycle === 'completed' ||
        ds.dispatch === 'in_progress' ||
        ds.dispatch === 'completed' ||
        curDept === 'dispatch' ||
        stage.includes('DISPATCH')
      ) {
        counts.dispatch += 1;
      } else if (
        ds.qc === 'in_progress' ||
        ds.qc === 'completed' ||
        curDept === 'qc' ||
        curDept === 'testing' ||
        stage.includes('QC') ||
        stage.includes('TEST')
      ) {
        counts.testing += 1;
      } else if (
        ds.production === 'in_progress' ||
        ds.production === 'completed' ||
        curDept === 'production' ||
        stage.includes('PROD')
      ) {
        counts.production += 1;
      } else if (
        ds.design === 'in_progress' ||
        ds.mechanical === 'in_progress' ||
        ds.design === 'completed' ||
        ds.mechanical === 'completed' ||
        curDept === 'design' ||
        curDept === 'mechanical' ||
        curDept === 'purchase' ||
        stage.includes('DESIGN') ||
        stage.includes('MECH')
      ) {
        counts.design += 1;
      } else if (
        curDept === 'planning' ||
        stage.includes('PLANNING') ||
        (ds.marketing === 'completed' && !j?.responsibleEnggName)
      ) {
        counts.planning += 1;
      } else {
        counts.marketing += 1;
      }
    });

    const rows = DEPT_COLORS.map((d) => ({
      ...d,
      value: counts[d.key],
    }));

    const nonZero = rows.filter((r) => r.value > 0);
    return {
      totalUnique: unique.length,
      legend: rows,
      chartData: nonZero.length > 0 ? nonZero : [{ key: 'empty', label: 'No Active Data', value: 1, color: '#E2E8F0' }],
    };
  }, [jobs]);

  return (
    <section className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col min-w-0 h-full">
      {/* Solid #C8102E Header Bar */}
      <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">Department Overview</h3>
        </div>
        {onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white/95 hover:text-white hover:underline shrink-0 cursor-pointer"
          >
            <span>View All</span>
            <ArrowRight size={13} />
          </button>
        )}
      </div>

      {/* Donut + Legend Side-by-Side */}
      <div className="p-4 flex-1 flex flex-col sm:flex-row items-center justify-center gap-4 min-w-0">
        <div className="relative w-[156px] h-[156px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={70}
                paddingAngle={chartData.length > 1 ? 2 : 0}
                strokeWidth={0}
                isAnimationActive={false}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.key} fill={entry.color} />
                ))}
              </Pie>
              {totalUnique > 0 && (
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
            <span className="text-2xl font-bold text-slate-900 tabular-nums leading-none">
              {totalUnique}
            </span>
            <span className="text-[11px] font-medium text-slate-500 mt-1">
              Total
            </span>
          </div>
        </div>

        <div className="w-full sm:w-auto flex-1 min-w-[120px] space-y-2">
          {legend.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-3 text-xs">
              <span className="flex items-center gap-2 text-slate-600 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate font-medium">{item.label}</span>
              </span>
              <span className="font-bold text-slate-800 tabular-nums shrink-0">
                {item.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
