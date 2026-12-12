import React, { useState, useMemo, useEffect } from 'react';
import { DEPARTMENT_PROGRESS } from '../../jobProgress';
import {
  WORKSPACE_DEPARTMENT_LABELS,
  getDepartmentRegisters,
  getDeptFieldValue
} from './jobDetailConfig';
import RegisterFieldEditor from './RegisterFieldEditor';

export default function DepartmentRegisterWorkspace({
  job,
  user,
  isAdmin,
  onJobUpdated
}) {
  const userDepts = (user?.departments || []).map(d => String(d).toLowerCase());

  const authorizedDepartments = useMemo(() => {
    const deptKeys = ['design', 'mechanical', 'purchase', 'production', 'dispatch'];
    return deptKeys
      .filter(key => {
        if (isAdmin) return true;
        if (userDepts.includes(key)) return true;
        if (key === 'dispatch' && (userDepts.includes('production') || userDepts.includes('qc'))) {
          return true;
        }
        return false;
      })
      .map(key => {
        const deptMeta = DEPARTMENT_PROGRESS.find(d => d.key === key);
        const registers = getDepartmentRegisters(key);
        const totalFields = deptMeta?.fields?.length || 0;
        const filledFields = (deptMeta?.fields || []).filter(
          f => String(getDeptFieldValue(job, key, f[0]) || '').trim() !== ''
        ).length;

        return {
          key,
          name: WORKSPACE_DEPARTMENT_LABELS[key] || deptMeta?.name || key,
          registers,
          totalRegisters: registers.length,
          filledFields,
          pendingFields: Math.max(0, totalFields - filledFields),
          totalFields
        };
      });
  }, [isAdmin, userDepts, job]);

  const [selectedDeptKey, setSelectedDeptKey] = useState(
    () => authorizedDepartments[0]?.key || 'design'
  );
  const [selectedRegisterKey, setSelectedRegisterKey] = useState('');

  const activeDept = useMemo(
    () => authorizedDepartments.find(d => d.key === selectedDeptKey) || authorizedDepartments[0] || null,
    [authorizedDepartments, selectedDeptKey]
  );

  // Ensure selectedRegisterKey always points to a valid register in activeDept
  useEffect(() => {
    if (!activeDept) return;
    const exists = activeDept.registers.some(r => r.key === selectedRegisterKey);
    if (!exists && activeDept.registers.length > 0) {
      setSelectedRegisterKey(activeDept.registers[0].key);
    }
  }, [activeDept, selectedRegisterKey]);

  const activeRegister = useMemo(() => {
    if (!activeDept) return null;
    return activeDept.registers.find(r => r.key === selectedRegisterKey) || activeDept.registers[0] || null;
  }, [activeDept, selectedRegisterKey]);

  const canEditActiveDept = useMemo(() => {
    if (!activeDept) return false;
    if (isAdmin) return true;
    if (userDepts.includes(activeDept.key)) return true;
    if (activeDept.key === 'dispatch' && (userDepts.includes('production') || userDepts.includes('qc'))) {
      return true;
    }
    return false;
  }, [activeDept, isAdmin, userDepts]);

  if (authorizedDepartments.length === 0) {
    return (
      <div className="p-6 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-200">
        No departmental planning registers are assigned to your account.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Engineering &amp; Operational Planning Workspace
        </h3>
        <p className="text-[11px] text-slate-500">
          Select a department and register to view or update planning records.
        </p>
      </div>

      {/* 1. Department Selector Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {authorizedDepartments.map(dept => {
          const isSelected = activeDept?.key === dept.key;
          return (
            <button
              key={dept.key}
              type="button"
              onClick={() => setSelectedDeptKey(dept.key)}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#C8102E] text-white border-[#C8102E]'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold truncate" title={dept.name}>
                {dept.name}
              </div>
              <div
                className={`text-[10px] mt-1 flex items-center justify-between gap-1 ${
                  isSelected ? 'text-blue-100' : 'text-slate-500'
                }`}
              >
                <span>{dept.totalRegisters} Reg{dept.totalRegisters !== 1 ? 's' : ''}</span>
                <span>
                  {dept.filledFields}/{dept.totalFields}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 2. Register Navigation + Active Register Table/Form */}
      {activeDept && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Register List (Scrollable chips on mobile, compact list on desktop) */}
          <div className="lg:col-span-4 bg-slate-50/70 rounded-xl border border-slate-200 p-2.5 space-y-1.5">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
              <span>{activeDept.name} Registers</span>
              <span>Pending: {activeDept.pendingFields}</span>
            </div>

            <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0">
              {activeDept.registers.map(reg => {
                const isRegActive = activeRegister?.key === reg.key;
                const filled = reg.fields.filter(
                  f => String(getDeptFieldValue(job, activeDept.key, f.field) || '').trim() !== ''
                ).length;

                return (
                  <button
                    key={reg.key}
                    type="button"
                    onClick={() => setSelectedRegisterKey(reg.key)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold text-left transition-colors flex items-center justify-between gap-2 shrink-0 lg:w-full cursor-pointer ${
                      isRegActive
                        ? 'bg-white text-[#C8102E] border border-[#C8102E]/30 shadow-2xs'
                        : 'text-slate-700 hover:bg-white/80 border border-transparent'
                    }`}
                  >
                    <span className="truncate">{reg.name}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold shrink-0 ${
                        filled === reg.fields.length && reg.fields.length > 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {filled}/{reg.fields.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Selected Register Fields */}
          <div className="lg:col-span-8 min-w-0">
            {activeRegister && (
              <RegisterFieldEditor
                job={job}
                department={activeDept.key}
                registerName={activeRegister.name}
                fields={activeRegister.fields}
                canEdit={canEditActiveDept}
                onJobUpdated={onJobUpdated}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
