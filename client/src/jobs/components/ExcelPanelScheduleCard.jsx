import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Save,
  X,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  Clock,
  Eye,
  Send,
  Loader2,
} from 'lucide-react';
import api from '../../services/api';
import MarketingRowDetailView from './MarketingRowDetailView';
import {
  resolveRohitDesignUser,
  submitDirectMarketingToRohitHandover,
} from '../utils/directMarketingHandover';

function computeMarketingRowStatus(row, job) {
  const details = row?.details && typeof row.details === 'object' ? row.details : {};
  const isCompleted =
    String(job?.lifecycleStatus || '').toLowerCase() === 'completed' ||
    (job?.actualEndAt !== null && job?.actualEndAt !== undefined) ||
    job?.departmentStatus?.dispatch === 'completed';

  const hStatus = String(job?.handoverStatus || '').toLowerCase();
  const isHandedOver = hStatus.includes('submitted') || hStatus.includes('pending');
  const isReturned = hStatus.includes('returned') || Boolean(job?.handoverReturnReason);

  const expDate =
    details.deliveryDate ||
    job?.deliveryDate ||
    (job?.stageDueDate ? String(job.stageDueDate).slice(0, 10) : '') ||
    job?.plannedEndAt ||
    '';
  let delayDays = Number(job?.delayDays || 0);
  if (delayDays <= 0 && !isCompleted && expDate) {
    const expIso = String(expDate).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(expIso)) {
      const todayIso = new Date().toISOString().slice(0, 10);
      if (expIso < todayIso) {
        const diffMs =
          new Date(`${todayIso}T00:00:00Z`).getTime() -
          new Date(`${expIso}T00:00:00Z`).getTime();
        delayDays = Math.max(0, Math.floor(diffMs / 86400000));
      }
    }
  }
  const delayReason = String(job?.latestDelayReason || '').trim();

  const designEngs = Array.isArray(job?.engineers?.design)
    ? job.engineers.design.filter(Boolean).join(', ')
    : typeof job?.engineers?.design === 'string'
      ? job.engineers.design
      : '';
  const latestToDept = String(
    job?.handoverSummary?.latestHandover?.toDepartment || job?.currentDepartment || ''
  ).toLowerCase();
  const designEngineer = String(
    row?.handedOverTo ||
      details.electricalEngineer ||
      designEngs ||
      (latestToDept === 'design'
        ? job?.handoverSummary?.latestHandover?.responsibleEngineer ||
          job?.handoverSummary?.latestHandover?.acceptedBy ||
          job?.targetAssignedUserName ||
          ''
        : '')
  ).trim();

  const handoverToName =
    job?.handoverSummary?.latestHandover?.responsibleEngineer ||
    job?.targetAssignedUserName ||
    designEngineer ||
    '';
  const isDesignTarget =
    latestToDept === 'design' ||
    hStatus.includes('design') ||
    Boolean(designEngs);
  const hasAccepted =
    hStatus.includes('accepted') ||
    Boolean(job?.handoverSummary?.latestHandover?.acceptedBy) ||
    String(job?.clientStatus || '').trim().toLowerCase() === 'approved';
  const isDesignApproved =
    isDesignTarget &&
    hasAccepted &&
    ['in_progress', 'completed', 'done'].includes(
      String(job?.departmentStatus?.design || '').toLowerCase()
    );

  const rowHandoverStatus = String(row?.handoverStatus || '').trim();
  const rowHandedOverTo = String(row?.handedOverTo || '').trim();
  const isRowIndividuallyHandedOver = Boolean(rowHandoverStatus || rowHandedOverTo || row?.handedOverAt);

  const handoverPill = isRowIndividuallyHandedOver
    ? {
        label: rowHandoverStatus || `Handover to ${rowHandedOverTo || 'Design'}`,
        cls: isDesignApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800',
        Icon: isDesignApproved ? CheckCircle2 : ArrowRightLeft,
      }
    : isCompleted
      ? { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 }
      : isReturned
        ? { label: 'Returned', cls: 'bg-amber-100 text-amber-800', Icon: AlertTriangle }
        : delayDays > 0
          ? { label: 'Overdue', cls: 'bg-rose-100 text-rose-800', Icon: AlertTriangle }
          : { label: 'In Progress', cls: 'bg-red-100 text-red-800', Icon: Clock };

  return {
    delayDays,
    delayReason,
    designEngineer,
    handoverPill,
  };
}

export default function ExcelPanelScheduleCard({
  job,
  onJobUpdated,
  onHandoverSuccess,
  canHandover = true,
  filterToHandedOverOnly = false,
}) {
  const rawSavedRows =
    job?.fields?.marketing?.excelPanelSchedule ||
    job?.allDepartmentsData?.marketing?.excelPanelSchedule ||
    [];

  const hasSavedSchedule = Array.isArray(rawSavedRows) && rawSavedRows.length > 0;
  const effectiveRows = hasSavedSchedule
    ? rawSavedRows
    : job
      ? [
          {
            jobNo: String(job.jobNo || ''),
            panelName: String(job.panelName || ''),
            qty: Number.isFinite(Number(job.qty)) ? Number(job.qty) : 1,
            projectName: String(job.projectName || ''),
            customerName: String(job.clientName || ''),
          },
        ]
      : [];

  const [isEditing, setIsEditing] = useState(false);
  const [selectedRowIdx, setSelectedRowIdx] = useState(null);
  const [selectedIndices, setSelectedIndices] = useState(() => new Set());
  const [handingOver, setHandingOver] = useState(false);
  const [draftRows, setDraftRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [page, setPage] = useState(1);
  const [viewAll, setViewAll] = useState(false);
  const PAGE_SIZE = 7;

  useEffect(() => {
    setDraftRows(
      effectiveRows.map((r) => ({
        jobNo: String(r?.jobNo || ''),
        panelName: String(r?.panelName || ''),
        qty: Number.isFinite(Number(r?.qty)) ? Number(r.qty) : 0,
        projectName: String(r?.projectName || ''),
        customerName: String(r?.customerName || ''),
        ...(r?.details ? { details: r.details } : {}),
      }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, JSON.stringify(effectiveRows)]);

  if (!job) {
    return null;
  }

  const indexedEffectiveRows = effectiveRows.map((row, originalIdx) => ({ row, originalIdx }));
  const visibleIndexedRows = filterToHandedOverOnly && !isEditing
    ? indexedEffectiveRows.filter(({ row }) =>
        Boolean(row?.handedOverAt || row?.handedOverTo || row?.handoverStatus)
      )
    : indexedEffectiveRows;
  const displayRows = isEditing ? draftRows : visibleIndexedRows.map((x) => x.row);
  const totalPages = Math.max(1, Math.ceil(displayRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = isEditing || viewAll
    ? displayRows
    : displayRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pageOffset = isEditing || viewAll ? 0 : (safePage - 1) * PAGE_SIZE;
  const totalQty = displayRows.reduce((sum, r) => sum + (Number(r?.qty) || 0), 0);
  const allSelected =
    effectiveRows.length > 0 &&
    effectiveRows.every((_, idx) => selectedIndices.has(idx));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(effectiveRows.map((_, idx) => idx)));
    }
  };

  const toggleRowSelect = (idx) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleHandoverSelected = async () => {
    const targetId = job?.id ?? job?.externalId;
    if (!targetId || selectedIndices.size === 0) return;
    setHandingOver(true);
    setError('');
    setSavedMsg('');
    try {
      const rohit = await resolveRohitDesignUser();
      const nowIso = new Date().toISOString();
      const selectedJobNos = [];

      const nextSchedule = effectiveRows.map((row, idx) => {
        if (!selectedIndices.has(idx)) return row;
        if (row?.jobNo) selectedJobNos.push(row.jobNo);
        return {
          ...row,
          handedOverTo: rohit.name,
          handoverStatus: `Handover to ${rohit.name}`,
          handedOverAt: nowIso,
          details: {
            ...(row?.details && typeof row.details === 'object' ? row.details : {}),
            electricalEngineer: rohit.name,
          },
        };
      });

      await api.patch(`/jobs/${targetId}/field`, {
        department: 'marketing',
        field: 'excelPanelSchedule',
        value: nextSchedule,
      });

      const isAll = selectedIndices.size === effectiveRows.length;
      const handedOverRows = nextSchedule
        .filter((_, idx) => selectedIndices.has(idx))
        .map((r) => ({
          jobNo: String(r?.jobNo || '').trim(),
          panelName: String(r?.panelName || '').trim(),
          qty: Number.isFinite(Number(r?.qty)) ? Number(r.qty) : 0,
          projectName: String(r?.projectName || '').trim(),
          customerName: String(r?.customerName || '').trim(),
          handedOverTo: rohit.name,
          handedOverAt: nowIso,
        }));
      const scopeLabel = isAll
        ? `all ${effectiveRows.length} panel row(s)`
        : `${selectedIndices.size} selected row(s)${selectedJobNos.length ? ` (${selectedJobNos.join(', ')})` : ''}`;
      const handoverRes = await submitDirectMarketingToRohitHandover(
        job,
        `Handover from Marketing to ${rohit.name} (Electrical Design) — ${scopeLabel}`,
        { handedOverRows, selectedJobNos }
      );

      const updatedJob = handoverRes?.data?.job || {
        ...job,
        targetAssignedUserName: rohit.name,
        targetDepartment: 'design',
        currentDepartment: 'design',
        currentWorkflowStatus: 'Pending Acceptance',
      };
      if (onJobUpdated) {
        onJobUpdated({
          ...updatedJob,
          fields: {
            ...(updatedJob.fields || {}),
            marketing: {
              ...(updatedJob.fields?.marketing || {}),
              excelPanelSchedule: nextSchedule,
            },
          },
          allDepartmentsData: {
            ...(updatedJob.allDepartmentsData || {}),
            marketing: {
              ...(updatedJob.allDepartmentsData?.marketing || {}),
              excelPanelSchedule: nextSchedule,
            },
          },
        });
      }
      setSelectedIndices(new Set());
      setSavedMsg(`Handed over ${isAll ? 'all' : selectedJobNos.length || ''} to ${rohit.name}`);
      if (onHandoverSuccess) {
        await onHandoverSuccess();
      }
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to handover selected rows to Rohit.');
    } finally {
      setHandingOver(false);
    }
  };

  const handleFieldChange = (idx, field, val) => {
    setDraftRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'qty') {
          const num = Number(val);
          return { ...row, qty: Number.isFinite(num) ? Math.max(0, num) : 0 };
        }
        return { ...row, [field]: val };
      })
    );
  };

  const handleAddRow = () => {
    setDraftRows((prev) => [
      ...prev,
      {
        jobNo: '',
        panelName: '',
        qty: 1,
        projectName: job?.projectName || '',
        customerName: job?.clientName || '',
      },
    ]);
  };

  const handleDeleteRow = (idx) => {
    setDraftRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCancel = () => {
    setDraftRows(
      effectiveRows.map((r) => ({
        jobNo: String(r?.jobNo || ''),
        panelName: String(r?.panelName || ''),
        qty: Number.isFinite(Number(r?.qty)) ? Number(r.qty) : 0,
        projectName: String(r?.projectName || ''),
        customerName: String(r?.customerName || ''),
        ...(r?.details ? { details: r.details } : {}),
      }))
    );
    setError('');
    setIsEditing(false);
  };

  const handleSave = async () => {
    const targetId = job?.id ?? job?.externalId;
    if (!targetId) return;
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const cleaned = draftRows.map((r) => ({
        jobNo: String(r.jobNo || '').trim(),
        panelName: String(r.panelName || '').trim(),
        qty: Number.isFinite(Number(r.qty)) ? Number(r.qty) : 0,
        projectName: String(r.projectName || '').trim(),
        customerName: String(r.customerName || '').trim(),
        ...(r?.details ? { details: r.details } : {}),
      }));
      const nextMarketingFields = {
        ...(job?.fields?.marketing || {}),
        excelPanelSchedule: cleaned,
      };
      const res = await api.patch(`/jobs/${targetId}/field`, {
        department: 'marketing',
        field: 'excelPanelSchedule',
        value: cleaned,
      });
      if (onJobUpdated) {
        onJobUpdated(
          res.data?.job || {
            ...job,
            fields: { ...(job?.fields || {}), marketing: nextMarketingFields },
            allDepartmentsData: {
              ...(job?.allDepartmentsData || {}),
              marketing: {
                ...(job?.allDepartmentsData?.marketing || {}),
                excelPanelSchedule: cleaned,
              },
            },
          }
        );
      }
      setIsEditing(false);
      setSavedMsg('Details saved.');
      setTimeout(() => setSavedMsg(''), 2500);
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to save Marketing Details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="bg-[#C8102E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileSpreadsheet size={15} className="text-white shrink-0" />
          <h3 className="text-sm font-bold text-white truncate">
            Marketing Details
          </h3>
          {job?.projectName && (
            <span className="text-xs font-semibold text-white/90 truncate" title={`Project: ${job.projectName}`}>
              · Project: {job.projectName}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10.5px] font-bold tabular-nums shrink-0">
            {displayRows.length} rows · Total Qty: {totalQty}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {savedMsg && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
              <CheckCircle2 size={10} />
              <span>{savedMsg}</span>
            </span>
          )}
          {selectedRowIdx === null && canHandover &&
            (!isEditing ? (
              <>
                {selectedIndices.size > 0 && (
                  <button
                    type="button"
                    onClick={handleHandoverSelected}
                    disabled={handingOver}
                    className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {handingOver ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
                    <span>
                      {allSelected
                        ? `Handover All (${selectedIndices.size})`
                        : `Handover Selected (${selectedIndices.size})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="h-7 px-2.5 rounded-md bg-white text-[#C8102E] hover:bg-red-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Pencil size={11} />
                  <span>Edit</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={11} />
                  <span>Add Row</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={saving}
                  className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <X size={11} />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="h-7 px-2.5 rounded-md bg-white text-[#C8102E] hover:bg-red-50 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Save size={11} />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>
              </>
            ))}
        </div>
      </div>

      {error && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 font-medium">
          {error}
        </div>
      )}

      {selectedRowIdx !== null && effectiveRows[selectedRowIdx] ? (
        <MarketingRowDetailView
          job={job}
          row={effectiveRows[selectedRowIdx]}
          rowIndex={selectedRowIdx}
          allRows={effectiveRows}
          canEdit={canHandover && !filterToHandedOverOnly}
          onlyJobInfo={filterToHandedOverOnly}
          onBack={() => setSelectedRowIdx(null)}
          onJobUpdated={onJobUpdated}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[9.5px] leading-tight">
                {!isEditing && canHandover && (
                  <th className="py-2.5 px-2 w-9 text-center align-middle">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-3.5 h-3.5 rounded accent-[#C8102E] cursor-pointer"
                      aria-label="Select all rows"
                      title="Select All"
                    />
                  </th>
                )}
                <th className="py-2.5 px-2.5 w-9 text-center align-middle">#</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap align-middle w-[125px]">Job No.</th>
                <th className="py-2.5 px-2.5 align-middle min-w-[165px]">Name of Panel</th>
                <th className="py-2.5 px-2.5 text-center align-middle w-[58px]">Qty.</th>
                <th className="py-2.5 px-2.5 text-center align-middle w-[64px] whitespace-nowrap">Delay</th>
                <th className="py-2.5 px-2.5 align-middle w-[125px] whitespace-nowrap">Electrical Design</th>
                <th className="py-2.5 px-2.5 align-middle w-[150px] whitespace-nowrap">Handover Status</th>
                <th className="py-2.5 px-2.5 text-center align-middle w-[84px] whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={!isEditing && canHandover ? 9 : 8}
                    className="py-6 px-4 text-center text-xs text-slate-400"
                  >
                    {filterToHandedOverOnly
                      ? 'No panel rows have been handed over to Electrical Design yet.'
                      : 'No panel rows found.'}
                  </td>
                </tr>
              ) : pagedRows.map((row, sliceIdx) => {
                const displayIdx = pageOffset + sliceIdx;
                const idx = isEditing ? displayIdx : (visibleIndexedRows[displayIdx]?.originalIdx ?? displayIdx);
                const {
                  delayDays,
                  delayReason,
                  designEngineer,
                  handoverPill,
                } = computeMarketingRowStatus(row, job);
                const StatusIcon = handoverPill.Icon;

                return (
                  <tr
                    key={`${row.jobNo || 'row'}-${idx}`}
                    onClick={() => !isEditing && setSelectedRowIdx(idx)}
                    onDoubleClick={() => !isEditing && setSelectedRowIdx(idx)}
                    title={!isEditing ? 'Click or double-click to view full details' : undefined}
                    className={`transition-colors ${
                      selectedIndices.has(idx) && !isEditing
                        ? 'bg-red-50/60'
                        : !isEditing
                          ? 'hover:bg-red-50/40 cursor-pointer'
                          : 'hover:bg-slate-50/70'
                    }`}
                  >
                    {!isEditing && canHandover && (
                      <td
                        className="py-2.5 px-2 text-center align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={selectedIndices.has(idx)}
                          onChange={() => toggleRowSelect(idx)}
                          className="w-3.5 h-3.5 rounded accent-[#C8102E] cursor-pointer"
                          aria-label={`Select row ${idx + 1}`}
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-2.5 text-center text-slate-400 tabular-nums align-middle">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono font-bold text-[#C8102E] whitespace-nowrap align-middle">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.jobNo}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleFieldChange(idx, 'jobNo', e.target.value)}
                          className="w-full h-7 px-2 border border-slate-300 rounded text-xs font-mono text-slate-800 bg-white"
                        />
                      ) : (
                        row.jobNo || '—'
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-slate-800 align-middle">
                      {isEditing ? (
                        <input
                          type="text"
                          value={row.panelName}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleFieldChange(idx, 'panelName', e.target.value)}
                          className="w-full h-7 px-2 border border-slate-300 rounded text-xs text-slate-800 bg-white"
                        />
                      ) : (
                        <span className="line-clamp-2" title={row.panelName}>
                          {row.panelName || '—'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-center font-bold tabular-nums align-middle">
                      {isEditing ? (
                        <input
                          type="number"
                          min="0"
                          value={row.qty}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => handleFieldChange(idx, 'qty', e.target.value)}
                          className="w-14 h-7 px-1.5 border border-slate-300 rounded text-xs text-center text-slate-800 bg-white"
                        />
                      ) : (
                        <span className={Number(row.qty) === 0 ? 'text-amber-600' : 'text-slate-900'}>
                          {row.qty}
                        </span>
                      )}
                    </td>
                    <td
                      className="py-2.5 px-2.5 text-center whitespace-nowrap tabular-nums align-middle"
                      title={delayReason || undefined}
                    >
                      {delayDays > 0 ? (
                        <span className="font-bold text-[#C8102E]">{delayDays}d</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td
                      className="py-2.5 px-2.5 text-slate-700 font-medium truncate max-w-[140px] align-middle"
                      title={designEngineer || '—'}
                    >
                      {designEngineer ? (
                        <span className="font-semibold text-slate-800">{designEngineer}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 align-middle">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black max-w-[148px] truncate ${handoverPill.cls}`}
                        title={handoverPill.label}
                      >
                        <StatusIcon size={11} className="shrink-0" />
                        <span className="truncate">{handoverPill.label}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-center align-middle whitespace-nowrap">
                      <div className="inline-flex flex-nowrap items-center justify-center gap-1.5">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRowIdx(idx);
                            }}
                            title="View Details"
                            aria-label="View Details"
                            className="w-7 h-7 rounded-md bg-red-50 hover:bg-[#C8102E] text-[#C8102E] hover:text-white border border-[#C8102E]/20 hover:border-[#C8102E] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Eye size={13} />
                          </button>
                        )}
                        {isEditing && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRow(idx);
                            }}
                            title="Delete row"
                            aria-label="Delete row"
                            className="w-7 h-7 rounded-md bg-slate-50 hover:bg-[#C8102E] text-slate-600 hover:text-white border border-slate-200 hover:border-[#C8102E] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t border-slate-200 font-bold text-slate-800">
                <td colSpan={isEditing ? 3 : 4} className="py-2 px-2.5 text-right text-[11px] uppercase tracking-wide">
                  Total Qty
                </td>
                <td className="py-2 px-2.5 text-center text-[#C8102E] tabular-nums">
                  {totalQty}
                </td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
          {!isEditing && displayRows.length > PAGE_SIZE && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              {!viewAll ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Prev
                  </button>
                  <span className="font-medium tabular-nums">
                    Page {safePage} of {totalPages} ({displayRows.length} rows)
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-7 px-2.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              ) : (
                <span className="font-medium">Showing all {displayRows.length} rows</span>
              )}
              <button
                type="button"
                onClick={() => setViewAll((prev) => !prev)}
                className="h-7 px-3 rounded-md border border-[#C8102E]/30 bg-white hover:bg-red-50 text-[#C8102E] text-[11px] font-bold cursor-pointer"
              >
                {viewAll ? 'Paginate (7/page)' : `View All (${displayRows.length})`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
