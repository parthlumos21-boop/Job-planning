export default function StatsCard({
  title,
  value,
  icon,
  trend,
  trendPositive = true,
  subtitle
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/90 px-3 py-2 sm:px-3.5 sm:py-2.5 shadow-2xs hover:border-[#0000AA]/30 transition-all flex flex-col justify-between min-h-[68px]">
      {/* Top Header: Title & Stylized Icon Badge */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 tracking-wider uppercase select-none truncate">
          {title}
        </span>
        {icon && (
          <div className="w-7 h-7 rounded-lg bg-[#F0F0FF] border border-[#0000AA]/15 text-[#0000AA] flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
      </div>

      {/* Main KPI Value */}
      <div className="mt-1 text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 leading-none">
        {value !== undefined && value !== null ? value : 0}
      </div>

      {/* Secondary Supporting Information / Trend */}
      {(trend || subtitle) && (
        <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500 flex-wrap">
          {trend && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
                trendPositive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                  : 'bg-rose-50 text-rose-700 border border-rose-200/60'
              }`}
            >
              {trend}
            </span>
          )}
          {subtitle && (
            <span className="text-slate-400 text-[11px] truncate">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
