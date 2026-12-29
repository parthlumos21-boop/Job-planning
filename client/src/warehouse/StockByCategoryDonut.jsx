import { Boxes, Cpu, Layers, Wrench, Zap } from 'lucide-react';

const CATEGORY_META = {
  Electrical: {
    color: '#C8102E',
    badgeBg: 'bg-rose-50 text-[#C8102E] border-rose-200',
    iconBg: 'bg-[#C8102E]/10 text-[#C8102E]',
    barBg: 'bg-[#C8102E]',
    Icon: Zap,
  },
  Mechanical: {
    color: '#2563EB',
    badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
    iconBg: 'bg-blue-50 text-blue-700',
    barBg: 'bg-blue-600',
    Icon: Wrench,
  },
  'Control Panel': {
    color: '#059669',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    iconBg: 'bg-emerald-50 text-emerald-700',
    barBg: 'bg-emerald-600',
    Icon: Cpu,
  },
  Others: {
    color: '#D97706',
    badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
    iconBg: 'bg-amber-50 text-amber-700',
    barBg: 'bg-amber-500',
    Icon: Layers,
  },
};

const DEFAULT_META = {
  color: '#64748B',
  badgeBg: 'bg-slate-100 text-slate-700 border-slate-200',
  iconBg: 'bg-slate-100 text-slate-600',
  barBg: 'bg-slate-500',
  Icon: Boxes,
};

export default function StockByCategoryDonut({ data }) {
  const categories = data?.categories || [];
  const totalStock = Number(data?.totalStock || 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col h-full">
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Stock by Category</h2>
          <p className="text-[11px] text-slate-500">Inventory distribution across categories</p>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
          Total: <strong className="text-slate-900">{totalStock.toLocaleString()}</strong>
        </span>
      </div>

      {categories.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
          No category stock data available.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 flex-1">
          {categories.map((cat) => {
            const meta = CATEGORY_META[cat.name] || DEFAULT_META;
            const { Icon } = meta;
            const pct = Math.max(0, Math.min(100, Number(cat.percentage || 0)));
            const val = Number(cat.value || 0);

            return (
              <div
                key={cat.name}
                className="rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300 transition-colors p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBg}`}
                    >
                      <Icon size={15} strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">{cat.name}</p>
                      <p className="text-[10px] text-slate-500">Category stock</p>
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border tabular-nums shrink-0 ${meta.badgeBg}`}
                  >
                    {pct}%
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="text-lg font-bold text-slate-900 tabular-nums leading-none">
                    {val.toLocaleString()}
                  </div>
                  <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.barBg}`}
                      style={{ width: `${val > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
