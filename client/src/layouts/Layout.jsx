import { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import Sidebar from '../components/Sidebar';
import TopHeader from '../components/TopHeader';
import {
  LayoutDashboard, PlusCircle,
  FileBarChart, User, LogOut, Activity, FileText,
  UserCheck, ArrowRightLeft, ShieldCheck, History, CheckSquare,
  Inbox, Users, Megaphone, Zap, Cog, ShoppingCart, Factory, Hash
} from 'lucide-react';
import { TRACKED_DEPARTMENTS } from '../config/workflowConfig';
import { isAdminUser, isKevalUser } from '../config/authUtils';

const DEPT_ICON_MAP = {
  Megaphone: <Megaphone size={18} strokeWidth={1.8} />,
  Zap: <Zap size={18} strokeWidth={1.8} />,
  Cog: <Cog size={18} strokeWidth={1.8} />,
  ShoppingCart: <ShoppingCart size={18} strokeWidth={1.8} />,
  Factory: <Factory size={18} strokeWidth={1.8} />
};

const DEPT_DISPLAY_NAMES = {
  marketing: 'Marketing',
  design: 'Design- Electrical',
  mechanical: 'Design- Mechanical',
  purchase: 'Procurement',
  production: 'Production & QC & Dispatch',
  dispatch: 'Production & QC & Dispatch',
  qc: 'Production & QC & Dispatch'
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [pendingHandoverCount, setPendingHandoverCount] = useState(0);
  const [incomingJobsCount, setIncomingJobsCount] = useState(0);
  const [warehouseNames, setWarehouseNames] = useState({ main: 'Warehouse 1', prod: 'Warehouse 2' });

  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('job_planning_sidebar_collapsed') === 'true';
  });
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [location.pathname, location.search]);

  const primaryDept = user?.departments?.[0] || 'admin';
  const rawDeptLower = String(primaryDept).trim().toLowerCase();
  const userDeptKey = rawDeptLower.includes('mech')
    ? 'mechanical'
    : (rawDeptLower.includes('elect') || rawDeptLower.includes('design'))
      ? 'design'
      : (rawDeptLower.includes('purch') || rawDeptLower.includes('proc'))
        ? 'purchase'
        : (rawDeptLower.includes('prod') || rawDeptLower.includes('qc') || rawDeptLower.includes('disp'))
          ? 'production'
          : 'marketing';
  const deptName = user?.role === 'admin' || user?.role === 'executive'
    ? 'Administrator'
    : DEPT_DISPLAY_NAMES[primaryDept] || primaryDept;

  const isKeval = isKevalUser(user);
  const isAdmin = isAdminUser(user);

  const [overdueJobCount, setOverdueJobCount] = useState(0);

  useEffect(() => {
    async function loadStats() {
      try {
        const [handoverRes, kpiRes, incomingRes] = await Promise.allSettled([
          api.get('/jobs/handovers/stats'),
          isAdmin ? api.get('/admin/dashboard/kpis') : Promise.resolve({ data: null }),
          api.get('/jobs/incoming/count')
        ]);
        if (handoverRes.status === 'fulfilled' && handoverRes.value.data?.pendingReview !== undefined) {
          setPendingHandoverCount(handoverRes.value.data.pendingReview);
        }
        if (kpiRes.status === 'fulfilled' && kpiRes.value?.data?.overdueJobs !== undefined) {
          setOverdueJobCount(kpiRes.value.data.overdueJobs);
        }
        if (incomingRes.status === 'fulfilled' && incomingRes.value?.data?.count !== undefined) {
          setIncomingJobsCount(incomingRes.value.data.count);
        }
        try {
          const whRes = await api.get('/warehouse/locations');
          const list = Array.isArray(whRes.data) ? whRes.data : [];
          const m = list.find((w) => w.isDefaultMain || w.warehouseRole === 'MAIN');
          const p = list.find((w) => w.isDefaultProduction || w.warehouseRole === 'PRODUCTION');
          if (m || p) {
            setWarehouseNames({
              main: m?.name || 'Warehouse 1',
              prod: p?.name || 'Warehouse 2',
            });
          }
        } catch {
          // quiet
        }
      } catch (e) {
        // quiet error
      }
    }
    loadStats();
    const interval = setInterval(loadStats, 30000);
    return () => clearInterval(interval);
  }, [isAdmin]);

  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('job_planning_sidebar_collapsed', String(next));
      return next;
    });
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const dashboardPath = isAdmin ? '/admin/dashboard' : '/dashboard';
  const formNavLabel = isAdmin
    ? 'New Job'
    : userDeptKey === 'design'
      ? 'Design Form'
      : userDeptKey === 'mechanical'
        ? 'Mechanical Form'
        : 'New Job';

  const formNavTo = isAdmin
    ? '/admin/jobs/new'
    : userDeptKey === 'mechanical'
      ? '/jobs/new?department=mechanical'
      : userDeptKey === 'design'
        ? '/jobs/new?department=design'
        : '/jobs/new';

  const isKavanShah = String(user?.name || user?.username || '').trim().toLowerCase().includes('kavan');
  const isKalpesh = String(user?.name || user?.username || '').trim().toLowerCase().includes('kalpesh');

  const navItems = [
    { section: 'CORE' },
    {
      to: isKavanShah
        ? `${dashboardPath}?department=purchase`
        : isKalpesh
          ? `${dashboardPath}?department=production`
          : dashboardPath,
      label: 'Dashboard',
      icon: <LayoutDashboard size={18} strokeWidth={1.8} />
    },
    { to: formNavTo, label: formNavLabel, icon: <PlusCircle size={18} strokeWidth={1.8} /> },

    ...(isAdmin
      ? [
          { section: 'DEPARTMENTS' },
          ...TRACKED_DEPARTMENTS
            .filter((dept) => (!isKavanShah || dept.key === 'purchase') && (!isKalpesh || ['production', 'qc', 'dispatch'].includes(dept.key)))
            .map((dept) => ({
            to: `${dashboardPath}?department=${dept.key}`,
            label: dept.label,
            icon: DEPT_ICON_MAP[dept.iconName]
          })),
          ...(isKeval || isKalpesh
            ? [
                { to: `${dashboardPath}?department=qc`, label: 'QC', icon: <ShieldCheck size={18} strokeWidth={1.8} /> },
                { to: `${dashboardPath}?department=dispatch`, label: 'Dispatch', icon: <ArrowRightLeft size={18} strokeWidth={1.8} /> },
              ]
            : []),
        ]
      : []),

    { section: 'WAREHOUSE TOOLS' },
    { to: `${isAdmin ? '/admin/warehouse' : '/warehouse'}?tab=overview`, label: 'Warehouse & GPS', icon: <Factory size={18} strokeWidth={1.8} /> },
    { to: `${isAdmin ? '/admin/warehouse' : '/warehouse'}?tab=main`, label: warehouseNames.main, icon: <Inbox size={18} strokeWidth={1.8} /> },
    { to: `${isAdmin ? '/admin/warehouse' : '/warehouse'}?tab=production`, label: warehouseNames.prod, icon: <ArrowRightLeft size={18} strokeWidth={1.8} /> },
    { to: `${isAdmin ? '/admin/warehouse' : '/warehouse'}?tab=search`, label: 'Material Search & Import', icon: <FileBarChart size={18} strokeWidth={1.8} /> },
    ...(isAdmin
      ? [{ to: `${isAdmin ? '/admin/warehouse' : '/warehouse'}?tab=settings`, label: 'Warehouse Settings', icon: <ShieldCheck size={18} strokeWidth={1.8} /> }]
      : []),

    { section: 'MY WORKSPACE' },
    { to: isAdmin ? '/admin/my-tasks' : '/my-tasks', label: 'Active Tasks', icon: <CheckSquare size={18} strokeWidth={1.8} /> },
    { to: '/records-history', label: 'Records History', icon: <History size={18} strokeWidth={1.8} /> },
    ...(!isAdmin
      ? [{ to: '/live-activity', label: 'Live Activity', icon: <History size={18} strokeWidth={1.8} /> }]
      : []),
  ];

  if (isAdmin) {
    navItems.push({ section: 'MANAGEMENT & AUDIT' });
    if (isKeval) {
      navItems.push({ to: '/admin/users', label: 'User Management', icon: <Users size={18} strokeWidth={1.8} /> });
    }
    navItems.push({ to: '/admin/live-activity', label: 'Live Activity', icon: <History size={18} strokeWidth={1.8} /> });
    navItems.push({ to: '/admin/job-numbers', label: 'Job Number Ranges', icon: <Hash size={18} strokeWidth={1.8} /> });
    navItems.push({ to: '/admin/live-monitor', label: 'Live Monitor & Analytics', icon: <Activity size={18} strokeWidth={1.8} /> });
    navItems.push({ to: '/admin/reports', label: 'Reports', icon: <FileText size={18} strokeWidth={1.8} /> });
  }

  const isActive = (path) => {
    const [targetPathname, targetSearch] = path.split('?');
    const currentParams = new URLSearchParams(location.search);

    if (targetSearch) {
      const targetParams = new URLSearchParams(targetSearch);
      const targetDept = targetParams.get('department');
      if (targetDept) {
        return location.pathname === targetPathname && currentParams.get('department') === targetDept;
      }
      const targetTab = targetParams.get('tab');
      if (targetTab) {
        return location.pathname === targetPathname && (currentParams.get('tab') || 'overview') === targetTab;
      }
    }

    if (path === '/dashboard') {
      return (location.pathname === '/dashboard' || location.pathname === '/') && !currentParams.get('department');
    }
    if (path === '/admin/dashboard') {
      return (location.pathname === '/admin/dashboard' || location.pathname === '/') && !currentParams.get('department');
    }
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(targetPathname);
  };

  return (
    <div className="min-h-screen flex bg-[#F9FAFB] overflow-x-hidden">
      <Sidebar
        user={user}
        deptName={deptName}
        navItems={navItems}
        isActive={isActive}
        isCollapsed={isCollapsed}
        onToggleCollapse={toggleCollapse}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />
      
      <main className="relative flex-1 min-w-0 flex flex-col h-screen overflow-hidden bg-[#F9FAFB]">

        {/* Top Header */}
        <TopHeader
          pendingCount={pendingHandoverCount + incomingJobsCount}
          deptName={deptName}
          onOpenMobileMenu={() => setIsMobileOpen(true)}
        />

        {/* Page Content */}
        <div className="relative flex-1 p-3 sm:p-4 md:p-5 overflow-y-auto overflow-x-hidden z-10 bg-[#F9FAFB]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
