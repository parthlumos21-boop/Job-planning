import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import ProductionWarehouseOverview from '../dashboard/components/ProductionWarehouseOverview';

export default function WarehousePage() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    let active = true;
    api.get('/jobs')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.data) ? res.data : (res.data?.jobs || []);
        setJobs(list);
      })
      .catch(() => {
        if (active) setJobs([]);
      });
    return () => { active = false; };
  }, []);

  const productionJobs = useMemo(() => {
    return jobs.filter((j) => {
      const cur = String(j?.currentDepartment || j?.targetDepartment || '').toLowerCase();
      const dsProd = String(j?.departmentStatus?.production || '').toLowerCase();
      const dsQc = String(j?.departmentStatus?.qc || '').toLowerCase();
      return (
        cur.includes('prod') ||
        cur.includes('qc') ||
        cur.includes('disp') ||
        dsProd === 'in_progress' ||
        dsProd === 'completed' ||
        dsQc === 'in_progress' ||
        dsQc === 'completed'
      );
    });
  }, [jobs]);

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center gap-2.5">
        <span className="w-1.5 h-6 rounded-full bg-[#C8102E] shrink-0" />
        <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
          Warehouse &amp; Materials
        </h1>
      </div>
      <ProductionWarehouseOverview
        jobs={productionJobs}
        onOpenJob={(j) => navigate(`/admin/jobs/${j.id}?department=production`)}
      />
    </div>
  );
}
