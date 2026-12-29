import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  CheckCircle2,
  AlertTriangle,
  Warehouse,
  Calendar,
  Bell,
  ListChecks,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import { warehouseApi } from '../services/warehouseApi';
import { materialManagementApi } from '../services/materialManagementApi';
import ImportWorkflowStepper from '../components/material-management/ImportWorkflowStepper';
import BomImportReservationPanel from '../components/material-management/BomImportReservationPanel';
import ReservationSummaryTable from '../components/material-management/ReservationSummaryTable';
import WarehouseStockOverviewCard from '../components/material-management/WarehouseStockOverviewCard';
import RecentActivitiesCard from '../components/material-management/RecentActivitiesCard';
import QuickActionsCard from '../components/material-management/QuickActionsCard';

export default function MaterialManagementPage() {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const navigate = useNavigate();

  const [dashboard, setDashboard] = useState({
    kpis: {
      totalMaterials: 0,
      totalReserved: 0,
      materialShortage: 0,
      shortageItemCount: 0,
      totalWarehouses: 0,
    },
    warehouseOverview: [],
    recentActivities: [],
  });
  const [reservations, setReservations] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [jobs, setJobs] = useState([]);

  const [jobNumber, setJobNumber] = useState('');
  const [panelType, setPanelType] = useState('PCC Panel');
  const [warehouseId, setWarehouseId] = useState('');
  const [activeStep, setActiveStep] = useState(1);
  const [nowStr, setNowStr] = useState(() =>
    new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  );

  useEffect(() => {
    const id = setInterval(() => {
      setNowStr(
        new Date().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      );
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const loadAll = useCallback(async () => {
    const [dashRes, resList, whList, jobList] = await Promise.allSettled([
      materialManagementApi.getDashboard('ALL'),
      materialManagementApi.getReservations({ status: 'ALL' }),
      warehouseApi.getLocations(),
      warehouseApi.lookupJobs(''),
    ]);
    if (dashRes.status === 'fulfilled' && dashRes.value) setDashboard(dashRes.value);
    if (resList.status === 'fulfilled' && Array.isArray(resList.value)) setReservations(resList.value);
    if (whList.status === 'fulfilled' && Array.isArray(whList.value)) {
      setWarehouses(whList.value);
      setWarehouseId((prev) => prev || (whList.value[0]?.id ? String(whList.value[0].id) : ''));
    }
    if (jobList.status === 'fulfilled' && Array.isArray(jobList.value)) setJobs(jobList.value);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const kpis = dashboard.kpis || {};
  const whCodesSub =
    (dashboard.warehouseOverview || []).length > 0
      ? (dashboard.warehouseOverview || [])
          .slice(0, 2)
          .map((w) => w.warehouseCode || w.warehouseName)
          .join(' & ')
      : 'Across locations';

  const kpiCards = [
    {
      label: 'Total Materials',
      value: (kpis.totalMaterials || 0).toLocaleString(),
      sub: 'Across All Warehouses',
      icon: Box,
      cardCls: 'bg-blue-50/70 border-blue-200',
      iconCls: 'text-blue-600',
      valCls: 'text-blue-700',
    },
    {
      label: 'Reserved',
      value: (kpis.totalReserved || 0).toLocaleString(),
      sub: 'For Current Jobs',
      icon: CheckCircle2,
      cardCls: 'bg-emerald-50/70 border-emerald-200',
      iconCls: 'text-emerald-600',
      valCls: 'text-emerald-700',
    },
    {
      label: 'Shortage',
      value: (kpis.materialShortage || 0).toLocaleString(),
      sub: 'Need Purchase',
      icon: AlertTriangle,
      cardCls: 'bg-amber-50/80 border-amber-200',
      iconCls: 'text-amber-500',
      valCls: 'text-amber-600',
    },
    {
      label: 'Warehouses',
      value: (kpis.totalWarehouses || 0).toLocaleString(),
      sub: whCodesSub,
      icon: Warehouse,
      cardCls: 'bg-violet-50/70 border-violet-200',
      iconCls: 'text-violet-600',
      valCls: 'text-violet-700',
    },
  ];

  return (
    <div className="space-y-3.5">
      {/* Top Title & Status Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
            <ListChecks size={17} />
          </div>
          <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
            Swati Switchgears — Automatic Material Import &amp; Reservation
          </h1>
        </div>

        <div className="flex items-center gap-2.5 text-xs shrink-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Live
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 font-medium">
            <Calendar size={13} /> {nowStr}
          </span>
          <button
            type="button"
            onClick={() => navigate('/admin/warehouse?tab=overview')}
            title="Pending Shortages"
            className="relative p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
          >
            <Bell size={16} />
            {(kpis.shortageItemCount || 0) > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#C8102E] text-white text-[9px] font-bold flex items-center justify-center">
                {kpis.shortageItemCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Row 1 — 4 Pastel-Tinted KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`rounded-xl border shadow-2xs px-4 py-3 flex items-center gap-3.5 ${c.cardCls}`}
            >
              <Icon size={34} strokeWidth={2} className={`shrink-0 ${c.iconCls}`} />
              <div className="min-w-0">
                <div className={`text-2xl font-extrabold leading-none tabular-nums ${c.valCls}`}>
                  {c.value}
                </div>
                <div className="text-xs font-bold text-slate-900 mt-1">{c.label}</div>
                <div className="text-[10px] text-slate-500 truncate">{c.sub}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Row 2 — 5-Step Horizontal Workflow Stepper */}
      <ImportWorkflowStepper activeStep={activeStep} />

      {/* Row 3 — 50/50 Split: Import Excel | Reservation Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-6 min-w-0">
          <BomImportReservationPanel
            jobNumber={jobNumber}
            panelType={panelType}
            warehouseId={warehouseId}
            isAdmin={isAdmin}
            onStepChange={setActiveStep}
            onSuccess={loadAll}
          />
        </div>
        <div className="lg:col-span-6 min-w-0">
          <ReservationSummaryTable
            rows={reservations}
            jobs={jobs}
            warehouses={warehouses}
            jobNumber={jobNumber}
            onJobChange={setJobNumber}
            panelType={panelType}
            onPanelTypeChange={setPanelType}
            warehouseId={warehouseId}
            onWarehouseChange={setWarehouseId}
            pendingPurchaseCount={kpis.shortageItemCount || 0}
            isAdmin={isAdmin}
            onChanged={loadAll}
          />
        </div>
      </div>

      {/* Row 4 — 3-Column Bottom Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div className="min-w-0">
          <WarehouseStockOverviewCard
            rows={dashboard.warehouseOverview || []}
            onViewDetails={() => navigate('/admin/warehouse?tab=overview')}
          />
        </div>
        <div className="min-w-0">
          <RecentActivitiesCard activities={dashboard.recentActivities || []} />
        </div>
        <div className="min-w-0">
          <QuickActionsCard
            onImportExcel={() => {
              document.getElementById('bom-import-section')?.scrollIntoView({ behavior: 'smooth' });
              document.getElementById('bom-file-input')?.click();
            }}
            onManageMaterials={() => navigate('/admin/warehouse?tab=main')}
            onCheckStock={() => navigate('/admin/warehouse?tab=overview')}
            onPlanForJob={() => navigate('/admin/jobs')}
            onTrackMaterials={() => navigate('/admin/warehouse?tab=overview')}
            onViewReports={() => navigate('/admin/reports')}
          />
        </div>
      </div>
    </div>
  );
}
