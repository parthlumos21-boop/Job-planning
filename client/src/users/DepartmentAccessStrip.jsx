import { useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import {
  CORE_DEPT_WORKFLOW,
  ROLE_PLAIN_SCREENS,
  matchDeptWorkflowKey,
} from './departmentWorkflowConfig';

export default function DepartmentAccessStrip() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  const isAdmin = isAdminUser(user);
  const roleKey = String(user.role || 'user').toLowerCase();
  const userDepts = Array.isArray(user.departments) ? user.departments : [];
  const matchedKeys = new Set(userDepts.map((d) => matchDeptWorkflowKey(d)));
  const screens = ROLE_PLAIN_SCREENS[roleKey] || ROLE_PLAIN_SCREENS.user;

  const handleStepClick = (deptKey) => {
    if (isAdmin) {
      navigate(`/admin/dashboard?department=${deptKey}`);
    } else {
      navigate('/my-tasks');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 mb-4">
      {/* Your Department & Access Card */}
      <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-[#C8102E] shrink-0">
              <ShieldCheck size={16} />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Your Department &amp; Access
              </div>
              <div className="text-sm font-bold text-slate-900">
                {user.name || user.username}
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase text-slate-700">
            {roleKey}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {screens.map((s) => (
            <span
              key={s}
              className="px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-semibold text-slate-600"
            >
              {s}
            </span>
          ))}
        </div>
      </div>

      {/* How Departments Work Together Strip */}
      <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 flex flex-col justify-between gap-2">
        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
          How Departments Work Together
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {CORE_DEPT_WORKFLOW.map((step, idx) => {
            const isMine = matchedKeys.has(step.key);
            return (
              <div key={step.key} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStepClick(step.key)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-all ${
                    isMine
                      ? `${step.accent.card} ${step.accent.text} ring-2 ${step.accent.ring}`
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {step.label}
                  {isMine && <span className="ml-1 text-[9px] font-extrabold uppercase">(You)</span>}
                </button>
                {idx < CORE_DEPT_WORKFLOW.length - 1 && (
                  <ArrowRight size={13} className="text-slate-400 shrink-0" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
