import React, { useMemo } from 'react';
import { DEPARTMENT_PROGRESS } from '../../jobProgress';
import { CORE_SPEC_GROUPS } from './jobDetailConfig';
import RegisterFieldEditor from './RegisterFieldEditor';

export default function CoreCommercialSpecs({
  job,
  canEdit,
  onJobUpdated,
  requiredFields = []
}) {
  const marketingFieldsMap = useMemo(() => {
    const mkt = DEPARTMENT_PROGRESS.find(d => d.key === 'marketing');
    const map = new Map();
    (mkt?.fields || []).forEach(f => {
      map.set(f[0], { field: f[0], label: f[1] || f[0] });
    });
    return map;
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Core Job &amp; Commercial Specifications
          </h3>
          <p className="text-[11px] text-slate-500">
            {canEdit
              ? 'Editable by Marketing & System Admin'
              : 'Read-only view for non-Marketing departments'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {CORE_SPEC_GROUPS.map(group => {
          const groupFields = group.fieldKeys
            .map(k => marketingFieldsMap.get(k))
            .filter(Boolean);

          return (
            <RegisterFieldEditor
              key={group.key}
              job={job}
              department="marketing"
              registerName={group.title}
              fields={groupFields}
              canEdit={canEdit}
              onJobUpdated={onJobUpdated}
              requiredFields={requiredFields}
            />
          );
        })}
      </div>
    </div>
  );
}
