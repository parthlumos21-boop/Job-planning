import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export default function JobCollapsibleSection({
  title,
  subtitle,
  icon: Icon,
  badge,
  isOpen,
  onToggle,
  children
}) {
  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3 sm:px-5 bg-slate-50/70 hover:bg-slate-100/70 border-b border-slate-200/80 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <span className="p-1.5 rounded-lg bg-[#F8FAFC] text-[#C8102E] shrink-0">
              <Icon size={15} />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                {title}
              </h2>
              {badge !== undefined && badge !== null && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 text-slate-700">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <span className="text-slate-400 shrink-0">
          {isOpen ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
        </span>
      </button>

      {isOpen && <div className="p-4 sm:p-5">{children}</div>}
    </section>
  );
}
