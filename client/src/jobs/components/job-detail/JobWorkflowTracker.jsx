import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, CircleDot, Circle, ArrowRight, Loader2 } from 'lucide-react';
import api from '../../../services/api';
import { TRACKED_DEPARTMENTS } from '../../../config/workflowConfig';
import { DEPARTMENT_PROGRESS } from '../../jobProgress';
import { WORKSPACE_DEPARTMENT_LABELS, getDeptFieldValue } from './jobDetailConfig';
import { isMarketingUser } from '../../../config/marketingFormConfig';

const PIPELINE_STEPS = [
  { key: 'incoming', label: 'Incoming Job', statusText: 'Incoming Job' },
  { key: 'verify', label: 'Verify Job', statusText: 'Verify Job' },
  { key: 'completed', label: 'Completed & Handover', statusText: 'Completed' }
];

function normalizeDeptKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elect') || (s.includes('design') && !s.includes('mech'))) return 'design';
  if (s.includes('purch') || s.includes('proc')) return 'purchase';
  if (s.includes('disp')) return 'dispatch';
  if (s.includes('prod') || s.includes('qc')) return 'production';
  if (s.includes('market')) return 'marketing';
  return s;
}

function getDepartmentLabel(deptKey) {
  const fromConfig = TRACKED_DEPARTMENTS.find((d) => d.key === deptKey);
  if (fromConfig) return fromConfig.label;
  return WORKSPACE_DEPARTMENT_LABELS[deptKey] || deptKey || 'Department';
}

export default function JobWorkflowTracker({
  currentStage: _currentStage,
  job,
  activeDepartment = null,
  isAdmin = false,
  user,
  onJobUpdated,
  onOpenHandover,
  missingMarketingFields = []
}) {
  const [searchParams] = useSearchParams();
  const [updatingStage, setUpdatingStage] = useState(false);

  const activeDeptKey = useMemo(() => {
    const propDept = normalizeDeptKey(activeDepartment);
    if (propDept) return propDept;
    const paramDept = normalizeDeptKey(searchParams.get('department'));
    if (paramDept) return paramDept;
    if (!isAdmin) {
      const userDept = normalizeDeptKey((user?.departments || [])[0]);
      if (userDept) return userDept;
    }
    const jobDept = normalizeDeptKey(job?.currentDepartment);
    return jobDept || 'marketing';
  }, [activeDepartment, searchParams, isAdmin, user?.departments, job?.currentDepartment]);

  const activeDeptLabel = getDepartmentLabel(activeDeptKey);

  const canAdvancePipeline = useMemo(() => {
    if (isAdmin) return true;
    if (activeDeptKey === 'marketing' && isMarketingUser(user)) return true;
    const userDepts = (user?.departments || []).map((d) => normalizeDeptKey(d));
    if (userDepts.includes(activeDeptKey)) return true;
    if (activeDeptKey === 'dispatch' && userDepts.includes('production')) return true;
    return false;
  }, [isAdmin, user, activeDeptKey]);

  const fieldStats = useMemo(() => {
    const deptMeta = DEPARTMENT_PROGRESS.find((d) => d.key === activeDeptKey);
    const total = deptMeta?.fields?.length || 0;
    const filled = (deptMeta?.fields || []).filter(
      (f) => String(getDeptFieldValue(job, activeDeptKey, f[0]) || '').trim() !== ''
    ).length;
    return { filled, total };
  }, [job, activeDeptKey]);

  const assignedEngg = useMemo(() => {
    const list = job?.engineers?.[activeDeptKey];
    if (Array.isArray(list) && list.filter(Boolean).length > 0) {
      return list.filter(Boolean).join(', ');
    }
    if (activeDeptKey === 'marketing' && job?.responsibleEnggName) {
      return job.responsibleEnggName;
    }
    return 'Unassigned';
  }, [job, activeDeptKey]);

  const hasMissingRequired = missingMarketingFields.length > 0;
  const isClarification =
    String(job?.currentStage || '').toUpperCase() === 'NEEDS_CLARIFICATION' ||
    String(job?.handoverStatus || '').toUpperCase() === 'RETURNED';

  const { activeStepIndex, allDone } = useMemo(() => {
    const currentDeptKey = normalizeDeptKey(job?.currentDepartment);
    const deptStatus = String(job?.departmentStatus?.[activeDeptKey] || '').trim().toLowerCase();
    const hasHistoryArray = Array.isArray(job?.handoverHistory);
    const handoverHistory = hasHistoryArray ? job.handoverHistory : [];
    const hasForwardHistory = handoverHistory.some((h) => {
      const senderDept = normalizeDeptKey(h?.senderDepartment || h?.fromDepartment);
      const hType = String(h?.handoverType || 'FORWARD').trim().toUpperCase();
      const hStatus = String(h?.status || '').trim().toUpperCase();
      return (
        senderDept === activeDeptKey &&
        !['CLARIFICATION', 'RETURN', 'RETURNED'].includes(hType) &&
        !['RETURNED', 'REJECTED', 'CLARIFICATION', 'CANCELLED'].includes(hStatus)
      );
    });
    const handoverConfirmedVal = getDeptFieldValue(job, activeDeptKey, 'handoverConfirmed');
    const isHandoverConfirmed = hasHistoryArray
      ? (job?.handoverConfirmedDepartments?.[activeDeptKey] === true || hasForwardHistory)
      : (
          deptStatus === 'completed' ||
          job?.handoverConfirmedDepartments?.[activeDeptKey] === true ||
          handoverConfirmedVal === true ||
          handoverConfirmedVal === 'true'
        );

    // A job still sitting in activeDeptKey without departmentStatus[activeDeptKey] === 'completed' is not completed yet
    const blockedByCurrentDept = currentDeptKey === activeDeptKey && deptStatus !== 'completed';

    if (!hasMissingRequired && !isClarification && !blockedByCurrentDept && (deptStatus === 'completed' || isHandoverConfirmed)) {
      return { activeStepIndex: 2, allDone: true };
    }
    return { activeStepIndex: 1, allDone: false };
  }, [job, activeDeptKey, hasMissingRequired, isClarification]);

  const statusBadgeText = allDone ? 'Completed' : 'Verify Job';

  const handleAdvanceStep = async () => {
    if (!job || allDone || updatingStage) return;

    if (activeStepIndex === 1) {
      if (onOpenHandover) onOpenHandover();
      return;
    }

    const nextStageVal = 'verify';
    const resolvedId = job.externalId || job.external_id || job.id || job._id;

    try {
      setUpdatingStage(true);
      if (onJobUpdated) {
        onJobUpdated(resolvedId, activeDeptKey, 'pipelineStage', nextStageVal);
      }
      await api.patch(`/jobs/${resolvedId}/field`, {
        department: activeDeptKey,
        field: 'pipelineStage',
        value: nextStageVal
      });
    } catch (err) {
      console.error('Failed to update pipeline stage:', err);
      alert(err.response?.data?.detail || 'Failed to update department stage.');
    } finally {
      setUpdatingStage(false);
    }
  };

  const nextButtonLabel = activeStepIndex === 0 ? 'Verify Job' : 'Complete & Handover';

  return (
    <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3.5">
      {/* Header Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-4 rounded-full bg-[#C8102E] shrink-0" />
          <h3 className="font-bold text-slate-900 truncate">
            {activeDeptLabel} Workflow Pipeline
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`px-2 py-0.5 rounded-full font-bold border ${
              allDone
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-[#F8FAFC] text-[#C8102E] border-[#C8102E]/20'
            }`}
          >
            Status: {statusBadgeText}
          </span>
          {fieldStats.total > 0 && (
            <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200">
              Filled: {fieldStats.filled}/{fieldStats.total}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 truncate max-w-[180px]" title={assignedEngg}>
            Engg: {assignedEngg}
          </span>
          {missingMarketingFields.length > 0 && (
            <span
              className="px-2.5 py-0.5 rounded-full font-bold bg-rose-50 text-rose-700 border border-rose-200 max-w-full whitespace-normal break-words"
              title={`Missing: ${missingMarketingFields.join(', ')}`}
            >
              {missingMarketingFields.length} Required Missing:{' '}
              {missingMarketingFields.slice(0, 2).join(', ')}
              {missingMarketingFields.length > 2 ? ` +${missingMarketingFields.length - 2} more` : ''}
            </span>
          )}
          {canAdvancePipeline && !allDone && (
            <button
              type="button"
              onClick={handleAdvanceStep}
              disabled={updatingStage}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {updatingStage ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <>
                  <span>{nextButtonLabel}</span>
                  <ArrowRight size={11} />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Desktop Connected Line Pipeline (md+) */}
      <div className="hidden md:flex items-start justify-between relative pt-1">
        {PIPELINE_STEPS.map((step, idx) => {
          const isCompleted = allDone || idx < activeStepIndex;
          const isWorking = !allDone && idx === activeStepIndex;
          const isLast = idx === PIPELINE_STEPS.length - 1;

          return (
            <div key={step.key} className="flex-1 flex flex-col items-center relative min-w-0">
              {/* Connecting Line to Next Node */}
              {!isLast && (
                <div
                  className={`absolute top-4 left-1/2 w-full h-0.5 ${
                    isCompleted ? 'bg-emerald-500' : 'bg-slate-200'
                  }`}
                  aria-hidden="true"
                />
              )}

              {/* Circular Stage Node */}
              <div
                className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all ${
                  isCompleted
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : isWorking
                    ? 'bg-[#C8102E] border-[#C8102E] text-white ring-4 ring-[#C8102E]/15'
                    : 'bg-white border-slate-300 text-slate-400'
                }`}
              >
                {isCompleted ? (
                  <Check size={14} strokeWidth={2.5} />
                ) : isWorking ? (
                  <CircleDot size={14} strokeWidth={2.5} />
                ) : (
                  <Circle size={12} strokeWidth={2} />
                )}
              </div>

              {/* Labels */}
              <span
                className={`mt-2 text-xs font-bold text-center px-1 ${
                  isCompleted
                    ? 'text-emerald-700'
                    : isWorking
                    ? 'text-[#C8102E]'
                    : 'text-slate-500'
                }`}
              >
                {step.label}
              </span>
              <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                {isCompleted ? 'Done' : isWorking ? 'Working' : 'Pending'}
              </span>
            </div>
          );
        })}
      </div>

      {/* Phone & Tablet Compact Grid (< md) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 md:hidden">
        {PIPELINE_STEPS.map((step, idx) => {
          const isCompleted = allDone || idx < activeStepIndex;
          const isWorking = !allDone && idx === activeStepIndex;

          return (
            <div
              key={step.key}
              className={`rounded-lg border p-2.5 flex items-center gap-2 ${
                isCompleted
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                  : isWorking
                  ? 'bg-[#F8FAFC] border-[#C8102E] text-[#C8102E]'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                  isCompleted
                    ? 'bg-emerald-600 text-white'
                    : isWorking
                    ? 'bg-[#C8102E] text-white'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                {isCompleted ? <Check size={12} /> : isWorking ? <CircleDot size={12} /> : <Circle size={10} />}
              </span>
              <div className="min-w-0">
                <span className="text-[11px] font-bold block truncate">{step.label}</span>
                <span className="text-[10px] opacity-80 block">
                  {isCompleted ? 'Done' : isWorking ? 'Working' : 'Pending'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
