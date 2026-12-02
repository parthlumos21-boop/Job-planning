import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Reusable Horizontally Scrollable Table Tabs Strip
 * Matches the reference image layout with left and right navigation chevron buttons,
 * smooth track scrolling, active tab highlighting, and count badges without hardcoding.
 */
export default function ScrollableTableTabs({
  tabs = [],
  activeTab,
  onTabChange,
  className = '',
  arrowVariant = 'brand'
}) {
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el) return;

    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, tabs]);

  const handleScroll = (direction) => {
    const el = scrollRef.current;
    if (!el) return;
    const scrollAmount = Math.max(220, Math.floor(el.clientWidth * 0.6));
    el.scrollBy({
      left: direction === 'left' ? -scrollAmount : scrollAmount,
      behavior: 'smooth'
    });
  };

  const arrowColorClasses = arrowVariant === 'amber'
    ? 'bg-[#F59E0B] hover:bg-[#D97706] text-white disabled:opacity-25 disabled:hover:bg-[#F59E0B]'
    : 'bg-brand-primary hover:bg-brand-primary-hover active:scale-95 text-white disabled:opacity-25 disabled:hover:bg-brand-primary';

  return (
    <div className={`relative flex items-stretch border border-slate-200 rounded-lg bg-slate-50/80 shadow-2xs overflow-hidden ${className}`}>
      {/* Left Navigation Chevron Button (Matching Reference Image) */}
      <button
        type="button"
        onClick={() => handleScroll('left')}
        disabled={!canScrollLeft}
        className={`w-9 shrink-0 flex items-center justify-center transition-all cursor-pointer z-10 select-none ${arrowColorClasses} ${
          !canScrollLeft ? 'cursor-not-allowed opacity-40' : 'cursor-pointer active:scale-95'
        }`}
        title="Scroll tabs left"
        aria-label="Scroll tabs left"
      >
        <ChevronLeft size={16} strokeWidth={2.6} />
      </button>

      {/* Horizontally Scrollable Tabs Track */}
      <div
        ref={scrollRef}
        className="flex-1 flex items-stretch overflow-x-auto scrollbar-none divide-x divide-slate-200 select-none"
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTabChange && onTabChange(tab.key)}
              className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer relative shrink-0 ${
                isActive
                  ? 'bg-white text-brand-primary font-bold border-t-2 border-t-brand-primary shadow-2xs'
                  : 'bg-slate-50/60 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-t-2 border-t-transparent'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold transition-colors ${
                    isActive
                      ? 'bg-brand-primary-soft text-brand-primary border border-brand-primary/20'
                      : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Right Navigation Chevron Button (Matching Reference Image) */}
      <button
        type="button"
        onClick={() => handleScroll('right')}
        disabled={!canScrollRight}
        className={`w-9 shrink-0 flex items-center justify-center transition-all cursor-pointer z-10 select-none ${arrowColorClasses} ${
          !canScrollRight ? 'cursor-not-allowed opacity-40' : 'cursor-pointer active:scale-95'
        }`}
        title="Scroll tabs right"
        aria-label="Scroll tabs right"
      >
        <ChevronRight size={16} strokeWidth={2.6} />
      </button>
    </div>
  );
}

