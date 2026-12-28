import { Activity } from 'lucide-react';

export default function WarehouseActivityFeed({ events = [] }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Activity size={15} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Warehouse Activity Feed</h2>
            <p className="text-[11px] text-slate-500">Real-time inward, outward, transfers &amp; requests</p>
          </div>
        </div>
      </div>

      <div className="mt-3 space-y-3 max-h-[300px] overflow-y-auto pr-1">
        {events.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No recent activity.</p>
        ) : (
          events.map((ev) => (
            <div key={ev.id} className="flex items-start gap-2.5 text-xs">
              <span className="w-2 h-2 rounded-full bg-[#C8102E] mt-1.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 truncate">
                    {ev.type.replace(/_/g, ' ')} — {ev.material}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {ev.timestamp
                      ? new Date(ev.timestamp).toLocaleString([], {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 truncate">
                  Qty: <strong>{ev.quantity}</strong> • {ev.location}
                  {ev.jobNumber ? ` • Job ${ev.jobNumber}` : ''}
                </p>
                <p className="text-[10px] text-slate-400">By {ev.employee}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
