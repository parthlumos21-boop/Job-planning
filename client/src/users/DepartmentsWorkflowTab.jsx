import { ArrowRight, Check, Minus, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { CORE_DEPT_WORKFLOW, ROLE_PERMISSION_MATRIX, matchDeptWorkflowKey } from './departmentWorkflowConfig';

export default function DepartmentsWorkflowTab({
  usersList = [],
  onFilterByDept,
  onAddUserForDept,
}) {
  const countUsersForStep = (step) =>
    usersList.filter((u) => {
      const depts = Array.isArray(u.departments) ? u.departments : [];
      return depts.some((d) => matchDeptWorkflowKey(d) === step.key);
    }).length;

  return (
    <div className="space-y-4">
      {/* 3-Step Access Model Banner */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={17} className="text-[#C8102E]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">How Access Works (3 Simple Steps)</h2>
              <p className="text-[11px] text-slate-500">
                1. Department groups teams • 2. Role controls menus &amp; actions • 3. Overrides handle individual exceptions
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 uppercase">
            Overseen by Administration
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-lg bg-blue-50/60 border border-blue-200 p-3">
            <div className="font-bold text-blue-800">Step 1 — Department</div>
            <p className="text-slate-600 mt-0.5 leading-snug">
              Assign each person to Procurement, Production, QC, or Dispatch based on their daily work.
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 p-3">
            <div className="font-bold text-emerald-800">Step 2 — Role</div>
            <p className="text-slate-600 mt-0.5 leading-snug">
              Choose <strong>User</strong>, <strong>Executive</strong>, or <strong>Admin</strong> to control which screens and actions they can perform.
            </p>
          </div>
          <div className="rounded-lg bg-amber-50/60 border border-amber-200 p-3">
            <div className="font-bold text-amber-800">Step 3 — Overrides</div>
            <p className="text-slate-600 mt-0.5 leading-snug">
              Record special warehouse, screen, or approval exceptions right inside the Add / Edit User dialog.
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Handover Flow */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-[#C8102E]" />
          <h3 className="text-sm font-bold text-slate-900">
            Department Handover Flow: Procurement → Production → QC → Dispatch
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {CORE_DEPT_WORKFLOW.map((step, idx) => {
            const count = countUsersForStep(step);
            return (
              <div
                key={step.key}
                className={`relative rounded-xl border p-3.5 flex flex-col justify-between gap-3 ${step.accent.card}`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${step.accent.badge}`}>
                      Step {step.step}
                    </span>
                    <button
                      type="button"
                      onClick={() => onFilterByDept?.(step.key)}
                      className="text-[11px] font-bold text-slate-700 hover:underline cursor-pointer"
                    >
                      {count} active user{count === 1 ? '' : 's'}
                    </button>
                  </div>

                  <div>
                    <h4 className={`text-sm font-extrabold ${step.accent.text}`}>{step.label}</h4>
                    <p className="text-[11px] font-semibold text-slate-600">{step.tagline}</p>
                  </div>

                  <p className="text-[11px] text-slate-700 leading-relaxed">{step.dailyWork}</p>

                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Main Screens</div>
                    <div className="flex flex-wrap gap-1">
                      {step.mainScreens.map((scr) => (
                        <span
                          key={scr}
                          className="px-1.5 py-0.5 rounded bg-white/90 border border-slate-200 text-[10px] font-semibold text-slate-700"
                        >
                          {scr}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600">
                    Hands off <ArrowRight size={11} /> {step.handoffTo}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddUserForDept?.(step.key)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-[10px] font-bold text-slate-800 cursor-pointer shrink-0"
                  >
                    <UserPlus size={11} /> Add User
                  </button>
                </div>

                {idx < CORE_DEPT_WORKFLOW.length - 1 && (
                  <ArrowRight
                    size={16}
                    className="hidden xl:block absolute -right-2.5 top-1/2 -translate-y-1/2 text-slate-400 bg-white rounded-full p-0.5 border border-slate-200 z-10"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Role Permission Matrix */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Who Can Do What (Role Permission Matrix)</h3>
          <p className="text-[11px] text-slate-500">Side-by-side comparison of plain-English permissions by role</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">Screen / Action</th>
                <th className="py-2.5 px-3 text-center">User</th>
                <th className="py-2.5 px-3 text-center">Executive</th>
                <th className="py-2.5 px-3 text-center">Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ROLE_PERMISSION_MATRIX.map((row) => (
                <tr key={row.capability} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-800">{row.capability}</td>
                  {['user', 'executive', 'admin'].map((roleKey) => (
                    <td key={roleKey} className="py-2.5 px-3 text-center">
                      {row[roleKey] ? (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                          <Check size={13} strokeWidth={2.5} />
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-50 border border-slate-200 text-slate-300">
                          <Minus size={13} />
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
