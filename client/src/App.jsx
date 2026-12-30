import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isAdminUser, isKevalUser } from './config/authUtils';
import Login from './auth/Login';
import Layout from './layouts/Layout';
import Dashboard from './dashboard/Dashboard';
import JobList from './jobs/JobList';
import JobDetail from './jobs/JobDetail';
import NewJobForm from './jobs/NewJobForm';
import MyJobs from './jobs/MyJobs';
import PlanningHandoverInbox from './jobs/PlanningHandoverInbox';
import ChartPage from './reports/ChartPage';
import Reports from './reports/Reports';
import KevalDashboard from './dashboard/KevalDashboard';
import AdminOversightDashboard from './dashboard/AdminOversightDashboard';
import LiveActivityDashboard from './dashboard/LiveActivityDashboard';
import SearchJobsPage from './jobs/SearchJobsPage';
import DepartmentMyTasksPage from './jobs/DepartmentMyTasksPage';
import RecordsHistoryPage from './jobs/RecordsHistoryPage';
import WarehousePage from './pages/WarehousePage';
import MaterialManagementPage from './pages/MaterialManagementPage';
import StockLedgerPage from './pages/StockLedgerPage';
import AlertsReportsPage from './pages/AlertsReportsPage';
import { WmToastProvider } from './wm/WmToast';
import DashboardView from './wm/DashboardView';
import Warehouse1View from './wm/Warehouse1View';
import HandoversView from './wm/HandoversView';
import Warehouse2View from './wm/Warehouse2View';
import ReturnsView from './wm/ReturnsView';
import TransactionsView from './wm/TransactionsView';
import JobsView from './wm/JobsView';
import EmployeesView from './wm/EmployeesView';
import UserManagementPage from './users/UserManagementPage';
import JobNumberAllocationPage from './pages/JobNumberAllocationPage';
import FormulaRulesPage from './pages/FormulaRulesPage';
import AdminJobsTrackPage from './pages/AdminJobsTrackPage';
import OverdueMonitoringPage from './pages/OverdueMonitoringPage';
import ProjectJobStatusPage from './pages/ProjectJobStatusPage';

function PrivateRoute({ children }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

function AdminOnlyRoute({ children }) {
  const { user } = useAuth();
  return isAdminUser(user) ? children : <Navigate to="/" replace />;
}

function KevalOnlyRoute({ children }) {
  const { user } = useAuth();
  return isKevalUser(user) ? children : <Navigate to="/" replace />;
}

function RootRedirect() {
  const { user } = useAuth();
  return <Navigate to={isAdminUser(user) ? '/admin/dashboard' : '/dashboard'} replace />;
}

function JobsRoute() {
  return <JobList title="All Jobs Master Data" />;
}

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* Public */}
          <Route path="/login" element={<Login />} />

          {/* Protected Application Layout */}
          <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
            <Route index element={<RootRedirect />} />

            {/* User & Shared Routes */}
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="incoming-jobs" element={<Navigate to="/my-tasks" replace />} />
            <Route path="my-tasks" element={<DepartmentMyTasksPage />} />
            <Route path="records-history" element={<RecordsHistoryPage />} />
            <Route path="my-jobs" element={<Navigate to="/my-tasks" replace />} />
            <Route path="jobs" element={<JobsRoute />} />
            <Route path="jobs/new" element={<NewJobForm />} />
            <Route path="jobs/edit/:id" element={<NewJobForm />} />
            <Route path="jobs/:id" element={<JobDetail />} />
            <Route path="search-jobs" element={<SearchJobsPage />} />
            <Route path="live-activity" element={<LiveActivityDashboard />} />
            <Route path="warehouse" element={<WarehousePage />} />
            <Route path="wm" element={<WmToastProvider><DashboardView /></WmToastProvider>} />
            <Route path="wm/dashboard" element={<Navigate to="/wm" replace />} />
            <Route path="wm/warehouse-1" element={<WmToastProvider><Warehouse1View /></WmToastProvider>} />
            <Route path="wm/handovers" element={<WmToastProvider><HandoversView /></WmToastProvider>} />
            <Route path="wm/warehouse-2" element={<WmToastProvider><Warehouse2View /></WmToastProvider>} />
            <Route path="wm/returns" element={<WmToastProvider><ReturnsView /></WmToastProvider>} />
            <Route path="wm/transactions" element={<WmToastProvider><TransactionsView /></WmToastProvider>} />
            <Route path="wm/jobs" element={<WmToastProvider><JobsView /></WmToastProvider>} />
            <Route path="wm/employees" element={<WmToastProvider><EmployeesView /></WmToastProvider>} />

            {/* Canonical Admin Routes (/admin/*) */}
            <Route path="admin/dashboard" element={<AdminOnlyRoute><Dashboard /></AdminOnlyRoute>} />
            <Route path="admin/warehouse" element={<AdminOnlyRoute><WarehousePage /></AdminOnlyRoute>} />
            <Route path="admin/material-management" element={<AdminOnlyRoute><MaterialManagementPage /></AdminOnlyRoute>} />
            <Route path="admin/material-management/stock-ledger" element={<AdminOnlyRoute><StockLedgerPage /></AdminOnlyRoute>} />
            <Route path="admin/material-management/alerts-reports" element={<AdminOnlyRoute><AlertsReportsPage /></AdminOnlyRoute>} />
            <Route path="admin/incoming-jobs" element={<AdminOnlyRoute><Navigate to="/admin/my-tasks" replace /></AdminOnlyRoute>} />
            <Route path="admin/my-tasks" element={<AdminOnlyRoute><DepartmentMyTasksPage /></AdminOnlyRoute>} />
            <Route path="admin/jobs" element={<AdminOnlyRoute><JobsRoute /></AdminOnlyRoute>} />
            <Route path="admin/jobs/:id" element={<AdminOnlyRoute><JobDetail /></AdminOnlyRoute>} />
            <Route path="admin/jobs/new" element={<AdminOnlyRoute><NewJobForm /></AdminOnlyRoute>} />
            <Route path="admin/jobs/edit/:id" element={<AdminOnlyRoute><NewJobForm /></AdminOnlyRoute>} />
            <Route path="admin/search-jobs" element={<AdminOnlyRoute><SearchJobsPage /></AdminOnlyRoute>} />
            <Route path="admin/users" element={<KevalOnlyRoute><UserManagementPage /></KevalOnlyRoute>} />
            <Route path="admin/handover" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="admin/late-jobs" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="admin/formula-rules" element={<AdminOnlyRoute><FormulaRulesPage /></AdminOnlyRoute>} />
            <Route path="admin/job-numbers" element={<AdminOnlyRoute><JobNumberAllocationPage /></AdminOnlyRoute>} />
            <Route path="admin/jobs-track" element={<AdminOnlyRoute><AdminJobsTrackPage /></AdminOnlyRoute>} />
            <Route path="admin/overdue-monitoring" element={<AdminOnlyRoute><OverdueMonitoringPage /></AdminOnlyRoute>} />
            <Route path="admin/project-job-status" element={<AdminOnlyRoute><ProjectJobStatusPage /></AdminOnlyRoute>} />
            <Route path="admin/live-monitor" element={<AdminOnlyRoute><KevalDashboard /></AdminOnlyRoute>} />
            <Route path="admin/reports" element={<AdminOnlyRoute><Reports /></AdminOnlyRoute>} />
            <Route path="admin/chart" element={<AdminOnlyRoute><ChartPage /></AdminOnlyRoute>} />
            <Route path="admin/live-activity" element={<AdminOnlyRoute><LiveActivityDashboard /></AdminOnlyRoute>} />

            {/* Legacy Redirects for Backward Compatibility */}
            <Route path="jobs/handover" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="jobs/handover/planning" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="admin-oversight" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="admin/oversight" element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="admin-oversight/formula-rules" element={<Navigate to="/admin/formula-rules" replace />} />
            <Route path="live-monitor" element={<Navigate to="/admin/live-monitor" replace />} />
            <Route path="reports" element={<Navigate to="/admin/reports" replace />} />
            <Route path="chart" element={<Navigate to="/admin/chart" replace />} />

            {/* Fallback */}
            <Route path="*" element={<RootRedirect />} />
          </Route>
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
