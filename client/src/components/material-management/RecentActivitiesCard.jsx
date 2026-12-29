import { useState } from 'react';
import { History, ArrowRight } from 'lucide-react';

const EVENT_SHORT = {
  EXCEL_UPLOADED: 'Excel Imported',
  MATERIAL_CREATED: 'Material Created',
  MATERIAL_RESERVED: 'Materials Reserved',
  RESERVATION_RELEASED: 'Reservation Released',
  SHORTAGE_GENERATED: 'Shortage Generated',
  STOCK_TRANSFERRED: 'Stock Transferred',
};

export default function RecentActivitiesCard({ activities = [] }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? activities : activities.slice(0, 6);

  const fmtTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <History size={16} className="text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Recent Activities</h3>
        </div>
        {activities.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAll((p) => !p)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            {showAll ? 'Show Less' : 'View All'} <ArrowRight size={12} />
          </button>
        )}
      </div>

      <div className="overflow-x-auto max-h-56 overflow-y-auto flex-1">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="bg-slate-50 text-[10px] font-semibold text-slate-500 border-b border-slate-200 sticky top-0 z-10">
            <tr>
              <th className="py-2 px-3">Date &amp; Time</th>
              <th className="py-2 px-2.5">Activity</th>
              <th className="py-2 px-3">User</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={3} className="py-6 text-center text-slate-400">
                  No recent activities yet.
                </td>
              </tr>
            ) : (
              visible.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50" title={a.description}>
                  <td className="py-2 px-3 text-[11px] text-slate-500 whitespace-nowrap">
                    {fmtTime(a.createdAt)}
                  </td>
                  <td className="py-2 px-2.5 font-semibold text-slate-800 truncate max-w-[160px]">
                    {EVENT_SHORT[a.eventType] || a.eventType}
                  </td>
                  <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                    {a.actorName || 'System'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
