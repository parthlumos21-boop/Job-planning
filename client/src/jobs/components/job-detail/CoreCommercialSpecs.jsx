import React, { useMemo } from 'react';
import { DEPARTMENT_PROGRESS } from '../../jobProgress';
import { CORE_SPEC_GROUPS } from './jobDetailConfig';
import RegisterFieldEditor from './RegisterFieldEditor';

export default function CoreCommercialSpecs({
  job,
  canEdit,
  onJobUpdated,
  requiredFields = [],
  editAll = false
}) {
  const marketingFieldsMap = useMemo(() => {
    const mkt = DEPARTMENT_PROGRESS.find((d) => d.key === 'marketing');
    const map = new Map();
    (mkt?.fields || []).forEach((f) => {
      map.set(f[0], { field: f[0], label: f[1] || f[0] });
    });
    return map;
  }, []);

  return (
    <div className="space-y-2.5">
      {CORE_SPEC_GROUPS.map((group) => {
        const groupFields = group.fieldKeys
          .map((k) => marketingFieldsMap.get(k))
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
            editAll={editAll}
          />
        );
      })}
    </div>
  );
}
