import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

const PERIODS = [
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: '3m', label: '3 Months' },
  { key: '6m', label: '6 Months' },
  { key: '1y', label: '1 Year' },
];

export default function StockTrendChart({ series = [], period, onPeriodChange, loading }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Stock Trend &amp; Location Movement</h2>
          <p className="text-[11px] text-slate-500">Total Stock, Material Issued &amp; Inward movement</p>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onPeriodChange(p.key)}
              className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                period === p.key
                  ? 'bg-[#C8102E] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full h-[270px] pt-3">
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-400">
            Loading stock trend...
          </div>
        ) : series.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-400">
            No movement data for selected period.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={series} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                minTickGap={24}
                interval="preserveStartEnd"
              />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
              <Bar dataKey="inward" name="Material Inward" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={18} />
              <Bar dataKey="issued" name="Material Issued" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={18} />
              <Line
                type="monotone"
                dataKey="totalStock"
                name="Total Stock"
                stroke="#C8102E"
                strokeWidth={2.2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
