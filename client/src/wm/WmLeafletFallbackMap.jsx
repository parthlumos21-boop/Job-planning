import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Pencil } from 'lucide-react';

const DEFAULT_CENTER = [22.5, 78.5];

function makeBadgeIcon(html) {
  return L.divIcon({
    className: 'wm-leaflet-badge',
    html,
    iconSize: null,
    iconAnchor: [18, 14],
  });
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pinKeyFor(pin) {
  if (!pin) return null;
  if (pin.type === 'job' && pin.jobId != null) return `job:${pin.jobId}`;
  if (pin.type === 'extra_wh' && pin.whId != null) return `extra_wh:${pin.whId}`;
  return pin.type || null;
}

export function WmLeafletTrackingMap({
  ws,
  layer,
  selectedPin,
  onSelectPin,
  focusTarget,
  isAdmin = false,
  onOpenEdit,
  heightClass = 'h-[380px] min-h-[380px]',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const markerMapRef = useRef(new Map());
  const lastBoundsKeyRef = useRef('');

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

  const inTransitCount = ws?.badges?.inTransit ?? 0;
  const inTransitQty = ws?.badges?.inTransitQty ?? 0;
  const k = ws?.kpis || {};
  const w1Avail = Math.max(0, (k.totalInWh1 ?? 0) - inTransitQty);
  const w2Avail = Math.max(0, (k.totalInWh2 ?? 0) - (k.totalReservedQty ?? 0) - (k.totalUsedQty ?? 0));

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: 5,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const timer = setTimeout(() => map.invalidateSize(), 150);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.invalidateSize();
      });
      ro.observe(el);
    }

    return () => {
      clearTimeout(timer);
      if (ro) ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markerMapRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.panTo([focusTarget.lat, focusTarget.lng]);
    if (map.getZoom() < 11) {
      map.setZoom(12);
    }
  }, [focusTarget]);

  // Render markers and polylines without clearing on popup/pin selection
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    markerMapRef.current.clear();
    const pts = [];

    if (showWarehouses && w1Loc) {
      const pos = [w1Loc.latitude, w1Loc.longitude];
      pts.push(pos);
      const marker = L.marker(pos, {
        icon: makeBadgeIcon(
          '<div style="background:#1d4ed8;color:#fff;padding:3px 9px;border-radius:9999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap;">W1</div>'
        ),
      });
      marker.bindPopup(
        `<div style="min-width:190px;font-size:12px;">
          <div style="font-weight:700;color:#1d4ed8;">${escapeHtml(w1Loc.label || ws?.warehouses?.wh1Name || 'Warehouse 1')}</div>
          ${w1Loc.addressNote ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(w1Loc.addressNote)}</div>` : ''}
          <div style="margin-top:6px;border-top:1px solid #e2e8f0;padding-top:4px;font-family:monospace;font-size:11px;">
            <div>Total Stock: <b>${(k.totalInWh1 ?? 0).toLocaleString()}</b></div>
            <div>In Transit: <b style="color:#b45309;">${inTransitQty.toLocaleString()}</b></div>
            <div>Available: <b>${w1Avail.toLocaleString()}</b></div>
            <div>Items: <b>${k.totalMaterialItems ?? 0}</b></div>
          </div>
        </div>`
      );
      marker.on('click', () => onSelectPin({ type: 'w1' }));
      marker.addTo(group);
      markerMapRef.current.set('w1', marker);
    }

    if (showWarehouses && w2Loc) {
      const pos = [w2Loc.latitude, w2Loc.longitude];
      pts.push(pos);
      const marker = L.marker(pos, {
        icon: makeBadgeIcon(
          '<div style="background:#047857;color:#fff;padding:3px 9px;border-radius:9999px;font-size:11px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap;">W2</div>'
        ),
      });
      marker.bindPopup(
        `<div style="min-width:190px;font-size:12px;">
          <div style="font-weight:700;color:#047857;">${escapeHtml(w2Loc.label || ws?.warehouses?.wh2Name || 'Warehouse 2')}</div>
          ${w2Loc.addressNote ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">${escapeHtml(w2Loc.addressNote)}</div>` : ''}
          <div style="margin-top:6px;border-top:1px solid #e2e8f0;padding-top:4px;font-family:monospace;font-size:11px;">
            <div>Received: <b>${(k.totalInWh2 ?? 0).toLocaleString()}</b></div>
            <div>Reserved: <b>${(k.totalReservedQty ?? 0).toLocaleString()}</b></div>
            <div>Used: <b>${(k.totalUsedQty ?? 0).toLocaleString()}</b></div>
            <div>Unused: <b>${(k.totalUnusedQty ?? 0).toLocaleString()}</b></div>
            <div>Available: <b>${w2Avail.toLocaleString()}</b></div>
          </div>
        </div>`
      );
      marker.on('click', () => onSelectPin({ type: 'w2' }));
      marker.addTo(group);
      markerMapRef.current.set('w2', marker);
    }

    if (showWarehouses) {
      extraWarehouses.forEach((ew) => {
        const pos = [ew.latitude, ew.longitude];
        pts.push(pos);
        const marker = L.marker(pos, {
          icon: makeBadgeIcon(
            `<div style="background:#4338ca;color:#fff;padding:3px 8px;border-radius:9999px;font-size:10px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap;">${escapeHtml(ew.code || 'AUX')}</div>`
          ),
        });
        marker.bindPopup(
          `<div style="min-width:185px;font-size:12px;">
            <div style="font-weight:700;color:#4338ca;">${escapeHtml(ew.label)}</div>
            <div style="font-size:10px;color:#64748b;">${escapeHtml(ew.code)} · ${escapeHtml(ew.warehouseRole || 'AUXILIARY')}</div>
            ${ew.addressNote ? `<div style="font-size:11px;color:#475569;margin-top:4px;">${escapeHtml(ew.addressNote)}</div>` : ''}
          </div>`
        );
        marker.on('click', () => onSelectPin({ type: 'extra_wh', whId: ew.id }));
        marker.addTo(group);
        markerMapRef.current.set(`extra_wh:${ew.id}`, marker);
      });
    }

    if (showJobs) {
      jobSites.forEach((j) => {
        const pos = [j.latitude, j.longitude];
        pts.push(pos);
        if (w2Loc) {
          L.polyline([[w2Loc.latitude, w2Loc.longitude], pos], {
            color: '#475569',
            weight: 1.5,
            dashArray: '5, 6',
            opacity: 0.55,
          }).addTo(group);
        }
        const marker = L.marker(pos, {
          icon: makeBadgeIcon(
            `<div style="background:#1e293b;color:#fff;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:700;border:1.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.25);white-space:nowrap;">${escapeHtml(j.jobNumber)}</div>`
          ),
        });
        marker.bindPopup(
          `<div style="min-width:200px;font-size:12px;">
            <div style="font-weight:700;color:#0f172a;">${escapeHtml(j.jobNumber)} · ${escapeHtml(j.siteLabel || j.clientName)}</div>
            <div style="font-size:11px;color:#64748b;">${escapeHtml(j.panelName)} · ${escapeHtml(j.status)}</div>
            <div style="margin-top:6px;border-top:1px solid #e2e8f0;padding-top:4px;font-family:monospace;font-size:11px;">
              Res: <b>${j.reservedQty}</b> · Used: <b>${j.usedQty}</b> · Unused: <b>${j.unusedQty}</b>
            </div>
          </div>`
        );
        marker.on('click', () => onSelectPin({ type: 'job', jobId: j.jobId }));
        marker.addTo(group);
        markerMapRef.current.set(`job:${j.jobId}`, marker);
      });
    }

    const boundsKey = pts.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');
    if (boundsKey && boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      if (pts.length === 1) {
        map.setView(pts[0], 12);
      } else if (pts.length > 1) {
        map.fitBounds(L.latLngBounds(pts), { padding: [48, 48] });
      }
    }
  }, [ws, layer, showWarehouses, showJobs, w1Loc, w2Loc, extraWarehouses, jobSites]);

  // Open popup when selectedPin changes without rebuilding layers
  useEffect(() => {
    const key = pinKeyFor(selectedPin);
    if (!key) return;
    const marker = markerMapRef.current.get(key);
    if (marker) {
      marker.openPopup();
    }
  }, [selectedPin]);

  const noPins = !w1Loc && !w2Loc && extraWarehouses.length === 0 && jobSites.length === 0;

  return (
    <div className={`relative w-full ${heightClass}`}>
      <div ref={containerRef} className="w-full h-full z-0" />
      {noPins && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[400] max-w-md w-[92%]">
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-md">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <MapPin size={15} className="shrink-0 text-blue-700" />
              <span>No warehouse or job site pins saved yet.</span>
            </div>
            {isAdmin && onOpenEdit && (
              <button
                type="button"
                onClick={onOpenEdit}
                className="inline-flex items-center gap-1 rounded-md bg-blue-700 hover:bg-blue-800 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                <Pencil size={11} /> Set Warehouse Locations
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function WmLeafletPickerMap({ lat, lng, hasValidPin, onPick }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;
    const center = hasValidPin ? [lat, lng] : [23.0225, 72.5714];
    const map = L.map(el, {
      center,
      zoom: hasValidPin ? 13 : 5,
      zoomControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    map.on('click', (ev) => {
      onPick(ev.latlng.lat, ev.latlng.lng);
    });
    mapRef.current = map;

    const timer = setTimeout(() => map.invalidateSize(), 150);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(el);
    }

    return () => {
      clearTimeout(timer);
      if (ro) ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
    if (hasValidPin) {
      const m = L.marker([lat, lng], {
        icon: makeBadgeIcon(
          '<div style="background:#1d4ed8;color:#fff;width:20px;height:20px;border-radius:9999px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);"></div>'
        ),
      }).addTo(map);
      markerRef.current = m;
      map.panTo([lat, lng]);
    } else {
      map.setView([23.0225, 72.5714], 5);
    }
  }, [lat, lng, hasValidPin]);

  return (
    <div className="h-48 w-full rounded-lg border border-slate-200 overflow-hidden relative">
      <div ref={containerRef} className="w-full h-full z-0" />
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded bg-white/90 px-2 py-0.5 text-[10px] font-medium text-slate-700 border border-slate-200">
        Click anywhere on map to drop pin
      </div>
    </div>
  );
}
