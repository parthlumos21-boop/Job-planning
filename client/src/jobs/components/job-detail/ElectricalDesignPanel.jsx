import { useState, useEffect, useMemo, useRef } from 'react';
import { Plus, Minus, Check, Loader2, Lock } from 'lucide-react';
import api from '../../../services/api';
import {
  DEPARTMENT_USER_OPTIONS,
  FABRICATOR_VENDOR_OPTIONS,
  mergeCanonicalOptions
} from '../../departmentUserOptions';
import { getDeptFieldValue } from './jobDetailConfig';
import { isDepartmentFieldRequired } from '../../../config/departmentRequiredFields';

export const REVISION_COMMENT_OPTIONS = [];

const REVISION_TRACKS = [
  {
    key: 'ga',
    title: 'GA',
    buildFields: (r) => [
      { field: `Rev R${r} GA Start Date`, label: 'Start Date', type: 'date' },
      { field: `Rev R${r} GA Name of Peson`, label: 'Engineer Name', type: 'select' },
      { field: `Rev R${r} GA Comment`, label: 'Comments', type: 'select', optionsType: 'comment' }
    ]
  },
  {
    key: 'sld',
    title: 'CS / SLD',
    buildFields: (r) => [
      { field: `Rev R${r} SLD Start Date`, label: 'Start Date', type: 'date' },
      { field: `Rev R${r} SLD Name of Peson`, label: 'Engineer Name', type: 'select' },
      { field: `Rev R${r} SLD Comment`, label: 'Comments', type: 'select', optionsType: 'comment' }
    ]
  },
  {
    key: 'boq',
    title: 'BOM / Indenting',
    buildFields: (r) => [
      { field: `Rev R${r} BOQ Start Date`, label: 'Start Date', type: 'date' },
      { field: `Rev R${r} BOQ Name of Peson`, label: 'Engineer Name', type: 'select' },
      { field: `Rev R${r} BOQ Comment`, label: 'Comments', type: 'select', optionsType: 'comment' }
    ]
  },
  {
    key: 'pdf',
    title: 'PDF & Client Submission',
    buildFields: (r) => [
      { field: `Rev R${r} PDF`, label: 'PDF Date', type: 'date' },
      { field: `Rev R${r} PDF Name of Peson`, label: 'Engineer Name', type: 'select' },
      { field: `Client Submission Date R${r}`, label: 'Client Submission Date', type: 'date' },
      { field: `Rev R${r} PDF Comment`, label: 'Comments', type: 'select', optionsType: 'comment' }
    ]
  }
];

const getDesignOrLegacyValue = (job, fieldName) => {
  const direct = getDeptFieldValue(job, 'design', fieldName);
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
    return direct;
  }
  return getDeptFieldValue(job, 'mechanical', fieldName);
};

function detectInitialMaxRev(job, buildFields) {
  let maxRev = 0;
  for (let r = 1; r <= 10; r += 1) {
    const fields = buildFields(r);
    const hasAny = fields.some((f) => String(getDeptFieldValue(job, 'design', f.field) || '').trim() !== '');
    if (hasAny) maxRev = r;
  }
  return maxRev;
}

function normalizeDateInputValue(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ddmmyyyy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  return s;
}

export default function ElectricalDesignPanel({
  job,
  canEdit,
  isAdmin = false,
  onJobUpdated,
  requiredFields = []
}) {
  const containerRef = useRef(null);
  const [activeTrackKey, setActiveTrackKey] = useState('ga');
  const [designUsers, setDesignUsers] = useState(DEPARTMENT_USER_OPTIONS.design || []);
  const [productionUsers, setProductionUsers] = useState(() =>
    mergeCanonicalOptions(DEPARTMENT_USER_OPTIONS.production || [], ['MEET'])
  );
  const [savingField, setSavingField] = useState(null);
  const [savedField, setSavedField] = useState(null);
  const [textDrafts, setTextDrafts] = useState({});
  const [revCounts, setRevCounts] = useState(() => ({
    ga: detectInitialMaxRev(job, REVISION_TRACKS[0].buildFields) + 1,
    sld: detectInitialMaxRev(job, REVISION_TRACKS[1].buildFields) + 1,
    boq: detectInitialMaxRev(job, REVISION_TRACKS[2].buildFields) + 1,
    pdf: detectInitialMaxRev(job, REVISION_TRACKS[3].buildFields) + 1
  }));

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get('/users?department=design').catch(() => null),
      api.get('/users?department=production').catch(() => null)
    ]).then(([designRes, prodRes]) => {
      if (cancelled) return;
      if (designRes) {
        const list = Array.isArray(designRes.data) ? designRes.data : (designRes.data?.users || []);
        const names = list.map((u) => u?.name || u?.username).filter(Boolean);
        setDesignUsers(mergeCanonicalOptions(names, DEPARTMENT_USER_OPTIONS.design));
      }
      if (prodRes) {
        const list = Array.isArray(prodRes.data) ? prodRes.data : (prodRes.data?.users || []);
        const names = list.map((u) => u?.name || u?.username).filter(Boolean);
        setProductionUsers(mergeCanonicalOptions(names, [...(DEPARTMENT_USER_OPTIONS.production || []), 'MEET']));
      }
    });
    return () => { cancelled = true; };
  }, []);

  const resolvedJobId = job?.externalId || job?.external_id || job?.id || job?._id;

  const persistDesignField = async (fieldName, nextValue) => {
    if (!canEdit || !resolvedJobId) return;
    const prevVal = String(getDeptFieldValue(job, 'design', fieldName) ?? '');
    const cleanVal = String(nextValue ?? '');
    if (prevVal === cleanVal) return;

    try {
      setSavingField(fieldName);
      if (onJobUpdated) {
        onJobUpdated(resolvedJobId, 'design', fieldName, cleanVal);
      }
      await api.patch(`/jobs/${resolvedJobId}/field`, {
        department: 'design',
        field: fieldName,
        value: cleanVal
      });
      setSavedField(fieldName);
      setTimeout(() => {
        setSavedField((curr) => (curr === fieldName ? null : curr));
      }, 1600);
    } catch (err) {
      console.error('Failed to auto-save Electrical Design field:', err);
      alert(err.response?.data?.detail || 'Failed to save change. Please try again.');
    } finally {
      setSavingField(null);
    }
  };

  const focusNextField = (currentEl) => {
    if (!containerRef.current || !currentEl) return;
    const controls = Array.from(containerRef.current.querySelectorAll('[data-design-field="true"]'));
    const idx = controls.indexOf(currentEl);
    if (idx >= 0 && idx + 1 < controls.length) {
      controls[idx + 1].focus();
    }
  };

  const getOptionsForType = (optionsType, currentValue) => {
    const base = optionsType === 'comment'
      ? REVISION_COMMENT_OPTIONS
      : optionsType === 'fabricator'
        ? FABRICATOR_VENDOR_OPTIONS
        : optionsType === 'production'
          ? productionUsers
          : designUsers;
    const val = String(currentValue || '').trim();
    if (!val) return base;
    const exists = base.some((opt) => opt.toLowerCase() === val.toLowerCase());
    return exists ? base : [val, ...base];
  };

  const renderFieldInput = ({ field, label, type, optionsType = 'design' }) => {
    const rawVal = getDesignOrLegacyValue(job, field);
    const isSaving = savingField === field;
    const isSaved = savedField === field;
    const selectOptions = type === 'select' ? getOptionsForType(optionsType, rawVal) : [];

    const isReq = isDepartmentFieldRequired(field, requiredFields) || isDepartmentFieldRequired(label, requiredFields);

    return (
      <div key={field} className="space-y-1 min-w-0">
        <div className="flex items-center justify-between gap-1">
          <label className="block text-[11px] font-semibold text-slate-600 truncate" title={label}>
            {label}
            {isReq && <span className="text-rose-600 ml-0.5" title="Required">*</span>}
          </label>
          {isSaving ? (
            <Loader2 size={11} className="animate-spin text-[#C8102E] shrink-0" />
          ) : isSaved ? (
            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600 shrink-0">
              <Check size={10} />
              Saved
            </span>
          ) : null}
        </div>

        {type === 'select' ? (
          <select
            data-design-field="true"
            disabled={!canEdit}
            value={String(rawVal || '')}
            onChange={(e) => persistDesignField(field, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                focusNextField(e.currentTarget);
              }
            }}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <option value="">-- Select --</option>
            {selectOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        ) : type === 'date' ? (
          <input
            data-design-field="true"
            type="date"
            disabled={!canEdit}
            value={normalizeDateInputValue(rawVal)}
            onChange={(e) => persistDesignField(field, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                focusNextField(e.currentTarget);
              }
            }}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        ) : (
          <input
            data-design-field="true"
            type="text"
            disabled={!canEdit}
            value={textDrafts[field] !== undefined ? textDrafts[field] : String(rawVal || '')}
            onChange={(e) => setTextDrafts((prev) => ({ ...prev, [field]: e.target.value }))}
            onBlur={(e) => {
              const nextVal = e.target.value;
              setTextDrafts((prev) => {
                const copy = { ...prev };
                delete copy[field];
                return copy;
              });
              persistDesignField(field, nextVal);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const currentTarget = e.currentTarget;
                const nextVal = currentTarget.value;
                setTextDrafts((prev) => {
                  const copy = { ...prev };
                  delete copy[field];
                  return copy;
                });
                persistDesignField(field, nextVal);
                focusNextField(currentTarget);
              }
            }}
            placeholder={`Enter ${label}`}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        )}
      </div>
    );
  };

  const unifiedPlanningBomFields = useMemo(() => [
    { field: 'Design Planned Date', label: 'Planned Date', type: 'date' },
    { field: 'Drawing Submission Engineer Name', label: 'Drawing Submission Engineer Name', type: 'select' },
    { field: 'SO No. of ERP System', label: 'SO No. of ERP System', type: 'text' },
    { field: 'BOM Prepare Engnieer Name', label: 'BOM Prepare Engineer Name', type: 'select' }
  ], []);

  const fabricationDoorAsBuiltFields = useMemo(() => [
    { field: 'Fabrication Release Date', label: 'Fabrication Release Date', type: 'date' },
    { field: 'Swati / Oursource Fabricator Name', label: 'Swati / Outsource Fabricator Name', type: 'select', optionsType: 'fabricator' },
    { field: 'Fabrication Prepare Engnieer Name', label: 'Fabrication Prepare Engineer Name', type: 'select', optionsType: 'design' },
    { field: 'Door Details Sent Date', label: 'Door Details Sent Date', type: 'date' },
    { field: 'Door Details Prepare Engineer Name', label: 'Door Details Prepare Engineer Name', type: 'select', optionsType: 'design' },
    { field: 'EXECUTION FILE DATE', label: 'Execution File Date', type: 'date' },
    { field: 'EXECUTION (PDF) PREPARED ENGINEER', label: 'Execution (PDF) Prepared Engineer', type: 'select', optionsType: 'design' },
    { field: 'AS BUILT SUBMISSION DATE', label: 'As Built Submission Date', type: 'date' },
    { field: 'AS BUILT PREPARED BY ENGINEER (PRODUCTION)', label: 'As Built Prepared By Engineer (Production)', type: 'select', optionsType: 'production' },
    { field: 'AS BUILT(PDF) PREPARED BY ENGINEER (DESIGN)', label: 'As Built (PDF) Prepared By Engineer (Design)', type: 'select', optionsType: 'design' }
  ], []);

  const renderRevisionTrack = (track) => {
    const count = revCounts[track.key] || 1;
    const indices = Array.from({ length: count }, (_, idx) => idx);
    return (
      <div key={track.key} className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h4 className="text-xs font-bold text-slate-900 truncate" title={track.title}>
              {track.title}
            </h4>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F8FAFC] text-[#C8102E] border border-[#C8102E]/20 shrink-0">
              Revisions: {indices.map((r) => `R${r}`).join(', ')}
            </span>
          </div>
          {canEdit && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setRevCounts((prev) => ({
                    ...prev,
                    [track.key]: Math.max(1, (prev[track.key] || 1) - 1)
                  }))
                }
                disabled={count <= 1}
                className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center text-slate-700 cursor-pointer"
                title={`Remove revision from ${track.title}`}
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setRevCounts((prev) => ({
                    ...prev,
                    [track.key]: Math.min(10, (prev[track.key] || 1) + 1)
                  }))
                }
                disabled={count >= 10}
                className="w-6 h-6 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] disabled:opacity-40 flex items-center justify-center text-white cursor-pointer"
                title={`Add revision to ${track.title}`}
              >
                <Plus size={12} />
              </button>
            </div>
          )}
        </div>

        {/* Horizontal R0 | R1 | R2 ... (new revisions appear to the right) */}
        <div className="p-3 overflow-x-auto">
          <div className="grid grid-flow-col auto-cols-[minmax(210px,1fr)] gap-3">
            {indices.map((r) => (
              <div key={r} className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 space-y-2 min-w-[210px]">
                <span className="inline-block text-[11px] font-bold text-[#C8102E]">
                  Rev R{r}
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {track.buildFields(r).map(renderFieldInput)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div ref={containerRef} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Design - Electrical
          </h3>
          <p className="text-[11px] text-slate-500">
            {canEdit
              ? 'Auto-saves on edit • Press Enter to move to next field • Manage revisions (+ / -) independently'
              : 'Read-only view for non-Electrical Design users'}
          </p>
        </div>
        {!canEdit && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold border border-slate-200">
            <Lock size={11} />
            <span>Read-only</span>
          </span>
        )}
      </div>

      {/* Unified Card: Planning, Submission & BOM Release */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
          <h4 className="text-xs font-bold text-slate-900">
            Planning, Drawing Submission &amp; BOM Release
          </h4>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {unifiedPlanningBomFields.map(renderFieldInput)}
        </div>
      </div>

      {/* Revision Table Layout (Track Tabs + Clean Industrial Table; Del = Admin Only) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            {REVISION_TRACKS.map((track) => {
              const isActive = activeTrackKey === track.key;
              return (
                <button
                  key={track.key}
                  type="button"
                  onClick={() => setActiveTrackKey(track.key)}
                  className={`px-3 py-1 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#C8102E] text-white border-[#C8102E]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#C8102E]/40 hover:text-[#C8102E]'
                  }`}
                >
                  {track.title}
                </button>
              );
            })}
          </div>
          {canEdit && (
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setRevCounts((prev) => ({
                    ...prev,
                    [activeTrackKey]: Math.max(1, (prev[activeTrackKey] || 1) - 1)
                  }))
                }
                disabled={(revCounts[activeTrackKey] || 1) <= 1}
                className="w-7 h-7 rounded-md bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center justify-center text-slate-700 cursor-pointer"
                title="Remove last revision row"
              >
                <Minus size={12} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setRevCounts((prev) => ({
                    ...prev,
                    [activeTrackKey]: Math.min(10, (prev[activeTrackKey] || 1) + 1)
                  }))
                }
                disabled={(revCounts[activeTrackKey] || 1) >= 10}
                className="h-7 px-3 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] disabled:opacity-40 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} />
                <span>Add Revision</span>
              </button>
            </div>
          )}
        </div>

        {(() => {
          const track = REVISION_TRACKS.find((t) => t.key === activeTrackKey) || REVISION_TRACKS[0];
          const count = revCounts[track.key] || 1;
          const indices = Array.from({ length: count }, (_, idx) => idx);
          const isPdfTrack = track.key === 'pdf';
          const trackPrefix =
            track.key === 'ga'
              ? 'GA'
              : track.key === 'sld'
                ? 'SLD'
                : track.key === 'boq'
                  ? 'BOQ'
                  : 'PDF';

          const handleDeleteRevision = async (revIdx) => {
            if (!isAdmin || revIdx === 0) return;
            if (!window.confirm(`Delete Rev R${revIdx} from ${track.title}?`)) return;
            const fieldsToClear = track.buildFields(revIdx);
            for (const f of fieldsToClear) {
              await persistDesignField(f.field, '');
            }
            setRevCounts((prev) => ({
              ...prev,
              [track.key]: Math.max(1, (prev[track.key] || 1) - 1)
            }));
          };

          return (
            <div className="p-3 overflow-x-auto">
              <div className="grid grid-flow-col auto-cols-[minmax(220px,1fr)] gap-3">
                {indices.map((r) => {
                  const date1Field = isPdfTrack ? `Rev R${r} PDF` : `Rev R${r} ${trackPrefix} Start Date`;
                  const date2Field = isPdfTrack ? `Client Submission Date R${r}` : `Rev R${r} ${trackPrefix} End Date`;
                  const personField = isPdfTrack ? `Rev R${r} PDF Name of Peson` : `Rev R${r} ${trackPrefix} Name of Peson`;
                  const commentField = isPdfTrack ? `Rev R${r} PDF Comment` : `Rev R${r} ${trackPrefix} Comment`;
                  const personOpts = getOptionsForType('design', getDesignOrLegacyValue(job, personField));
                  const commentOpts = getOptionsForType('comment', getDesignOrLegacyValue(job, commentField));

                  return (
                    <div
                      key={r}
                      className="rounded-lg border border-slate-200/90 bg-slate-50/60 p-3 space-y-2.5 min-w-[220px]"
                    >
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80">
                        <span className="inline-block text-[11px] font-bold text-[#C8102E]">
                          Rev R{r}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {!canEdit && (
                            <span className="text-[10px] font-medium text-slate-400">Read-only</span>
                          )}
                          {isAdmin && r > 0 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRevision(r)}
                              className="h-5 px-1.5 rounded bg-rose-50 hover:bg-[#C8102E] text-rose-700 hover:text-white border border-rose-200 text-[10px] font-bold cursor-pointer transition-colors"
                              title={`Delete Rev R${r}`}
                            >
                              Del
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            {isPdfTrack ? 'PDF Date' : 'Start Date'}
                          </label>
                          <input
                            type="date"
                            disabled={!canEdit}
                            value={normalizeDateInputValue(getDesignOrLegacyValue(job, date1Field))}
                            onChange={(e) => persistDesignField(date1Field, e.target.value)}
                            className="w-full h-7 px-2 border border-slate-200 rounded bg-white text-xs text-slate-800 disabled:opacity-60"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Name of Person
                          </label>
                          <select
                            disabled={!canEdit}
                            value={String(getDesignOrLegacyValue(job, personField) || '')}
                            onChange={(e) => persistDesignField(personField, e.target.value)}
                            className="w-full h-7 px-2 border border-slate-200 rounded bg-white text-xs text-slate-800 disabled:opacity-60"
                          >
                            <option value="">-- Select --</option>
                            {personOpts.map((name) => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Comments
                          </label>
                          <select
                            disabled={!canEdit}
                            value={String(getDesignOrLegacyValue(job, commentField) || '')}
                            onChange={(e) => persistDesignField(commentField, e.target.value)}
                            className="w-full h-7 px-2 border border-slate-200 rounded bg-white text-xs text-slate-800 disabled:opacity-60"
                          >
                            <option value="">-- Select --</option>
                            {commentOpts.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Fabrication Release, Door Details, Execution & As-Built (4-Column Responsive Card) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
          <h4 className="text-xs font-bold text-slate-900">
            Fabrication Release, Door Details, Execution &amp; As-Built
          </h4>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {fabricationDoorAsBuiltFields.map(renderFieldInput)}
        </div>
      </div>
    </div>
  );
}
