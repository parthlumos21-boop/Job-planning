import React from 'react';
import { STAGE_STEPS } from './jobDetailConfig';

const FIRST_ARROW_CLIP =
  'polygon(0% 0%, calc(100% - 14px) 0%, 100% 50%, calc(100% - 14px) 100%, 0% 100%)';

const NEXT_ARROW_CLIP =
  'polygon(0% 0%, calc(100% - 14px) 0%, 100% 50%, calc(100% - 14px) 100%, 0% 100%, 14px 50%)';

export default function JobWorkflowTracker({ currentStage }) {
  const stepOrder = STAGE_STEPS.findIndex(s => s.key === currentStage);

  return (
    <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-200 shadow-2xs">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 lg:flex lg:flex-row lg:items-center lg:gap-0">
        {STAGE_STEPS.map((st, idx) => {
          const isCurrent = st.key === currentStage;
          const isCompleted = !isCurrent && stepOrder !== -1 && idx < stepOrder;

          const colorStyle = isCurrent
            ? { backgroundColor: '#3ea9c4', color: '#ffffff' }
            : isCompleted
            ? { backgroundColor: '#d1fae5', color: '#065f46' }
            : { backgroundColor: '#e5e7eb', color: '#374151' };

          const clipPath = idx === 0 ? FIRST_ARROW_CLIP : NEXT_ARROW_CLIP;

          return (
            <div
              key={st.key}
              className={`lg:flex-1 min-w-0 bg-white p-[2px] ${
                idx > 0 ? 'lg:-ml-3' : ''
              }`}
              style={{ clipPath, zIndex: STAGE_STEPS.length - idx }}
              title={st.label}
            >
              <div
                className="h-10 lg:h-11 w-full flex items-center justify-center px-4 lg:px-5 text-center text-[11px] sm:text-xs font-semibold leading-tight select-none"
                style={{ ...colorStyle, clipPath }}
              >
                <span className="truncate">{st.label}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
