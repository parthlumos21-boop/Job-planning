import { useState, useRef, useEffect } from 'react';
import { Search, ChevronDown, Check, X, PlusCircle } from 'lucide-react';

export default function SearchableJobSelect({
  jobs = [],
  selectedJobId = '',
  onSelectJob,
  onClear,
  loading = false,
  className = ''
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when opening
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const selectedJob = jobs.find(j => String(j.id) === String(selectedJobId));

  const filteredJobs = jobs
    .filter(j => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().replace(/#/g, '').trim();
      const jNo = (j.jobNo || '').toLowerCase().replace(/#/g, '');
      const panel = (j.panelName || '').toLowerCase();
      const client = (j.clientName || '').toLowerCase();
      const proj = (j.projectName || '').toLowerCase();
      const engg = (j.responsibleEnggName || '').toLowerCase();
      const sender = (j.handedOverBy || j.senderName || '').toLowerCase();
      const dept = (j.department || '').toLowerCase();

      return (
        jNo.includes(q) ||
        panel.includes(q) ||
        client.includes(q) ||
        proj.includes(q) ||
        engg.includes(q) ||
        sender.includes(q) ||
        dept.includes(q)
      );
    })
    .sort((a, b) =>
      String(a.jobNo || '').localeCompare(String(b.jobNo || ''), undefined, { numeric: true, sensitivity: 'base' })
    );

  const handleSelect = (job) => {
    onSelectJob(job);
    setIsOpen(false);
    setSearchQuery('');
  };

  const handleResetToNew = () => {
    if (onClear) onClear();
    setIsOpen(false);
    setSearchQuery('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Trigger Button */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="w-full h-[30px] bg-white border border-slate-300 hover:border-[#C8102E] rounded-md px-2 text-[11.5px] cursor-pointer shadow-2xs flex items-center justify-between transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-1.5 h-1.5 rounded-full bg-[#C8102E] shrink-0"></div>
          {selectedJob ? (
            <div className="truncate text-xs">
              <span className="font-bold text-slate-900">Job {selectedJob.jobNo}</span>
              <span className="text-slate-400 mx-1">•</span>
              <span className="font-medium text-slate-700">{selectedJob.panelName || 'Panel'}</span>
              {selectedJob.clientName && (
                <>
                  <span className="text-slate-400 mx-1">•</span>
                  <span className="text-slate-500 text-[11px]">{selectedJob.clientName}</span>
                </>
              )}
            </div>
          ) : (
            <span className="text-slate-500 font-medium truncate text-xs">
              [Create New Job] or Search existing job to pre-fill...
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1.5">
          {selectedJob && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleResetToNew();
              }}
              title="Clear selection and create new blank job"
              className="p-0.5 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={13} />
            </button>
          )}
          <ChevronDown
            size={13}
            className={`text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </div>

      {/* Dropdown Menu with Internal Search Bar */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-50 overflow-hidden animate-in fade-in duration-150">
          {/* Internal Search Bar */}
          <div className="p-1.5 bg-slate-50 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by Job No., Panel Name, Project Name, or Sender..."
                  className="w-full h-[26px] pl-7 pr-6 text-[11.5px] bg-white border border-slate-300 rounded-[5px] focus:outline-none focus:ring-1 focus:ring-[#C8102E] focus:border-[#C8102E] font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-bold shrink-0">
                {filteredJobs.length} {filteredJobs.length === 1 ? 'job' : 'jobs'}
              </span>
            </div>
          </div>

          {/* Quick Option: Blank Job */}
          <div className="p-1 border-b border-slate-100 bg-red-50/30">
            <button
              type="button"
              onClick={handleResetToNew}
              className={`w-full text-left px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center justify-between transition-colors ${
                !selectedJobId ? 'bg-red-100/70 text-[#C8102E]' : 'text-[#9E0B22] hover:bg-red-100/50'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <PlusCircle size={12} />
                <span>+ Create New Job (Blank Form)</span>
              </div>
              {!selectedJobId && <Check size={12} className="text-[#C8102E]" />}
            </button>
          </div>

          {/* Jobs List */}
          <div className="max-h-72 overflow-y-auto p-1 divide-y divide-slate-100">
            {loading ? (
              <div className="py-4 text-center text-xs text-slate-400 font-medium flex items-center justify-center gap-2">
                <span className="w-3.5 h-3.5 border-2 border-[#C8102E] border-t-transparent rounded-full animate-spin"></span>
                Loading jobs from database...
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400 font-medium">
                No matching jobs found in database.
              </div>
            ) : (
              filteredJobs.map(j => {
                const isSelected = String(j.id) === String(selectedJobId);
                const senderName = String(j.handedOverBy || j.senderName || '').trim();
                return (
                  <div
                    key={j.id}
                    onClick={() => handleSelect(j)}
                    className={`px-2 py-1.5 rounded-md cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-red-50/90 border border-red-200'
                        : 'hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-[11px] text-[#C8102E] shrink-0">
                            {j.jobNo || '—'}
                          </span>
                          <span className="text-slate-300 shrink-0">·</span>
                          <span className="font-semibold text-[11.5px] text-slate-900 truncate">
                            {j.panelName || 'Unnamed Panel'}
                          </span>
                        </div>
                        {(j.projectName || j.clientName) && (
                          <div className="text-[10.5px] text-slate-500 truncate pl-0.5">
                            Project: {j.projectName || j.clientName}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {senderName && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9.5px] font-bold whitespace-nowrap">
                            From: {senderName}
                          </span>
                        )}
                        {(() => {
                          const dsDesign = String(j.departmentStatus?.design || '').toLowerCase();
                          const hStat = String(j.handoverStatus || '').toLowerCase();
                          let badgeText = '';
                          let badgeCls = '';
                          if (dsDesign === 'completed' || hStat.includes('completed')) {
                            badgeText = 'Completed';
                            badgeCls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          } else if (dsDesign === 'in_progress') {
                            badgeText = 'In Progress';
                            badgeCls = 'bg-amber-50 text-amber-700 border-amber-200';
                          } else if (hStat.includes('accepted')) {
                            badgeText = 'Accepted';
                            badgeCls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          } else if (hStat.includes('submitted') || hStat.includes('handed') || senderName) {
                            badgeText = 'Handed Over';
                            badgeCls = 'bg-slate-100 text-slate-600 border-slate-200';
                          }
                          return badgeText ? (
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold whitespace-nowrap ${badgeCls}`}>
                              {badgeText}
                            </span>
                          ) : null;
                        })()}
                        {isSelected && (
                          <div className="w-3.5 h-3.5 rounded-full bg-[#C8102E] text-white flex items-center justify-center shrink-0">
                            <Check size={9} strokeWidth={3} />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
