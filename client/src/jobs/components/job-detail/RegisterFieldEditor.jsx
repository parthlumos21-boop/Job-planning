import React, { useState, useEffect } from 'react';
import { Edit3, Save, X, Lock } from 'lucide-react';
import { getAssociatedDateField } from '../../jobProgress';
import {
  CUSTOMER_NAME_OPTIONS,
  INDUSTRY_OPTIONS,
  PANEL_NAME_OPTIONS,
  PANEL_TYPE_OPTIONS
} from '../../jobDropdownOptions';
import { ALL_DEPARTMENT_USER_OPTIONS, DEPARTMENT_USER_OPTIONS } from '../../departmentUserOptions';
import api from '../../../services/api';
import { getDeptFieldValue } from './jobDetailConfig';

const isDateField = (fieldLabel) =>
  /date|submission|received|release|complete|start|end|inspection|dispatch|packing/i.test(fieldLabel) ||
  /^Rev R\d+ PDF$/i.test(fieldLabel);

const isDepartmentUserField = (field, label = '') => {
  const key = `${field} ${label}`.toLowerCase();
  const isPersonField =
    /(engg|engineer|person|peson|fitter|fiter|wireman|fabricator|painter|assembler|prepared by|done by|checked by)/.test(key) &&
    !key.includes('panel name') &&
    !key.includes('name of panel');
  return field === 'responsibleEnggName' || isPersonField;
};

const optionsForField = (field, label) => {
  if (field === 'clientName' || field === 'Customer Name') return CUSTOMER_NAME_OPTIONS;
  if (field === 'panelName' || field === 'Name of Panel') return PANEL_NAME_OPTIONS;
  if (field === 'typeOfIndustries' || field === 'Type of Industries') return INDUSTRY_OPTIONS;
  if (field === 'typeOfPanel') return PANEL_TYPE_OPTIONS;
  if (field === 'responsibleEnggName' || field === 'Responsible Engg. Name') return DEPARTMENT_USER_OPTIONS.marketing;
  if (isDepartmentUserField(field, label)) return ALL_DEPARTMENT_USER_OPTIONS;
  return null;
};

const displayFieldValue = (value, fieldLabel) => {
  const val = String(value || '').trim();
  if (!val || !isDateField(fieldLabel)) return val;
  const isoMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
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
  onJobUpdated
}) {
  const [isEditingAll, setIsEditingAll] = useState(false);
  const [draftValues, setDraftValues] = useState({});
  const [saving, setSaving] = useState(false);

  // Reset edit mode when switching registers or departments
  useEffect(() => {
    setIsEditingAll(false);
    setDraftValues({});
  }, [department, registerName]);

  const handleStartEdit = () => {
    const initial = {};
    fields.forEach(f => {
      initial[f.field] = getDeptFieldValue(job, department, f.field);
    });
    setDraftValues(initial);
    setIsEditingAll(true);
  };

  const handleCancel = () => {
    setIsEditingAll(false);
    setDraftValues({});
  };

  const handleSaveAll = async () => {
    const resolvedId = job.externalId || job.external_id || job.id || job._id;
    const changed = fields.filter(f => {
      const prev = String(getDeptFieldValue(job, department, f.field) ?? '');
      const next = String(draftValues[f.field] ?? '');
      return prev !== next;
    });

    if (changed.length === 0) {
      setIsEditingAll(false);
      return;
    }

    try {
      setSaving(true);
      for (const f of changed) {
        const val = draftValues[f.field] ?? '';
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
      }
      setIsEditingAll(false);
    } catch (err) {
      console.error('Failed to save register fields:', err);
      alert(err.response?.data?.detail || 'Failed to save changes. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const renderControl = (f) => {
    const val = draftValues[f.field] ?? '';
    const options = optionsForField(f.field, f.label);

    if (options) {
      return (
        <select
          value={val}
          onChange={(e) => setDraftValues(prev => ({ ...prev, [f.field]: e.target.value }))}
          className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#0000AA] focus:ring-1 focus:ring-[#0000AA]"
        >
          <option value="">Select...</option>
          {options.map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    return (
      <input
        type={isDateField(f.label) ? 'date' : 'text'}
        value={val}
        onChange={(e) => setDraftValues(prev => ({ ...prev, [f.field]: e.target.value }))}
        placeholder={`Enter ${f.label}`}
        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-[#0000AA] focus:ring-1 focus:ring-[#0000AA]"
      />
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Register Bar Header */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900">{registerName}</h4>
          <span className="text-[11px] text-slate-500">{fields.length} fields</span>
        </div>

        <div className="flex items-center gap-1.5">
          {!canEdit ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 text-slate-500 text-[11px] font-semibold border border-slate-200">
              <Lock size={11} />
              <span>Read-only</span>
            </span>
          ) : isEditingAll ? (
            <>
              <button
                type="button"
                onClick={handleCancel}
                disabled={saving}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
              >
                <X size={12} />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0000AA] hover:bg-[#000088] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Save size={12} />
                <span>{saving ? 'Saving...' : 'Save'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleStartEdit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#0000AA]/25 bg-[#F0F0FF] hover:bg-blue-100 text-[#0000AA] text-xs font-semibold cursor-pointer"
            >
              <Edit3 size={12} />
              <span>Edit Register</span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop Structured Table */}
      <div className="hidden md:block">
        <table className="w-full text-left text-xs border-collapse table-fixed">
          <thead>
            <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
              <th className="py-2 px-4 w-[45%]">Field Name</th>
              <th className="py-2 px-4 w-[55%]">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {fields.map(f => {
              const raw = getDeptFieldValue(job, department, f.field);
              const formatted = displayFieldValue(raw, f.label);

              return (
                <tr key={f.field} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-2.5 px-4 font-semibold text-slate-700 bg-slate-50/30 border-r border-slate-100 break-words">
                    {f.label}
                  </td>
                  <td className="py-2 px-4">
                    {isEditingAll ? (
                      renderControl(f)
                    ) : (
                      <span className={formatted ? 'font-medium text-slate-900 break-words' : 'text-slate-400 italic'}>
                        {formatted || '—'}
                      </span>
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
          const formatted = displayFieldValue(raw, f.label);

          return (
            <div key={f.field} className="p-3 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide break-words">
                {f.label}
              </div>
              <div>
                {isEditingAll ? (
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
