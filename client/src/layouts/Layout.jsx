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
  Inbox, Users, Megaphone, Zap, Cog, ShoppingCart, Factory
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

  const navItems = [
    { section: 'CORE' },
    { to: dashboardPath, label: 'Dashboard', icon: <LayoutDashboard size={18} strokeWidth={1.8} /> },
    { to: isAdmin ? '/admin/jobs/new' : '/jobs/new', label: 'New Job', icon: <PlusCircle size={18} strokeWidth={1.8} /> },

    ...(isAdmin
      ? [
          { section: 'DEPARTMENTS' },
          ...TRACKED_DEPARTMENTS.map((dept) => ({
            to: `${dashboardPath}?department=${dept.key}`,
            label: dept.label,
            icon: DEPT_ICON_MAP[dept.iconName]
          }))
        ]
      : []),

    { section: 'MY WORKSPACE' },
    { to: '/incoming-jobs', label: 'Incoming Jobs', icon: <Inbox size={18} strokeWidth={1.8} /> },
    { to: '/my-tasks', label: 'Active Tasks', icon: <CheckSquare size={18} strokeWidth={1.8} /> },
    ...(!isAdmin ? [{ to: `/my-jobs?department=${userDeptKey}`, label: 'My Jobs', icon: <UserCheck size={18} strokeWidth={1.8} /> }] : []),
  ];

  if (isAdmin) {
    navItems.push({ section: 'MANAGEMENT & AUDIT' });
    navItems.push({ to: '/admin/users', label: 'User Management', icon: <Users size={18} strokeWidth={1.8} /> });
    navItems.push({ to: '/admin/handover', label: 'Planning Control Center', icon: <ArrowRightLeft size={18} strokeWidth={1.8} />, badge: pendingHandoverCount });
    navItems.push({ 
      to: '/admin/late-jobs', 
      label: 'Job Late for Users', 
      icon: <ShieldCheck size={18} strokeWidth={1.8} />
    });
    if (isKeval) {
      navItems.push({ to: '/admin/live-activity', label: 'Live Activity', icon: <History size={18} strokeWidth={1.8} /> });
    }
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
    }

    if (path === '/dashboard') {
      return (location.pathname === '/dashboard' || location.pathname === '/') && !currentParams.get('department');
    }
    if (path === '/admin/dashboard') {
      return (location.pathname === '/admin/dashboard' || location.pathname === '/') && !currentParams.get('department');
    }
    if (path === '/admin/late-jobs') return location.pathname === '/admin/late-jobs' || location.pathname === '/admin-oversight' || location.pathname === '/admin/oversight';
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(targetPathname);
  };

  return (
    <div className="min-h-screen flex bg-[#FFFFFF]">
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
      
      <main className="relative flex-1 min-w-0 flex flex-col h-screen overflow-hidden bg-[#FFFFFF]">

        {/* Top Header */}
        <TopHeader
          pendingCount={pendingHandoverCount + incomingJobsCount}
          deptName={deptName}
          onOpenMobileMenu={() => setIsMobileOpen(true)}
        />

        {/* Page Content */}
        <div className="relative flex-1 p-4 sm:p-5 md:p-6 overflow-auto z-10 bg-[#FFFFFF]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
