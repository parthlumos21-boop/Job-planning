export default function StatsCard({
  title,
  value,
  icon,
  trend,
  trendPositive = true,
  subtitle
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200/90 px-2.5 py-1.5 shadow-2xs hover:border-[#C8102E]/30 transition-all flex flex-col justify-between h-full">
      {/* Top Header: Title & Stylized Icon Badge */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] font-bold text-slate-500 tracking-wider uppercase select-none truncate">
          {title}
        </span>
        {icon && (
          <div className="w-5 h-5 rounded-md bg-[#F8FAFC] border border-[#C8102E]/15 text-[#C8102E] flex items-center justify-center shrink-0">
            {icon}
          </div>
        )}
      </div>

      {/* Main KPI Value */}
      <div className="mt-0.5 text-sm sm:text-base font-extrabold tracking-tight text-slate-900 leading-none">
        {value !== undefined && value !== null ? value : 0}
      </div>

      {/* Secondary Supporting Information / Trend */}
      {(trend || subtitle) && (
        <div className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-slate-500 flex-wrap">
          {trend && (
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                trendPositive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                  : 'bg-rose-50 text-rose-700 border border-rose-200/60'
              }`}
            >
              {trend}
            </span>
          )}
          {subtitle && (
            <span className="text-slate-400 text-[10px] truncate">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
