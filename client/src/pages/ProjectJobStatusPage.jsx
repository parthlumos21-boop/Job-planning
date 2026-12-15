import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import ProjectJobStatusMonitor from '../dashboard/components/ProjectJobStatusMonitor';

export default function ProjectJobStatusPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isAdmin = isAdminUser(user);

  const defaultProject = searchParams.get('project') || '';
  const defaultDepartment = searchParams.get('department') || '';
  const defaultStatus = searchParams.get('status') || '';
  const defaultStartDate = searchParams.get('startDate') || '';
  const defaultEndDate = searchParams.get('endDate') || '';

  const backPath = isAdmin
    ? (defaultDepartment ? `/admin/dashboard?department=${encodeURIComponent(defaultDepartment)}` : '/admin/dashboard')
    : '/dashboard';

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
              Project &amp; Job Status Monitoring
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Complete list of unique jobs with real-time status distribution, overdue tracking, and filters.
            </p>
          </div>
        </div>
      </div>

      <ProjectJobStatusMonitor
        defaultProject={defaultProject}
        defaultDepartment={defaultDepartment}
        defaultStatus={defaultStatus}
        defaultStartDate={defaultStartDate}
        defaultEndDate={defaultEndDate}
        previewMode={false}
        defaultPageSize={5}
        pageSizeOptions={[5, 10, 20, 50]}
        isAdmin={isAdmin}
        hideHeader
      />
    </div>
  );
}
