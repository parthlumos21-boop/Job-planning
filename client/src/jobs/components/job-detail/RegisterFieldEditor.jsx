import React, { useState, useEffect, useRef } from 'react';
import { Lock, Pencil, Check, Loader2, Calendar } from 'lucide-react';
import { getAssociatedDateField } from '../../jobProgress';
import {
  CUSTOMER_NAME_OPTIONS,
  INDUSTRY_OPTIONS,
  PANEL_NAME_OPTIONS,
  PANEL_TYPE_OPTIONS
} from '../../jobDropdownOptions';
import {
  ALL_DEPARTMENT_USER_OPTIONS,
  DEPARTMENT_USER_OPTIONS,
  mergeCanonicalOptions
} from '../../departmentUserOptions';
import api from '../../../services/api';
import { getDeptFieldValue } from './jobDetailConfig';
import { isDepartmentFieldRequired } from '../../../config/departmentRequiredFields';

const isNonDateField = (value = '') =>
  /^(packing|packing type|packing requirements|inspection call required|dispatch status|name of responsible person checked before packing)$/i.test(String(value || '').trim());

const isDateField = (fieldLabel, fieldKey = '') => {
  if (isNonDateField(fieldLabel) || isNonDateField(fieldKey)) return false;
  return (
    fieldKey === 'dataGivenToDesign' ||
    /data given to design/i.test(fieldLabel) ||
    /date|submission|received|recived|release|complete|start|end|inspection|dispatch|packing/i.test(fieldLabel) ||
    /^Rev R\d+ PDF$/i.test(fieldLabel)
  );
};

const toIsoDateInputValue = (value) => {
  const val = String(value || '').trim();
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const dmy = val.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return val;
};

const isDepartmentUserField = (field, label = '') => {
  const key = `${field} ${label}`.toLowerCase();
  const isPersonField =
    /(engg|engineer|person|peson|fitter|fiter|wireman|fabricator|fabrication|painter|assembler|asembley|prepare|prepared by|done by|checked by|cheked)/.test(key) &&
    !key.includes('panel name') &&
    !key.includes('name of panel') &&
    !key.includes('date');
  return field === 'responsibleEnggName' || isPersonField;
};

const mergeUniqueOptions = (primary = [], secondary = []) =>
  mergeCanonicalOptions(primary, secondary);

const optionsForField = (field, label, department = '', dynamicUsers = {}) => {
  if (field === 'clientName' || field === 'Customer Name') return CUSTOMER_NAME_OPTIONS;
  if (field === 'panelName' || field === 'Name of Panel') return PANEL_NAME_OPTIONS;
  if (field === 'typeOfIndustries' || field === 'Type of Industries') return INDUSTRY_OPTIONS;
  if (field === 'typeOfPanel') return PANEL_TYPE_OPTIONS;
  if (field === 'Project Complexity' || field === 'complexity') return ['low', 'medium', 'high', 'critical'];
  if (field === 'responsibleEnggName' || field === 'Responsible Engg. Name') return DEPARTMENT_USER_OPTIONS.marketing;
  if (department === 'mechanical') {
    if (field === 'Swati / Oursource Fabricator Name') return ['Swati', 'Outsource'];
    if (field === 'Name of Fabricator' || field === 'AS BUILT PREPARED BY ENGINEER (PRODUCTION)') {
      return mergeUniqueOptions(dynamicUsers.production, DEPARTMENT_USER_OPTIONS.production);
    }
    if (isDepartmentUserField(field, label)) {
      return mergeUniqueOptions(dynamicUsers.mechanical, DEPARTMENT_USER_OPTIONS.mechanical);
    }
  }
  if (department === 'production') {
    if (field === 'Inspection Result (Ok/Not-Ok)') return ['Ok', 'Not-Ok'];
    if (isDepartmentUserField(field, label)) {
      return mergeUniqueOptions(dynamicUsers.production, DEPARTMENT_USER_OPTIONS.production);
    }
  }
  if (isDepartmentUserField(field, label)) return ALL_DEPARTMENT_USER_OPTIONS;
  return null;
};

const displayFieldValue = (value, fieldLabel, fieldKey = '') => {
  const val = String(value || '').trim();
  if (!val || !isDateField(fieldLabel, fieldKey)) return val;
  const isoMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day}-${month}-${year}`;
  }
  return val;
};

export default function RegisterFieldEditor({
  job,
  department,
  registerName,
  fields,
  canEdit,
  onJobUpdated,
  requiredFields = [],
  editAll = false
}) {
  const [editingField, setEditingField] = useState(null);
  const [draftValues, setDraftValues] = useState({});
  const [savingField, setSavingField] = useState(null);
  const [savedField, setSavedField] = useState(null);
  const [dynamicUsers, setDynamicUsers] = useState({ mechanical: [], production: [] });
  const openPickerForFieldRef = useRef(null);

  useEffect(() => {
    if (department !== 'mechanical' && department !== 'production') return;
    let cancelled = false;
    Promise.allSettled([
      department === 'mechanical' ? api.get('/users?department=mechanical') : Promise.resolve({ data: [] }),
      api.get('/users?department=production')
    ]).then(([mechRes, prodRes]) => {
      if (cancelled) return;
      const toNames = (res) => {
        if (res.status !== 'fulfilled') return [];
        const list = Array.isArray(res.value.data) ? res.value.data : (res.value.data?.users || []);
        return list.map((u) => u?.name || u?.username).filter(Boolean);
      };
      setDynamicUsers({
        mechanical: toNames(mechRes),
        production: toNames(prodRes)
      });
    });
    return () => { cancelled = true; };
  }, [department]);

  // Reset edit mode when switching registers or departments
  useEffect(() => {
    setEditingField(null);
    setDraftValues({});
  }, [department, registerName]);

  // Pre-populate draftValues when Edit All mode is enabled
  useEffect(() => {
    if (!editAll || !canEdit) return;
    const nextDrafts = {};
    fields.forEach((f) => {
      const rawVal = getDeptFieldValue(job, department, f.field) ?? '';
      nextDrafts[f.field] = isDateField(f.label, f.field) ? toIsoDateInputValue(rawVal) : rawVal;
    });
    setDraftValues(nextDrafts);
  }, [editAll, canEdit, job, department, fields]);

  const persistFieldChange = async (f, val) => {
    const resolvedId = job.externalId || job.external_id || job.id || job._id;
    if (onJobUpdated) {
      onJobUpdated(resolvedId, department, f.field, val);
    }
    await api.patch(`/jobs/${resolvedId}/field`, {
      department,
      field: f.field,
      value: val
    });

    if (val && isDepartmentUserField(f.field, f.label)) {
      const dateField = getAssociatedDateField(department, f.field);
      if (dateField) {
        const deptData =
          department === 'marketing'
            ? job
            : (job.allDepartmentsData?.[department] || job.fields?.[department] || {});
        if (!deptData[dateField]) {
          const today = new Date().toISOString().split('T')[0];
          if (onJobUpdated) onJobUpdated(resolvedId, department, dateField, today);
          await api.patch(`/jobs/${resolvedId}/field`, {
            department,
            field: dateField,
            value: today
          });
        }
      }
    }
  };

  const handleStartSingleEdit = (f, openDatePicker = false) => {
    if (!canEdit || savingField === f.field) return;
    const currentVal = getDeptFieldValue(job, department, f.field);
    const normalized = isDateField(f.label, f.field) ? toIsoDateInputValue(currentVal) : currentVal;
    openPickerForFieldRef.current = openDatePicker ? f.field : null;
    setDraftValues(prev => ({ ...prev, [f.field]: normalized }));
    setEditingField(f.field);
  };

  const handleCancelSingleEdit = (fieldName = null) => {
    if (fieldName) {
      setEditingField(curr => (curr === fieldName ? null : curr));
    } else {
      setEditingField(null);
    }
  };

  const advanceToNextDeptField = (currentField) => {
    if (department !== 'mechanical' && department !== 'production' && department !== 'purchase') {
      setEditingField(null);
      return;
    }
    const idx = fields.findIndex(item => item.field === currentField.field);
    const nextField = idx >= 0 && idx + 1 < fields.length ? fields[idx + 1] : null;
    if (nextField) {
      const nextVal = getDeptFieldValue(job, department, nextField.field);
      setDraftValues(prev => ({ ...prev, [nextField.field]: nextVal }));
      setEditingField(nextField.field);
    } else {
      setEditingField(null);
    }
  };

  const saveSingleField = async (f, nextVal, advanceOnSave = false) => {
    const prev = String(getDeptFieldValue(job, department, f.field) ?? '');
    const next = String(nextVal ?? '');
    if (advanceOnSave) {
      advanceToNextDeptField(f);
    } else {
      setEditingField(curr => (curr === f.field ? null : curr));
    }
    if (prev === next) return;

    try {
      setSavingField(f.field);
      await persistFieldChange(f, next);
      setSavedField(f.field);
      setTimeout(() => {
        setSavedField(curr => (curr === f.field ? null : curr));
      }, 1800);
    } catch (err) {
      console.error('Failed to auto-save field:', err);
      alert(err.response?.data?.detail || 'Failed to save change. Please try again.');
    } finally {
      setSavingField(null);
    }
  };

  const renderControl = (f) => {
    const val = draftValues[f.field] ?? '';
    const options = optionsForField(f.field, f.label, department, dynamicUsers);
    const isDate = isDateField(f.label, f.field);

    if (options) {
      return (
        <div className="flex items-center gap-1.5">
          <select
            key={f.field}
            autoFocus={!editAll}
            value={val}
            onChange={(e) => {
              const nextVal = e.target.value;
              setDraftValues(prev => ({ ...prev, [f.field]: nextVal }));
              saveSingleField(f, nextVal, false);
            }}
            onBlur={() => {
              if (!editAll) handleCancelSingleEdit(f.field);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveSingleField(f, e.currentTarget.value, !editAll && (department === 'mechanical' || department === 'production' || department === 'purchase'));
              } else if (e.key === 'Escape' && !editAll) {
                handleCancelSingleEdit();
              }
            }}
            className="w-full px-2.5 py-1.5 bg-white border border-[#C8102E]/40 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E]"
          >
            <option value="">Select...</option>
            {options.map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
          {savingField === f.field && <Loader2 size={12} className="animate-spin text-[#C8102E] shrink-0" />}
          {savedField === f.field && savingField !== f.field && <Check size={12} className="text-emerald-600 shrink-0" />}
        </div>
      );
    }

    return (
      <div className="flex items-center gap-1.5">
        <input
          key={f.field}
          ref={(el) => {
            if (el && isDate && openPickerForFieldRef.current === f.field) {
              openPickerForFieldRef.current = null;
              requestAnimationFrame(() => {
                try {
                  if (typeof el.showPicker === 'function') el.showPicker();
                  else el.focus();
                } catch {
                  el.focus();
                }
              });
            }
          }}
          autoFocus={!editAll}
          type={isDate ? 'date' : 'text'}
          value={val}
          onChange={(e) => {
            const nextVal = e.target.value;
            setDraftValues(prev => ({ ...prev, [f.field]: nextVal }));
            if (isDate) {
              saveSingleField(f, nextVal, false);
            }
          }}
          onBlur={(e) => {
            if (!isDate) {
              saveSingleField(f, e.target.value, false);
            } else if (!editAll) {
              handleCancelSingleEdit(f.field);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              saveSingleField(f, e.currentTarget.value, !editAll && (department === 'mechanical' || department === 'production'));
            } else if (e.key === 'Escape' && !editAll) {
              e.preventDefault();
              handleCancelSingleEdit();
            }
          }}
          placeholder={`Enter ${f.label}`}
          className="w-full px-2.5 py-1.5 bg-white border border-[#C8102E]/40 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#C8102E] focus:ring-1 focus:ring-[#C8102E]"
        />
        {savingField === f.field && <Loader2 size={12} className="animate-spin text-[#C8102E] shrink-0" />}
        {savedField === f.field && savingField !== f.field && <Check size={12} className="text-emerald-600 shrink-0" />}
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Register Bar Header */}
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h4 className="text-xs font-bold text-slate-900">{registerName}</h4>
          <span className="text-[10.5px] text-slate-500">
            {fields.length} {fields.length === 1 ? 'field' : 'fields'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {!canEdit ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10.5px] font-semibold border border-slate-200">
              <Lock size={10} />
              <span>Read-only</span>
            </span>
          ) : fields.length > 1 ? (
            <span className="text-[10.5px] font-medium text-slate-400">
              Hover &amp; click any field to edit
            </span>
          ) : null}
        </div>
      </div>

      {/* Desktop Structured Table */}
      <div className="hidden md:block">
        <table className="w-full text-left text-[11.5px] border-collapse table-fixed">
          {fields.length > 1 && (
            <thead>
              <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                <th className="py-1.5 px-3 w-[45%]">Field Name</th>
                <th className="py-1.5 px-3 w-[55%]">Value</th>
              </tr>
            </thead>
          )}
          <tbody className="divide-y divide-slate-100">
            {fields.map(f => {
              const raw = getDeptFieldValue(job, department, f.field);
              const formatted = displayFieldValue(raw, f.label, f.field);
              const isRowEditing = (editAll && canEdit) || editingField === f.field;
              const isSavingRow = savingField === f.field;
              const isSavedRow = savedField === f.field;
              const isMarketingCoreDate =
                department === 'marketing' &&
                (f.field === 'deliveryDate' || f.field === 'dataGivenToDesign');

              return (
                <tr
                  key={f.field}
                  onClick={() => !isRowEditing && handleStartSingleEdit(f, isMarketingCoreDate)}
                  className={`group transition-colors ${
                    canEdit ? 'hover:bg-[#F8FAFC]/40 cursor-pointer' : 'hover:bg-slate-50/60'
                  }`}
                >
                  <td className="py-1.5 px-3 font-semibold text-slate-700 bg-slate-50/30 border-r border-slate-100 break-words">
                    {f.label}
                    {(isDepartmentFieldRequired(f.field, requiredFields) || isDepartmentFieldRequired(f.label, requiredFields)) && (
                      <span className="text-rose-600 ml-0.5" title="Required">*</span>
                    )}
                  </td>
                  <td className="py-1.5 px-3">
                    {isRowEditing ? (
                      renderControl(f)
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className={formatted ? 'font-medium text-slate-900 break-words' : 'text-slate-400 italic'}>
                          {formatted || '—'}
                        </span>
                        <span className="shrink-0 flex items-center gap-1">
                          {isSavingRow && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C8102E]">
                              <Loader2 size={11} className="animate-spin" />
                            </span>
                          )}
                          {isSavedRow && !isSavingRow && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600">
                              <Check size={11} /> Saved
                            </span>
                          )}
                          {canEdit && !isSavingRow && isMarketingCoreDate && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartSingleEdit(f, true);
                              }}
                              className="inline-flex items-center justify-center p-1 rounded hover:bg-rose-50 text-[#C8102E] transition-colors cursor-pointer"
                              title={`Select ${f.label}`}
                            >
                              <Calendar size={13} />
                            </button>
                          )}
                          {canEdit && !isSavingRow && !isMarketingCoreDate && (
                            <Pencil
                              size={12}
                              className="text-[#C8102E] opacity-0 group-hover:opacity-100 transition-opacity"
                              title={`Edit ${f.label}`}
                            />
                          )}
                        </span>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Field/Value Layout */}
      <div className="md:hidden divide-y divide-slate-100">
        {fields.map(f => {
          const raw = getDeptFieldValue(job, department, f.field);
          const formatted = displayFieldValue(raw, f.label, f.field);
          const isRowEditing = (editAll && canEdit) || editingField === f.field;
          const isSavingRow = savingField === f.field;
          const isSavedRow = savedField === f.field;
          const isMarketingCoreDate =
            department === 'marketing' &&
            (f.field === 'deliveryDate' || f.field === 'dataGivenToDesign');

          return (
            <div
              key={f.field}
              onClick={() => !isRowEditing && handleStartSingleEdit(f, isMarketingCoreDate)}
              className={`group p-2.5 space-y-1 ${canEdit ? 'cursor-pointer active:bg-[#F8FAFC]/40' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide break-words">
                  {f.label}
                  {(isDepartmentFieldRequired(f.field, requiredFields) || isDepartmentFieldRequired(f.label, requiredFields)) && (
                    <span className="text-rose-600 ml-0.5" title="Required">*</span>
                  )}
                </span>
                {isSavingRow ? (
                  <Loader2 size={11} className="animate-spin text-[#C8102E] shrink-0" />
                ) : isSavedRow ? (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-600 shrink-0">
                    <Check size={11} /> Saved
                  </span>
                ) : canEdit && !isRowEditing && isMarketingCoreDate ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartSingleEdit(f, true);
                    }}
                    className="inline-flex items-center justify-center p-1 rounded hover:bg-rose-50 text-[#C8102E] shrink-0 cursor-pointer"
                    title={`Select ${f.label}`}
                  >
                    <Calendar size={13} />
                  </button>
                ) : canEdit && !isRowEditing ? (
                  <Pencil size={12} className="text-[#C8102E] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                ) : null}
              </div>
              <div>
                {isRowEditing ? (
                  renderControl(f)
                ) : (
                  <div className={`text-xs ${formatted ? 'font-semibold text-slate-900 break-words' : 'text-slate-400 italic'}`}>
                    {formatted || '—'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
