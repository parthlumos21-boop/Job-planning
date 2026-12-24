import { useState, useEffect, useMemo, useRef } from 'react';
import { Check, Loader2, Lock } from 'lucide-react';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import {
  DEPARTMENT_USER_OPTIONS,
  mergeCanonicalOptions
} from '../../departmentUserOptions';
import { getDeptFieldValue } from './jobDetailConfig';
import { isDepartmentFieldRequired } from '../../../config/departmentRequiredFields';

function normalizeDateInputValue(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ddmmyyyy = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (ddmmyyyy) return `${ddmmyyyy[3]}-${ddmmyyyy[2]}-${ddmmyyyy[1]}`;
  return s;
}

export default function MechanicalDesignPanel({
  job,
  canEdit = false,
  onJobUpdated,
  requiredFields = []
}) {
  const { user } = useAuth();
  const loggedInName = String(user?.name || user?.username || '').trim();
  const containerRef = useRef(null);
  const [mechanicalUsers, setMechanicalUsers] = useState(DEPARTMENT_USER_OPTIONS.mechanical || []);
  const [productionUsers, setProductionUsers] = useState(DEPARTMENT_USER_OPTIONS.production || []);
  const [savingField, setSavingField] = useState(null);
  const [savedField, setSavedField] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get('/users?department=mechanical').catch(() => null),
      api.get('/users?department=production').catch(() => null)
    ]).then(([mechRes, prodRes]) => {
      if (cancelled) return;
      if (mechRes) {
        const list = Array.isArray(mechRes.data) ? mechRes.data : (mechRes.data?.users || []);
        const names = list.map((u) => u?.name || u?.username).filter(Boolean);
        setMechanicalUsers(mergeCanonicalOptions(names, DEPARTMENT_USER_OPTIONS.mechanical));
      }
      if (prodRes) {
        const list = Array.isArray(prodRes.data) ? prodRes.data : (prodRes.data?.users || []);
        const names = list.map((u) => u?.name || u?.username).filter(Boolean);
        setProductionUsers(mergeCanonicalOptions(names, DEPARTMENT_USER_OPTIONS.production));
      }
    });
    return () => { cancelled = true; };
  }, []);

  const resolvedJobId = job?.externalId || job?.external_id || job?.id || job?._id;

  const persistMechanicalField = async (fieldName, nextValue) => {
    if (!canEdit || !resolvedJobId) return;
    const prevVal = String(getDeptFieldValue(job, 'mechanical', fieldName) ?? '');
    const cleanVal = String(nextValue ?? '');
    if (prevVal === cleanVal) return;

    try {
      setSavingField(fieldName);
      if (onJobUpdated) {
        onJobUpdated(resolvedJobId, 'mechanical', fieldName, cleanVal);
      }
      await api.patch(`/jobs/${resolvedJobId}/field`, {
        department: 'mechanical',
        field: fieldName,
        value: cleanVal
      });
      setSavedField(fieldName);
      setTimeout(() => {
        setSavedField((curr) => (curr === fieldName ? null : curr));
      }, 1600);
    } catch (err) {
      console.error('Failed to auto-save Mechanical field:', err);
      alert(err.response?.data?.detail || 'Failed to save change. Please try again.');
    } finally {
      setSavingField(null);
    }
  };

  const focusNextField = (currentEl) => {
    if (!containerRef.current || !currentEl) return;
    const controls = Array.from(containerRef.current.querySelectorAll('[data-mech-field="true"]'));
    const idx = controls.indexOf(currentEl);
    if (idx >= 0 && idx + 1 < controls.length) {
      controls[idx + 1].focus();
    }
  };

  const getOptionsForType = (optionsType, currentValue) => {
    const base = optionsType === 'production' ? productionUsers : mechanicalUsers;
    const val = String(currentValue || '').trim();
    if (!val) return base;
    const exists = base.some((opt) => opt.toLowerCase() === val.toLowerCase());
    return exists ? base : [val, ...base];
  };

  const renderFieldInput = ({ field, label, type, optionsType = 'mechanical' }) => {
    const savedRawVal = getDeptFieldValue(job, 'mechanical', field);
    const rawVal =
      type === 'select' && !String(savedRawVal || '').trim() && loggedInName
        ? loggedInName
        : savedRawVal;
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
            data-mech-field="true"
            disabled={!canEdit}
            value={String(rawVal || '')}
            onChange={(e) => persistMechanicalField(field, e.target.value)}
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
        ) : (
          <input
            data-mech-field="true"
            type="date"
            disabled={!canEdit}
            value={normalizeDateInputValue(rawVal)}
            onChange={(e) => persistMechanicalField(field, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                focusNextField(e.currentTarget);
              }
            }}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        )}
      </div>
    );
  };

  const drawingProgrammingFields = useMemo(() => [
    { field: 'Drawing start Date', label: 'Drawing start Date', type: 'date' },
    { field: 'Drawing Complete Date', label: 'Drawing Complete Date and Release to Programme', type: 'date' },
    { field: 'Drawign Prepare', label: 'Drawing Prepare Engineer Name', type: 'select' },
    { field: 'Door and Service Plate', label: 'Door and Service Plate Programing Date', type: 'date' },
    { field: 'Door and Service Plate Prepare Engineer Name', label: 'Door and Service Plate Prepare Engineer Name', type: 'select' },
    { field: 'Drafting File Handover Date', label: 'Drafting File Handover Date', type: 'date' },
    { field: 'DFT Prepare Engineer', label: 'DFT Prepare Engineer Name', type: 'select' },
    { field: 'Release to programme', label: 'Release to programme date', type: 'date' },
    { field: 'Programme Start date', label: 'Programme Start date', type: 'date' },
    { field: 'Programme End date', label: 'Programme End date', type: 'date' },
    { field: 'Programmer Engineer Name', label: 'Programmer Engineer Name', type: 'select' },
    { field: 'Programming release to punching & Laser date', label: 'Programming release to punching & Laser date', type: 'date' },
    { field: 'Puching & Laser Start', label: 'Punching & Laser Start Date', type: 'date' },
    { field: 'Puching & Laser End', label: 'Punching & Laser Complete date', type: 'date' }
  ], []);

  const fabricationAssemblyFields = useMemo(() => [
    { field: 'Bending start date', label: 'Bending start date', type: 'date' },
    { field: 'Bending complete', label: 'Bending complete date', type: 'date' },
    { field: 'Welding start date', label: 'Welding start date', type: 'date' },
    { field: 'Welding complete', label: 'Welding complete date', type: 'date' },
    { field: 'Name of Fabricator', label: 'Name of Fabricator', type: 'select', optionsType: 'production' },
    { field: 'Name of Fabrication Engineer', label: 'Name of Fabrication Engineer', type: 'select' },
    { field: 'Release to Painting', label: 'Release to Painting date', type: 'date' },
    { field: 'Recived to painting', label: 'Received to painting Date', type: 'date' },
    { field: 'Name of painter', label: 'Name of painter', type: 'select' },
    { field: 'Panel Assembly Start', label: 'Panel Assembly start Date', type: 'date' },
    { field: 'Panel Assembly Complete', label: 'Panel Assembly Complete Date', type: 'date' },
    { field: 'Name of Assembler', label: 'Name of Assembler', type: 'select' },
    { field: 'Painting and Asembley Responsible Job engg. Name', label: 'Painting and Assembly Checked by Engineer', type: 'select' }
  ], []);

  return (
    <div ref={containerRef} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Mechanical / Fabricator / Assembly Department
          </h3>
          <p className="text-[11px] text-slate-500">
            {canEdit
              ? 'Auto-saves on edit • Press Enter to move to next field'
              : 'Read-only view for non-Mechanical users'}
          </p>
        </div>
        {!canEdit && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold border border-slate-200">
            <Lock size={11} />
            <span>Read-only</span>
          </span>
        )}
      </div>

      {/* Group 1: Drawing & Programming (14 fields) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
          <h4 className="text-xs font-bold text-slate-900">
            Drawing &amp; Programming
          </h4>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {drawingProgrammingFields.map(renderFieldInput)}
        </div>
      </div>

      {/* Group 2: Fabrication, Painting & Assembly (13 fields) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
          <h4 className="text-xs font-bold text-slate-900">
            Fabrication, Painting &amp; Assembly
          </h4>
        </div>
        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {fabricationAssemblyFields.map(renderFieldInput)}
        </div>
      </div>
    </div>
  );
}
