import { useState } from 'react';
import { X, Warehouse as WarehouseIcon, Truck, Briefcase } from 'lucide-react';
import { WmInteractiveMap } from './WmTrackingMapCard';

export default function WmExpandMapModal({
  open,
  onClose,
  ws,
  layer,
  onChangeLayer,
  selectedPin,
  onSelectPin,
}) {
  const [focusTarget, setFocusTarget] = useState(null);

  if (!open) return null;

  const w1 = ws?.locations?.warehouses?.w1 || null;
  const w2 = ws?.locations?.warehouses?.w2 || null;
  const extraWarehouses = (ws?.locations?.extraWarehouses || []).filter(
    (w) => w.latitude != null && w.longitude != null
  );
  const jobSites = (ws?.locations?.jobSites || []).filter(
    (j) => j.latitude != null && j.longitude != null
  );
  const inTransitCount = ws?.badges?.inTransit ?? 0;
  const inTransitQty = ws?.badges?.inTransitQty ?? 0;

  const layers = [
    ['all', 'All'],
    ['warehouses', 'Warehouses'],
    ['jobs', 'Job Sites'],
  ];

  const focusOn = (pin, lat, lng) => {
    onSelectPin(pin);
    if (lat != null && lng != null) {
      setFocusTarget({ lat, lng, ts: Date.now() });
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-6xl h-[86vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Warehouse &amp; Material Tracking Map</h2>
            <p className="text-xs text-slate-500">Select a location from the list or click any pin on the map</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {layers.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChangeLayer(key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    layer === key ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              aria-label="Close expanded map"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 min-h-0">
          <div className="border-b lg:border-b-0 lg:border-r border-slate-200 overflow-y-auto p-3 space-y-2 bg-slate-50/60">
            <div className="text-[10px] font-bold uppercase text-slate-500 px-1">Facilities &amp; Corridor</div>
            {w1 && (
              <button
                type="button"
                onClick={() => focusOn({ type: 'w1' }, w1.latitude, w1.longitude)}
                className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer ${
                  selectedPin?.type === 'w1' ? 'bg-blue-50 border-blue-300' : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-blue-700">
                  <WarehouseIcon size={13} /> {w1.label || 'Warehouse 1'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                  Stock: {(ws?.kpis?.totalInWh1 ?? 0).toLocaleString()}
                </div>
              </button>
            )}
            {w2 && (
              <button
                type="button"
                onClick={() => focusOn({ type: 'w2' }, w2.latitude, w2.longitude)}
                className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer ${
                  selectedPin?.type === 'w2' ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-emerald-700">
                  <WarehouseIcon size={13} /> {w2.label || 'Warehouse 2'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                  Stock: {(ws?.kpis?.totalInWh2 ?? 0).toLocaleString()} · Res: {(ws?.kpis?.totalReservedQty ?? 0).toLocaleString()}
                </div>
              </button>
            )}
            {extraWarehouses.map((ew) => (
              <button
                key={ew.id}
                type="button"
                onClick={() => focusOn({ type: 'extra_wh', whId: ew.id }, ew.latitude, ew.longitude)}
                className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer ${
                  selectedPin?.type === 'extra_wh' && selectedPin?.whId === ew.id
                    ? 'bg-indigo-50 border-indigo-300'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-indigo-700">
                  <WarehouseIcon size={13} /> {ew.label}
                </div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">{ew.code} · {ew.city || ew.addressNote || 'Auxiliary'}</div>
              </button>
            ))}
            <div className="text-[10px] font-bold uppercase text-slate-500 px-1 pt-2">
              Pinned Job Sites ({jobSites.length})
            </div>
            {jobSites.length === 0 ? (
              <p className="text-[11px] text-slate-400 px-1">No job sites pinned yet.</p>
            ) : (
              jobSites.map((j) => (
                <button
                  key={j.jobId}
                  type="button"
                  onClick={() => focusOn({ type: 'job', jobId: j.jobId }, j.latitude, j.longitude)}
                  className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer ${
                    selectedPin?.type === 'job' && selectedPin?.jobId === j.jobId
                      ? 'bg-slate-100 border-slate-400'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Briefcase size={12} /> {j.jobNumber}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{j.siteLabel || j.clientName}</div>
                  <div className="text-[10px] text-slate-500 font-mono tabular-nums mt-0.5">
                    Res: {j.reservedQty} · Used: {j.usedQty} · Unused: {j.unusedQty}
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-3 h-full min-h-[420px]">
            <WmInteractiveMap
              ws={ws}
              layer={layer}
              selectedPin={selectedPin}
              onSelectPin={onSelectPin}
              focusTarget={focusTarget}
              heightClass="h-full min-h-[420px]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
