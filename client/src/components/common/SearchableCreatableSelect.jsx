import { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, X, Plus } from 'lucide-react';

export default function SearchableCreatableSelect({
  value = '',
  onChange,
  options = [],
  placeholder = 'Select or type...',
  required = false,
  className = '',
  disabled = false
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = String(value || '').trim().toLowerCase();
    const list = Array.isArray(options) ? options : [];
    if (!q) return list;
    return list.filter((opt) => String(opt).toLowerCase().includes(q));
  }, [options, value]);

  const exactMatch = useMemo(() => {
    const q = String(value || '').trim().toLowerCase();
    if (!q) return true;
    return (options || []).some((opt) => String(opt).trim().toLowerCase() === q);
  }, [options, value]);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative flex items-center">
        <input
          type="text"
          value={value || ''}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => !disabled && setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          className={`${className} pr-12`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(true);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              title="Clear"
            >
              <X size={13} />
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setOpen((prev) => !prev)}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            title="Toggle options"
          >
            <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-xl z-[60] text-xs">
          {filtered.length > 0 && (
            <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sticky top-0">
              {filtered.length} {filtered.length === 1 ? 'option' : 'options'}
            </div>
          )}
          {!exactMatch && String(value || '').trim() && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(String(value).trim());
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 bg-blue-50/70 hover:bg-blue-100 text-[#0000AA] font-semibold flex items-center gap-1.5 border-b border-slate-100 cursor-pointer"
            >
              <Plus size={13} />
              <span>Use "{String(value).trim()}"</span>
            </button>
          )}
          {filtered.length > 0 ? (
            filtered.map((opt) => (
              <button
                key={opt}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt);
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 hover:bg-slate-100 transition-colors cursor-pointer ${
                  String(opt).toLowerCase() === String(value || '').trim().toLowerCase()
                    ? 'bg-blue-50 font-semibold text-[#0000AA]'
                    : 'text-slate-700'
                }`}
              >
                {opt}
              </button>
            ))
          ) : (
            <div className="px-3 py-2 text-slate-400 italic">
              {String(value || '').trim() ? 'No matching saved options — typed value will be used' : 'No saved options yet — type to enter'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
