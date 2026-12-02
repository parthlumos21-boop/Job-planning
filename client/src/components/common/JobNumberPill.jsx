import React from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Reusable Uniform Job Number Action Pill
 * Adheres to theme primary #0000AA without hardcoded hex colors.
 * Features a fixed-width button layout with right-aligned dropdown indicator,
 * matching the reference account/job pill styling.
 */
export default function JobNumberPill({
  jobNo,
  onClick,
  showDropdown = false,
  width = 'w-[105px]',
  className = '',
  title
}) {
  const cleanJobNo = String(jobNo || '').replace(/^#/, '').replace(/[\[\]]/g, '').trim();

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center ${showDropdown ? 'justify-between' : 'justify-center'} px-2.5 py-1 rounded-[5px] bg-brand-primary hover:bg-brand-primary-hover active:scale-95 text-white text-[11px] font-bold tracking-wide shadow-2xs transition-all cursor-pointer whitespace-nowrap select-none ${width} ${className}`}
      title={title || `View details for Job ${cleanJobNo}`}
    >
      <span className="truncate">{cleanJobNo || '—'}</span>
      {showDropdown && (
        <ChevronDown size={12} className="text-white/85 shrink-0 ml-1" />
      )}
    </button>
  );
}

