import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, Clock, ArrowRight, User } from 'lucide-react';
import api from '../services/api';
import { cleanJobNo } from '../config/marketingFormConfig';

function formatElapsed(seconds) {
  const sec = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function LiveMonitorWidget({ selectedDept = 'all' }) {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fetchedAtMs, setFetchedAtMs] = useState(() => Date.now());

  const fetchRunning = async (signal) => {
    try {
      const res = await api.get('/job-monitoring/running', { signal });
      if (signal?.aborted) return;
      const list = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
      setJobs(list);
      setFetchedAtMs(Date.now());
    } catch {
      // keep existing state on transient error
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchRunning(controller.signal);

    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    let sseTimer = null;
    let eventSource = null;
    const token = localStorage.getItem('token');
    if (token) {
      try {
        eventSource = new EventSource(`/api/job-monitoring/stream?token=${encodeURIComponent(token)}`);
        eventSource.onmessage = () => {
          clearTimeout(sseTimer);
          sseTimer = setTimeout(() => fetchRunning(controller.signal), 500);
        };
      } catch {
        // fallback to manual refresh
      }
    }

    return () => {
      controller.abort();
      clearInterval(timer);
      clearTimeout(sseTimer);
      if (eventSource) eventSource.close();
    };
  }, []);

  const filteredJobs = jobs.filter((j) => {
    if (!selectedDept || selectedDept === 'all') return true;
    const dept = String(j.currentDepartment || '').toLowerCase();
    return dept.includes(selectedDept.toLowerCase());
  });

  const displayJobs = filteredJobs.slice(0, 4);

  return (
    <div className="bg-white rounded-xl border border-[#DCE4F2] shadow-2xs p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#EEF4FF] text-[#0000AA] flex items-center justify-center shrink-0">
            <Activity size={14} strokeWidth={2.2} />
          </div>
          <h3 className="text-sm font-bold text-slate-900 truncate">Live Monitor</h3>
        </div>
        <Link
          to="/admin/live-monitor"
          className="text-[11px] font-semibold text-[#0000AA] hover:text-[#000088] inline-flex items-center gap-1 shrink-0"
        >
          <span>View All</span>
          <ArrowRight size={12} />
        </Link>
      </div>

      {loading ? (
        <p className="text-xs text-slate-400 py-2">Loading active monitor...</p>
      ) : displayJobs.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">No active monitored jobs right now.</p>
      ) : (
        <div className="space-y-2">
          {displayJobs.map((j) => {
            const statusStr = String(j.status || 'Draft');
            const isRunning = ['running', 'in progress', 'in_progress'].includes(statusStr.toLowerCase());
            const baseSec = Number(j.baseElapsedSeconds ?? j.elapsedSeconds ?? 0);
            const liveSec = isRunning
              ? baseSec + Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000))
              : baseSec;

            return (
              <button
                key={j.id || j.jobNo}
                type="button"
                onClick={() => navigate('/admin/live-monitor')}
                className="w-full text-left rounded-lg border border-[#DCE4F2] bg-[#F8FAFC] hover:bg-[#EEF4FF]/60 hover:border-[#0000AA]/35 p-2.5 transition-colors cursor-pointer space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#0000AA] truncate">
                    #{cleanJobNo(j.jobNo) || j.id}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-slate-800 bg-white px-2 py-0.5 rounded border border-[#DCE4F2] shrink-0">
                    <Clock size={10} className="text-[#0000AA]" />
                    <span>{formatElapsed(liveSec)}</span>
                  </span>
                </div>

                <p className="text-[11px] font-semibold text-slate-800 truncate">
                  {j.panelName || 'Untitled Panel'}
                </p>

                <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                  <span className="inline-flex items-center gap-1 truncate">
                    <User size={10} className="shrink-0" />
                    <span className="truncate">{j.responsibleEnggName || 'Unassigned'}</span>
                  </span>
                  <span className="capitalize font-semibold text-[#0e6b82] shrink-0">
                    {j.currentDepartment || 'Marketing'} · {statusStr}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
