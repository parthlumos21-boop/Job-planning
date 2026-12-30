import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Map,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Maximize2,
  Pencil,
  Truck,
  Warehouse as WarehouseIcon,
  Briefcase,
} from 'lucide-react';
import { useWmMapState } from './WmMapProvider';
import { WmLeafletTrackingMap } from './WmLeafletFallbackMap';

const DEFAULT_CENTER = { lat: 22.5, lng: 78.5 };
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID').trim();

export function WmInteractiveMap(props) {
  const { hasApiKey, mapError } = useWmMapState();

  if (!hasApiKey || mapError) {
    return <WmLeafletTrackingMap {...props} />;
  }

  return <WmInteractiveMapCanvas {...props} />;
}

function WmInteractiveMapCanvas({
  ws,
  layer,
  selectedPin,
  onSelectPin,
  focusTarget,
  heightClass = 'h-[380px]',
}) {
  const { setMapError } = useWmMapState();
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const mapsLib = useMapsLibrary('maps');

  const routeLineRef = useRef(null);
  const jobLinesRef = useRef([]);
  const [routeMeta, setRouteMeta] = useState(null);

  const w1Loc = ws?.locations?.warehouses?.w1 || null;
  const w2Loc = ws?.locations?.warehouses?.w2 || null;
  const extraWarehouses = useMemo(
    () => (ws?.locations?.extraWarehouses || []).filter((w) => w.latitude != null && w.longitude != null),
    [ws?.locations?.extraWarehouses]
  );
  const jobSites = useMemo(
    () => (ws?.locations?.jobSites || []).filter((j) => j.latitude != null && j.longitude != null),
    [ws?.locations?.jobSites]
  );

  const showWarehouses = layer === 'all' || layer === 'warehouses';
  const showJobs = layer === 'all' || layer === 'jobs';

  const w1Key = w1Loc ? `${w1Loc.latitude},${w1Loc.longitude}` : '';
  const w2Key = w2Loc ? `${w2Loc.latitude},${w2Loc.longitude}` : '';
  const inTransitCount = ws?.badges?.inTransit ?? 0;
  const inTransitQty = ws?.badges?.inTransitQty ?? 0;

  // Pan/zoom when focusTarget changes
  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo({ lat: focusTarget.lat, lng: focusTarget.lng });
    if ((map.getZoom() || 0) < 11) {
      map.setZoom(12);
    }
  }, [map, focusTarget]);

  // Fit bounds when pins load initially
  useEffect(() => {
    if (!map || !window.google?.maps) return;
    const pts = [];
    if (w1Loc) pts.push({ lat: w1Loc.latitude, lng: w1Loc.longitude });
    if (w2Loc) pts.push({ lat: w2Loc.latitude, lng: w2Loc.longitude });
    extraWarehouses.forEach((ew) => pts.push({ lat: ew.latitude, lng: ew.longitude }));
    jobSites.forEach((j) => pts.push({ lat: j.latitude, lng: j.longitude }));
    if (pts.length === 1) {
      map.setCenter(pts[0]);
      map.setZoom(12);
    } else if (pts.length > 1) {
      const bounds = new window.google.maps.LatLngBounds();
      pts.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, 64);
    }
  }, [map, w1Key, w2Key, jobSites.length]);

  // Compute Routes API path for W1 -> W2 (with dashed geodesic fallback)
  useEffect(() => {
    if (routeLineRef.current) {
      routeLineRef.current.setMap(null);
      routeLineRef.current = null;
    }
    if (!map || !mapsLib || !w1Loc || !w2Loc) {
      setRouteMeta(null);
      return;
    }

    let cancelled = false;
    const activeColor = inTransitCount > 0 ? '#d97706' : '#94a3b8';

    const drawFallback = () => {
      if (cancelled || !window.google?.maps) return;
      const line = new window.google.maps.Polyline({
        path: [
          { lat: w1Loc.latitude, lng: w1Loc.longitude },
          { lat: w2Loc.latitude, lng: w2Loc.longitude },
        ],
        geodesic: true,
        strokeColor: activeColor,
        strokeOpacity: 0,
        icons: [
          {
            icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, scale: 3, strokeColor: activeColor },
            offset: '0',
            repeat: '14px',
          },
        ],
        map,
      });
      line.addListener('click', () => onSelectPin({ type: 'transit' }));
      routeLineRef.current = line;
      setRouteMeta({ fallback: true });
    };

    const runRoute = async () => {
      try {
        if (routesLib?.Route?.computeRoutes) {
          const { routes } = await routesLib.Route.computeRoutes({
            origin: { lat: w1Loc.latitude, lng: w1Loc.longitude },
            destination: { lat: w2Loc.latitude, lng: w2Loc.longitude },
            travelMode: 'DRIVING',
            fields: ['path', 'distanceMeters', 'durationMillis'],
          });
          if (cancelled) return;
          const r = routes?.[0];
          if (r?.path?.length) {
            const line = new window.google.maps.Polyline({
              path: r.path,
              strokeColor: activeColor,
              strokeWeight: inTransitCount > 0 ? 4 : 2.5,
              strokeOpacity: inTransitCount > 0 ? 0.92 : 0.6,
              map,
            });
            line.addListener('click', () => onSelectPin({ type: 'transit' }));
            routeLineRef.current = line;
            setRouteMeta({
              distanceKm: r.distanceMeters ? (r.distanceMeters / 1000).toFixed(1) : null,
              durationMin: r.durationMillis ? Math.round(r.durationMillis / 60000) : null,
            });
            return;
          }
        }
        drawFallback();
      } catch (err) {
        if (!cancelled) {
          if (String(err?.message || '').toLowerCase().includes('quota')) {
            setMapError('Google Maps Routes quota reached; showing straight-line corridor.');
          }
          drawFallback();
        }
      }
    };

    runRoute();
    return () => {
      cancelled = true;
      if (routeLineRef.current) {
        routeLineRef.current.setMap(null);
        routeLineRef.current = null;
      }
    };
  }, [map, mapsLib, routesLib, w1Key, w2Key, inTransitCount]);

  // Draw W2 -> Job Site dashed connectors
  useEffect(() => {
    jobLinesRef.current.forEach((l) => l.setMap(null));
    jobLinesRef.current = [];
    if (!map || !window.google?.maps || !showJobs || !w2Loc) return;

    jobLinesRef.current = jobSites.map((j) => {
      const line = new window.google.maps.Polyline({
        path: [
          { lat: w2Loc.latitude, lng: w2Loc.longitude },
          { lat: j.latitude, lng: j.longitude },
        ],
        geodesic: true,
        strokeColor: '#475569',
        strokeOpacity: 0,
        icons: [
          {
            icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.55, scale: 2, strokeColor: '#475569' },
            offset: '0',
            repeat: '12px',
          },
        ],
        map,
      });
      return line;
    });

    return () => {
      jobLinesRef.current.forEach((l) => l.setMap(null));
      jobLinesRef.current = [];
    };
  }, [map, showJobs, w2Key, jobSites]);

  const k = ws?.kpis || {};
  const w1Avail = Math.max(0, (k.totalInWh1 ?? 0) - inTransitQty);
  const w2Avail = Math.max(0, (k.totalInWh2 ?? 0) - (k.totalReservedQty ?? 0) - (k.totalUsedQty ?? 0));

  const transitMidpoint = w1Loc && w2Loc
    ? { lat: (w1Loc.latitude + w2Loc.latitude) / 2, lng: (w1Loc.longitude + w2Loc.longitude) / 2 }
    : null;

  return (
    <div className={`relative w-full ${heightClass}`}>
      <Map
        defaultCenter={DEFAULT_CENTER}
        defaultZoom={5}
        mapId={MAP_ID}
        gestureHandling="greedy"
        disableDefaultUI={false}
        streetViewControl={false}
        mapTypeControl={false}
        className="w-full h-full"
        attributionControl
      >
        {showWarehouses && w1Loc && (
          <AdvancedMarker
            position={{ lat: w1Loc.latitude, lng: w1Loc.longitude }}
            onClick={() => onSelectPin({ type: 'w1' })}
            title={w1Loc.label || 'Warehouse 1'}
          >
            <div className="flex items-center gap-1.5 rounded-full bg-blue-700 px-2.5 py-1 text-[11px] font-bold text-white shadow-md border border-white">
              <WarehouseIcon size={12} />
              <span>W1</span>
            </div>
          </AdvancedMarker>
        )}

        {showWarehouses && w2Loc && (
          <AdvancedMarker
            position={{ lat: w2Loc.latitude, lng: w2Loc.longitude }}
            onClick={() => onSelectPin({ type: 'w2' })}
            title={w2Loc.label || 'Warehouse 2'}
          >
            <div className="flex items-center gap-1.5 rounded-full bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white shadow-md border border-white">
              <WarehouseIcon size={12} />
              <span>W2</span>
            </div>
          </AdvancedMarker>
        )}

        {showWarehouses && extraWarehouses.map((ew) => (
          <AdvancedMarker
            key={`ew-${ew.id}`}
            position={{ lat: ew.latitude, lng: ew.longitude }}
            onClick={() => onSelectPin({ type: 'extra_wh', whId: ew.id })}
            title={ew.label}
          >
            <div className="flex items-center gap-1 rounded-full bg-indigo-700 px-2 py-0.5 text-[10px] font-bold text-white shadow border border-white">
              <WarehouseIcon size={10} />
              <span>{ew.code || 'AUX'}</span>
            </div>
          </AdvancedMarker>
        ))}

        {showJobs && jobSites.map((j) => (
          <AdvancedMarker
            key={j.jobId}
            position={{ lat: j.latitude, lng: j.longitude }}
            onClick={() => onSelectPin({ type: 'job', jobId: j.jobId })}
            title={`${j.jobNumber} · ${j.siteLabel || j.clientName}`}
          >
            <div className="flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-white shadow border border-white">
              <Briefcase size={10} />
              <span className="font-mono">{j.jobNumber}</span>
            </div>
          </AdvancedMarker>
        ))}

        {selectedPin?.type === 'w1' && w1Loc && (
          <InfoWindow
            position={{ lat: w1Loc.latitude, lng: w1Loc.longitude }}
            onCloseClick={() => onSelectPin(null)}
          >
            <div className="min-w-[210px] p-1 text-xs text-slate-800 space-y-1.5">
              <div className="font-bold text-blue-700">{w1Loc.label || ws?.warehouses?.wh1Name || 'Warehouse 1'}</div>
              {w1Loc.addressNote && <div className="text-[11px] text-slate-500">{w1Loc.addressNote}</div>}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-slate-200 font-mono tabular-nums text-[11px]">
                <span className="text-slate-500">Total Stock:</span><span className="font-bold text-right">{(k.totalInWh1 ?? 0).toLocaleString()}</span>
                <span className="text-slate-500">In Transit:</span><span className="font-bold text-amber-700 text-right">{inTransitQty.toLocaleString()}</span>
                <span className="text-slate-500">Available:</span><span className="font-bold text-right">{w1Avail.toLocaleString()}</span>
                <span className="text-slate-500">Items:</span><span className="font-bold text-right">{k.totalMaterialItems ?? 0}</span>
              </div>
              <Link to="/wm/warehouse-1" className="inline-block pt-1 text-[11px] font-bold text-blue-700 hover:underline">
                Open Warehouse 1 →
              </Link>
            </div>
          </InfoWindow>
        )}

        {selectedPin?.type === 'w2' && w2Loc && (
          <InfoWindow
            position={{ lat: w2Loc.latitude, lng: w2Loc.longitude }}
            onCloseClick={() => onSelectPin(null)}
          >
            <div className="min-w-[210px] p-1 text-xs text-slate-800 space-y-1.5">
              <div className="font-bold text-emerald-700">{w2Loc.label || ws?.warehouses?.wh2Name || 'Warehouse 2'}</div>
              {w2Loc.addressNote && <div className="text-[11px] text-slate-500">{w2Loc.addressNote}</div>}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-slate-200 font-mono tabular-nums text-[11px]">
                <span className="text-slate-500">Received:</span><span className="font-bold text-right">{(k.totalInWh2 ?? 0).toLocaleString()}</span>
                <span className="text-slate-500">Reserved:</span><span className="font-bold text-right">{(k.totalReservedQty ?? 0).toLocaleString()}</span>
                <span className="text-slate-500">Used:</span><span className="font-bold text-right">{(k.totalUsedQty ?? 0).toLocaleString()}</span>
                <span className="text-slate-500">Unused:</span><span className="font-bold text-right">{(k.totalUnusedQty ?? 0).toLocaleString()}</span>
                <span className="text-slate-500">Available:</span><span className="font-bold text-right">{w2Avail.toLocaleString()}</span>
              </div>
              <Link to="/wm/warehouse-2" className="inline-block pt-1 text-[11px] font-bold text-emerald-700 hover:underline">
                Open Warehouse 2 →
              </Link>
            </div>
          </InfoWindow>
        )}

        {selectedPin?.type === 'extra_wh' && (() => {
          const ew = extraWarehouses.find((w) => w.id === selectedPin.whId);
          if (!ew) return null;
          return (
            <InfoWindow
              position={{ lat: ew.latitude, lng: ew.longitude }}
              onCloseClick={() => onSelectPin(null)}
            >
              <div className="min-w-[190px] p-1 text-xs text-slate-800 space-y-1">
                <div className="font-bold text-indigo-700">{ew.label}</div>
                <div className="text-[10px] text-slate-500">{ew.code} · {ew.warehouseRole}</div>
                {ew.addressNote && <div className="text-[11px] text-slate-600">{ew.addressNote}</div>}
              </div>
            </InfoWindow>
          );
        })()}

        {selectedPin?.type === 'transit' && transitMidpoint && (
          <InfoWindow position={transitMidpoint} onCloseClick={() => onSelectPin(null)}>
            <div className="min-w-[200px] p-1 text-xs text-slate-800 space-y-1.5">
              <div className="font-bold text-amber-700">W1 → W2 Transfer Corridor</div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 pt-1 border-t border-slate-200 font-mono tabular-nums text-[11px]">
                <span className="text-slate-500">In Transit:</span><span className="font-bold text-right">{inTransitCount} handovers</span>
                <span className="text-slate-500">Total Qty:</span><span className="font-bold text-right">{inTransitQty.toLocaleString()}</span>
                {routeMeta?.distanceKm && (
                  <>
                    <span className="text-slate-500">Distance:</span><span className="font-bold text-right">{routeMeta.distanceKm} km</span>
                  </>
                )}
                {routeMeta?.durationMin != null && (
                  <>
                    <span className="text-slate-500">Est. Drive:</span><span className="font-bold text-right">{routeMeta.durationMin} min</span>
                  </>
                )}
              </div>
              <Link to="/wm/handovers" className="inline-block pt-1 text-[11px] font-bold text-blue-700 hover:underline">
                View Handovers →
              </Link>
            </div>
          </InfoWindow>
        )}

        {selectedPin?.type === 'job' && (() => {
          const job = jobSites.find((j) => j.jobId === selectedPin.jobId);
          if (!job) return null;
          return (
            <InfoWindow
              position={{ lat: job.latitude, lng: job.longitude }}
              onCloseClick={() => onSelectPin(null)}
            >
              <div className="min-w-[220px] max-w-[260px] p-1 text-xs text-slate-800 space-y-1.5">
                <div className="font-bold text-slate-900">{job.jobNumber} · {job.siteLabel || job.clientName}</div>
                <div className="text-[11px] text-slate-500">{job.panelName} · {job.status}</div>
                <div className="grid grid-cols-3 gap-1 pt-1 border-t border-slate-200 font-mono tabular-nums text-[11px]">
                  <div><span className="text-slate-400 block text-[10px]">Res</span><b>{job.reservedQty}</b></div>
                  <div><span className="text-slate-400 block text-[10px]">Used</span><b>{job.usedQty}</b></div>
                  <div><span className="text-slate-400 block text-[10px]">Unused</span><b>{job.unusedQty}</b></div>
                </div>
                {job.materials?.length > 0 && (
                  <div className="pt-1 border-t border-slate-100 space-y-0.5 max-h-24 overflow-y-auto">
                    {job.materials.slice(0, 5).map((m) => (
                      <div key={m.materialId} className="flex justify-between text-[10px] text-slate-600">
                        <span className="truncate pr-2">{m.materialName}</span>
                        <span className="font-mono tabular-nums shrink-0">{m.reservedQty} {m.unit}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </InfoWindow>
          );
        })()}
      </Map>

      {/* Guided empty state overlay when no coordinates are saved yet */}
      {!w1Loc && !w2Loc && extraWarehouses.length === 0 && jobSites.length === 0 && (
        <div className="absolute inset-0 bg-white/85 backdrop-blur-[1px] flex flex-col items-center justify-center text-center px-6">
          <MapPin size={26} className="text-slate-400 mb-2" />
          <p className="text-sm font-semibold text-slate-800">No Warehouse or Job Site Pins Set</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Warehouse and job site map pins have not been configured yet by Warehouse Admin.
          </p>
        </div>
      )}
    </div>
  );
}

export default function WmTrackingMapCard({
  ws,
  isAdmin,
  onOpenExpand,
  onOpenEdit,
  layer,
  onChangeLayer,
  selectedPin,
  onSelectPin,
}) {
  const layers = [
    ['all', 'All Layers'],
    ['warehouses', 'Warehouses'],
    ['jobs', 'Job Sites'],
  ];

  const pinnedJobsCount = (ws?.locations?.jobSites || []).filter(
    (j) => j.latitude != null && j.longitude != null
  ).length;
  const w1Name = ws?.locations?.warehouses?.w1?.label || ws?.warehouses?.wh1Name || 'Warehouse 1';
  const w2Name = ws?.locations?.warehouses?.w2?.label || ws?.warehouses?.wh2Name || 'Warehouse 2';

  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Warehouse &amp; Material Tracking Map</h2>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {w1Name} · {w2Name} · {pinnedJobsCount} Job Sites
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {layers.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeLayer(key)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  layer === key
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenExpand}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Maximize2 size={13} /> Expand Map
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil size={13} /> Edit Locations
            </button>
          )}
        </div>
      </div>

      <WmInteractiveMap
        ws={ws}
        layer={layer}
        selectedPin={selectedPin}
        onSelectPin={onSelectPin}
        isAdmin={isAdmin}
        onOpenEdit={onOpenEdit}
      />
    </div>
  );
}
