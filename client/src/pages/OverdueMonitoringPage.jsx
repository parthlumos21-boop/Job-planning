import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import OverdueMonitoringSection from '../dashboard/components/OverdueMonitoringSection';

export default function OverdueMonitoringPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isAdmin = isAdminUser(user);

  const initialViewMode = searchParams.get('view') === 'gantt' ? 'gantt' : 'list';
  const initialFilters = {
    search:
      searchParams.get('search') ||
      searchParams.get('project') ||
      searchParams.get('job') ||
      searchParams.get('engineer') ||
      '',
    department: searchParams.get('department') || '',
    startDate: searchParams.get('startDate') || '',
    endDate: searchParams.get('endDate') || '',
  };

  const backPath = isAdmin ? '/admin/dashboard' : '/dashboard';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={backPath}
            className="h-[32px] px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Back to Dashboard</span>
          </Link>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 truncate">
              {isAdmin ? 'Overdue Monitoring & Department Timelines' : 'My Deadlines & Overdue Tracking'}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {isAdmin
                ? 'Complete cross-department overdue tracking, revised deadlines, and delay reasons.'
                : 'Complete view of your department deadlines, overdue days, and delay reasons.'}
            </p>
          </div>
        </div>
      </div>

      <OverdueMonitoringSection
        isAdmin={isAdmin}
        currentUser={user}
        previewMode={false}
        defaultPageSize={10}
        pageSizeOptions={[10, 20, 50, 100]}
        initialViewMode={initialViewMode}
        initialFilters={initialFilters}
        hideHeader
      />
    </div>
  );
}
