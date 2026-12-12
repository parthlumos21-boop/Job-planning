import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { Activity, ArrowRight, Clock } from 'lucide-react';
import { normalizeDepartment } from '../dashboard/LiveActivityDashboard';
import { cleanJobNo } from '../config/marketingFormConfig';

function formatRelativeTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function formatActionLabel(action) {
  if (!action) return 'Updated';
  return String(action)
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function LiveActivityWidget({
  selectedDept = 'all',
  viewAllPath = '/live-monitor'
}) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);

  const fetchActivities = async () => {
    try {
      const res = await api.get('/jobs/activities/all?limit=30');
      setActivities(res.data?.activities || []);
    } catch {
      // keep existing items on transient errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActivities();

    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onopen = () => setSseConnected(true);
        eventSource.onmessage = () => fetchActivities();
        eventSource.onerror = () => setSseConnected(false);
      } catch {
        setSseConnected(false);
      }
    }

    const interval = setInterval(fetchActivities, 30000);
    return () => {
      if (eventSource) eventSource.close();
      clearInterval(interval);
    };
  }, []);

  const visibleActivities = useMemo(() => {
    const filtered = selectedDept === 'all'
      ? activities
      : activities.filter((act) => normalizeDepartment(act.department) === selectedDept);
    return filtered.slice(0, 6);
  }, [activities, selectedDept]);

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#F8FAFC] text-[#C8102E] flex items-center justify-center shrink-0">
            <Activity size={14} strokeWidth={2.2} />
          </div>
          <h3 className="text-sm font-bold text-slate-900 truncate">Live Activity</h3>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              sseConnected ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
            title={sseConnected ? 'Live stream connected' : 'Auto-refreshing'}
          />
        </div>
        <Link
          to={viewAllPath}
          className="text-[11px] font-semibold text-[#C8102E] hover:text-[#9E0B22] inline-flex items-center gap-1 shrink-0"
        >
          <span>View All</span>
          <ArrowRight size={12} />
        </Link>
      </div>

      {loading ? (
        <div className="space-y-2.5 py-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : visibleActivities.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">
          No recent activity for this view.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {visibleActivities.map((act, idx) => {
            const who = act.performedBy || act.performed_by || act.updated_by || 'System';
            const jobLabel = act.jobNo ? cleanJobNo(act.jobNo) : '';
            return (
              <li key={act.id || `${act.timestamp}-${idx}`} className="py-2.5 first:pt-1 last:pb-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {jobLabel && (
                        <span className="text-[11px] font-bold text-[#C8102E] bg-[#F8FAFC] px-1.5 py-0.5 rounded">
                          {jobLabel}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {formatActionLabel(act.action)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {who}{act.department ? ` · ${act.department}` : ''}
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-400 inline-flex items-center gap-1 shrink-0 whitespace-nowrap mt-0.5">
                    <Clock size={10} />
                    {formatRelativeTime(act.timestamp)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
