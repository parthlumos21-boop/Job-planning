import { MapPin, Edit3, Eye, Navigation, User, Trash2 } from 'lucide-react';

export default function WarehouseCardsGrid({
  warehouses = [],
  selectedId,
  isAdmin = false,
  onSelect,
  onEdit,
  onDelete,
  onViewDetails,
  onDirections,
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      {warehouses.map((w) => {
        const isSelected = w.id === selectedId;
        const util = Math.min(100, Math.max(0, Number(w.utilizationPct || 0)));
        return (
          <div
            key={w.id}
            onClick={() => onSelect?.(w.id)}
            className={`bg-white rounded-xl border shadow-2xs p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors ${
              isSelected ? 'border-[#C8102E] ring-1 ring-[#C8102E]/20' : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: w.markerColor || '#C8102E' }}
                    />
                    <h3 className="text-xs font-bold text-slate-900 truncate">{w.name}</h3>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {w.city}{w.state ? `, ${w.state}` : ''}
                  </p>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                    w.isActive
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {w.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1">
                <span className="text-slate-500">
                  Stock: <strong className="text-slate-900 tabular-nums">{Number(w.totalStockQty || 0).toLocaleString()}</strong> / {Number(w.capacity || 0).toLocaleString()}
                </span>
                <span className="font-bold text-[#C8102E] tabular-nums">{util}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-[#C8102E] rounded-full" style={{ width: `${util}%` }} />
              </div>

              <div className="text-[10px] text-slate-500 space-y-0.5 pt-1">
                <div className="flex items-center gap-1 truncate">
                  <User size={11} className="text-slate-400 shrink-0" />
                  <span className="truncate">{w.managerName || 'Unassigned'}</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[10px] text-slate-400">
                  <MapPin size={11} className="text-slate-400 shrink-0" />
                  <span>{Number(w.latitude).toFixed(4)}, {Number(w.longitude).toFixed(4)}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onViewDetails?.(w)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
              >
                <Eye size={11} /> Details
              </button>
              <button
                type="button"
                onClick={() => onDirections?.(w)}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-[11px] font-semibold cursor-pointer"
              >
                <Navigation size={11} /> Directions
              </button>
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit?.(w)}
                    title="Edit Warehouse"
                    className="p-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer"
                  >
                    <Edit3 size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete?.(w)}
                    title="Delete Warehouse"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#C8102E] text-[11px] font-semibold cursor-pointer"
                  >
                    <Trash2 size={11} /> Delete
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
