import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';

const COLORS = {
  Electrical: '#C8102E',
  Mechanical: '#2563EB',
  'Control Panel': '#059669',
  Others: '#D97706',
};

export default function StockByCategoryDonut({ data }) {
  const categories = data?.categories || [];
  const totalStock = Number(data?.totalStock || 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="pb-3 border-b border-slate-100">
        <h2 className="text-sm font-bold text-slate-900">Stock by Category</h2>
        <p className="text-[11px] text-slate-500">Inventory distribution across categories</p>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 pt-3 flex-1">
        <div className="relative w-[170px] h-[170px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={categories}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={50}
                outerRadius={74}
                paddingAngle={2}
              >
                {categories.map((entry) => (
                  <Cell key={entry.name} fill={COLORS[entry.name] || '#64748B'} />
                ))}
              </Pie>
              <Tooltip formatter={(v) => Number(v).toLocaleString()} />
            </PieChart>
          </ResponsiveContainer>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-[10px] font-semibold uppercase text-slate-400">Total</span>
            <span className="text-base font-bold text-slate-900 tabular-nums">
              {totalStock.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-2">
          {categories.map((cat) => (
            <div key={cat.name} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: COLORS[cat.name] || '#64748B' }}
                />
                <span className="text-slate-700 font-medium truncate">{cat.name}</span>
              </div>
              <div className="flex items-center gap-2 tabular-nums">
                <span className="font-bold text-slate-900">{Number(cat.value).toLocaleString()}</span>
                <span className="text-[11px] text-slate-400 w-10 text-right">{cat.percentage}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
