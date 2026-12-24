import React, { useState } from 'react';
import { ArrowLeft, Pencil, Check, X, Save, CheckCircle2 } from 'lucide-react';
import { CORE_SPEC_GROUPS } from './job-detail/jobDetailConfig';
import api from '../../services/api';

const FIELD_META = {
  jobNo: { label: 'Job No.', required: true, directKey: 'jobNo' },
  panelName: { label: 'Name of Panel', required: true, directKey: 'panelName' },
  clientName: { label: 'clientName', required: true, directKey: 'customerName' },
  qty: { label: 'Qty.', required: true, directKey: 'qty', type: 'number' },
  typeOfIndustries: { label: 'Type of Industries', required: true },
  projectName: { label: 'Project Name', required: true, directKey: 'projectName' },
  incomerRating: { label: 'Incomer Rating', required: false },
  typeOfPanel: { label: 'Type of Panel', required: true },
  'Project Complexity': { label: 'Project Complexity', required: true },
  responsibleEnggName: { label: 'Responsible Engg. Name', required: true },
  poNo: { label: 'Purchase Order', required: false },
  poDate: { label: 'Purchase Order Date', required: true, type: 'date' },
  deliveryPeriod: { label: 'Delivery Period', required: false },
  deliveryDate: { label: 'Delivery Date', required: false, type: 'date' },
  dataGivenToDesign: { label: 'Data Given To Design', required: true, type: 'date' },
  deliveryAddress: { label: 'Delivery Address', required: false },
  contactPerson: { label: 'Contact Person', required: false },
  'Contact Number': { label: 'Contact Number', required: false },
  Transportation: { label: 'Transportation', required: false },
  Packing: { label: 'Packing', required: false },
  'Inspection Call Required': { label: 'Inspection Call Required', required: false },
  'Inspection Call date': { label: 'Inspection Call date', required: false, type: 'date' },
};

function readFieldValue(row, job, fieldKey) {
  const meta = FIELD_META[fieldKey] || {};
  const details = row?.details && typeof row.details === 'object' ? row.details : {};

  // 1. Direct row override in details map
  if (details[fieldKey] !== undefined && details[fieldKey] !== null && String(details[fieldKey]).trim() !== '') {
    return String(details[fieldKey]);
  }
  // 2. Direct top-level row field (jobNo, panelName, qty, projectName, customerName)
  if (meta.directKey && row?.[meta.directKey] !== undefined && row?.[meta.directKey] !== null && String(row[meta.directKey]).trim() !== '') {
    return String(row[meta.directKey]);
  }
  // 3. Fallback to parent job's exact corresponding field only
  const mktFields = job?.fields?.marketing || job?.allDepartmentsData?.marketing || {};
  if (job?.[fieldKey] !== undefined && job?.[fieldKey] !== null && String(job[fieldKey]).trim() !== '') {
    return String(job[fieldKey]);
  }
  if (mktFields?.[fieldKey] !== undefined && mktFields?.[fieldKey] !== null && String(mktFields[fieldKey]).trim() !== '') {
    return String(mktFields[fieldKey]);
  }
  return '';
}

function formatDisplayValue(val, type) {
  if (val === null || val === undefined || String(val).trim() === '') return '—';
  const s = String(val).trim();
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [yyyy, mm, dd] = s.slice(0, 10).split('-');
    return `${dd}-${mm}-${yyyy}`;
  }
  return s;
}

export default function MarketingRowDetailView({
  job,
  row,
  rowIndex,
  allRows,
  onBack,
  onJobUpdated,
  canEdit = false,
  onlyJobInfo = false,
}) {
  const visibleGroups = onlyJobInfo
    ? CORE_SPEC_GROUPS.filter((g) => g.key === 'job_info')
    : CORE_SPEC_GROUPS;
  const [editingKey, setEditingKey] = useState(null);
  const [draftValue, setDraftValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const startEdit = (fieldKey, currentVal, type) => {
    if (!canEdit) return;
    setEditingKey(fieldKey);
    setError('');
    if (type === 'date' && /^\d{4}-\d{2}-\d{2}/.test(currentVal || '')) {
      setDraftValue(String(currentVal).slice(0, 10));
    } else {
      setDraftValue(currentVal || '');
    }
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setDraftValue('');
  };

  const saveField = async (fieldKey) => {
    if (!canEdit) return;
    const targetId = job?.id ?? job?.externalId;
    if (!targetId) return;

    const meta = FIELD_META[fieldKey] || {};
    const nextValue =
      meta.type === 'number'
        ? (draftValue === '' ? 0 : Math.max(0, Number(draftValue) || 0))
        : String(draftValue || '').trim();

    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const nextSchedule = allRows.map((item, idx) => {
        if (idx !== rowIndex) return item;
        const nextDetails = {
          ...(item?.details && typeof item.details === 'object' ? item.details : {}),
          [fieldKey]: nextValue,
        };
        const updatedItem = {
          ...item,
          details: nextDetails,
        };
        if (meta.directKey) {
          updatedItem[meta.directKey] = nextValue;
        }
        return updatedItem;
      });

      const nextMarketingFields = {
        ...(job?.fields?.marketing || {}),
        excelPanelSchedule: nextSchedule,
      };
      const nextMarketingAll = {
        ...(job?.allDepartmentsData?.marketing || {}),
        excelPanelSchedule: nextSchedule,
      };

      const res = await api.patch(`/jobs/${targetId}/field`, {
        department: 'marketing',
        field: 'excelPanelSchedule',
        value: nextSchedule,
      });

      if (onJobUpdated) {
        onJobUpdated(
          res.data?.job || {
            ...job,
            fields: { ...(job?.fields || {}), marketing: nextMarketingFields },
            allDepartmentsData: {
              ...(job?.allDepartmentsData || {}),
              marketing: nextMarketingAll,
            },
          }
        );
      }
      setEditingKey(null);
      setDraftValue('');
      setSavedMsg('Saved');
      setTimeout(() => setSavedMsg(''), 2000);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to save field.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-3.5 space-y-3 bg-slate-50/50">
      {/* Sub-header with Back button */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-7 px-2.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft size={12} />
            <span>Back</span>
          </button>
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold text-[#C8102E] mr-2">
              {row?.jobNo || job?.jobNo || '—'}
            </span>
            <span className="text-xs font-semibold text-slate-800 truncate">
              {row?.panelName || job?.panelName || '—'}
            </span>
          </div>
        </div>
        {savedMsg && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
            <CheckCircle2 size={11} />
            <span>{savedMsg}</span>
          </span>
        )}
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {/* Sections matching CORE_SPEC_GROUPS */}
      <div className="space-y-3">
        {visibleGroups.map((group) => (
          <div
            key={group.key}
            className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs"
          >
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-slate-900">{group.title}</h4>
                <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600 text-[10px] font-semibold">
                  {group.fieldKeys.length} fields
                </span>
              </div>
              <span className="text-[10.5px] text-slate-400">
                {canEdit ? 'Hover & click any field to edit' : 'Read-only'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] font-bold uppercase text-slate-400">
                    <th className="py-1.5 px-3.5 w-[42%]">Field Name</th>
                    <th className="py-1.5 px-3.5">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {group.fieldKeys.map((fieldKey) => {
                    const meta = FIELD_META[fieldKey] || { label: fieldKey, required: false };
                    const rawVal = readFieldValue(row, job, fieldKey);
                    const isRowEditing = editingKey === fieldKey;

                    return (
                      <tr
                        key={fieldKey}
                        onClick={() => canEdit && !isRowEditing && startEdit(fieldKey, rawVal, meta.type)}
                        className={`transition-colors group ${
                          isRowEditing
                            ? 'bg-red-50/40'
                            : canEdit
                              ? 'hover:bg-slate-50 cursor-pointer'
                              : ''
                        }`}
                      >
                        <td className="py-2 px-3.5 font-medium text-slate-600 align-middle">
                          {meta.label}
                          {meta.required && <span className="text-[#C8102E] ml-0.5">*</span>}
                        </td>
                        <td className="py-2 px-3.5 align-middle">
                          {isRowEditing ? (
                            <div
                              className="flex items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type={meta.type === 'date' ? 'date' : meta.type === 'number' ? 'number' : 'text'}
                                min={meta.type === 'number' ? '0' : undefined}
                                value={draftValue}
                                autoFocus
                                onChange={(e) => setDraftValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveField(fieldKey);
                                  if (e.key === 'Escape') cancelEdit();
                                }}
                                className="flex-1 min-w-0 h-7 px-2 border border-[#C8102E]/60 rounded text-xs text-slate-900 bg-white focus:outline-none focus:ring-1 focus:ring-[#C8102E]"
                              />
                              <button
                                type="button"
                                onClick={() => saveField(fieldKey)}
                                disabled={saving}
                                title="Save"
                                className="h-7 w-7 rounded bg-[#C8102E] hover:bg-[#9E0B22] text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                {saving ? <Save size={12} /> : <Check size={13} />}
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                disabled={saving}
                                title="Cancel"
                                className="h-7 w-7 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <span className={`font-semibold truncate ${rawVal ? 'text-slate-900' : 'text-slate-400'}`}>
                                {formatDisplayValue(rawVal, meta.type)}
                              </span>
                              {canEdit && (
                                <Pencil
                                  size={11}
                                  className="text-slate-300 group-hover:text-[#C8102E] transition-colors shrink-0"
                                />
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
