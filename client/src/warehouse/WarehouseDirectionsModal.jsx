import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  X,
  Navigation,
  MapPin,
  ExternalLink,
  Search,
  ZoomIn,
  ZoomOut,
  Crosshair,
} from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function WarehouseDirectionsModal({ warehouse, warehouses = [], onClose }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const overlayLayerRef = useRef(null);

  const [origin, setOrigin] = useState(null);
  const [originLabel, setOriginLabel] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [routeInfo, setRouteInfo] = useState(null);

  const applyOrigin = (lat, lng, label) => {
    setOrigin({ lat: Number(lat), lng: Number(lng) });
    setOriginLabel(label);
  };

  useEffect(() => {
    if (!warehouse) return;
    setOrigin(null);
    setOriginLabel('');
    setRouteInfo(null);
    setSuggestions([]);
    setManualQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse?.id]);

  // Fetch driving route only when user picks/searches a starting point
  useEffect(() => {
    if (!warehouse || !origin) return;
    let active = true;
    warehouseApi
      .getDirectionsRoute({
        originLat: origin.lat,
        originLng: origin.lng,
        destLat: warehouse.latitude,
        destLng: warehouse.longitude,
      })
      .then((res) => {
        if (active) setRouteInfo(res);
      })
      .catch(() => {
        if (active) setRouteInfo(null);
      });
    return () => { active = false; };
  }, [warehouse?.id, warehouse?.latitude, warehouse?.longitude, origin]);

  // Initialize Leaflet map ONCE per warehouse.id open
  useEffect(() => {
    if (!warehouse || !mapRef.current) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      overlayLayerRef.current = null;
    }

    const dest = [Number(warehouse.latitude), Number(warehouse.longitude)];
    const map = L.map(mapRef.current, { center: dest, zoom: 13, zoomControl: false });

    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    });
    let fallbackAdded = false;
    osmLayer.on('tileerror', () => {
      if (!fallbackAdded) {
        fallbackAdded = true;
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; CartoDB',
          maxZoom: 19,
        }).addTo(map);
      }
    });
    osmLayer.addTo(map);

    overlayLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      applyOrigin(lat, lng, `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
      try {
        const rev = await warehouseApi.geocodeReverse(lat, lng);
        if (rev?.city || rev?.displayName) {
          applyOrigin(lat, lng, rev.city || rev.displayName.split(',')[0]);
        }
      } catch {
        // ignore reverse geocode error
      }
    });

    mapInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      overlayLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse?.id]);

  // Update markers & route polyline on persistent overlay layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = overlayLayerRef.current;
    if (!warehouse || !map || !layer) return;

    layer.clearLayers();
    const dest = [Number(warehouse.latitude), Number(warehouse.longitude)];
    const fullAddress = [warehouse.address, warehouse.city, warehouse.state, warehouse.pincode]
      .filter(Boolean)
      .join(', ');

    L.circleMarker(dest, {
      radius: 15,
      fillColor: '#C8102E',
      color: '#C8102E',
      weight: 1,
      opacity: 0.4,
      fillOpacity: 0.15,
    }).addTo(layer);

    L.circleMarker(dest, {
      radius: 9,
      fillColor: '#C8102E',
      color: '#FFFFFF',
      weight: 2.5,
      fillOpacity: 0.98,
    })
      .bindTooltip(`Swati Switchgears — ${warehouse.name}`, {
        permanent: true,
        direction: 'top',
        offset: [0, -8],
      })
      .bindPopup(
        `<strong>Swati Switchgears — ${warehouse.name}</strong><br/>${fullAddress}<br/>GPS: ${dest[0].toFixed(5)}, ${dest[1].toFixed(5)}`
      )
      .addTo(layer);

    if (origin) {
      const origPt = [origin.lat, origin.lng];
      L.circleMarker(origPt, {
        radius: 14,
        fillColor: '#2563EB',
        color: '#2563EB',
        weight: 1,
        opacity: 0.4,
        fillOpacity: 0.15,
      }).addTo(layer);

      L.circleMarker(origPt, {
        radius: 8,
        fillColor: '#2563EB',
        color: '#FFFFFF',
        weight: 2.5,
        fillOpacity: 0.98,
      })
        .bindTooltip(originLabel || 'Origin', {
          permanent: true,
          direction: 'top',
          offset: [0, -8],
        })
        .bindPopup(`<strong>Origin</strong><br/>${originLabel || 'Selected Point'}`)
        .addTo(layer);

      const hasRoute = Boolean(routeInfo?.polyline?.length && routeInfo.polyline.length > 2);
      const pts = hasRoute ? routeInfo.polyline : [origPt, dest];
      const line = L.polyline(pts, {
        color: '#2563EB',
        weight: 5,
        opacity: 0.9,
        dashArray: hasRoute ? undefined : '6, 6',
      }).addTo(layer);

      setTimeout(() => {
        map.invalidateSize();
        map.fitBounds(line.getBounds(), { padding: [45, 45] });
      }, 100);
    } else {
      setTimeout(() => {
        map.invalidateSize();
        map.setView(dest, 13);
      }, 100);
    }
  }, [warehouse, origin, originLabel, routeInfo]);

  // Search Auto-Detect
  useEffect(() => {
    const q = manualQuery.trim();
    if (q.length < 3) {
      setSuggestions([]);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const list = await warehouseApi.geocodeSearch(q);
        if (!active) return;
        setSuggestions(list);
        if (list.length > 0) {
          const top = list[0];
          applyOrigin(top.latitude, top.longitude, top.city || top.displayName.split(',')[0]);
        }
      } catch {
        if (active) setSuggestions([]);
      }
    }, 500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [manualQuery]);

  if (!warehouse) return null;

  const fullDestAddress = [warehouse.address, warehouse.city, warehouse.state, warehouse.pincode]
    .filter(Boolean)
    .join(', ');
  const destQuery = encodeURIComponent(
    fullDestAddress ? `Swati Switchgears, ${fullDestAddress}` : `${warehouse.latitude},${warehouse.longitude}`
  );
  const googleMapsSearchUrl = `https://www.google.com/maps/search/?api=1&query=${destQuery}`;
  const googleMapsDirUrl = origin
    ? `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destQuery}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destQuery}`;

  const otherWarehouses = warehouses.filter((w) => w.id !== warehouse.id);

  const handleCenter = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.invalidateSize();
    const dest = [Number(warehouse.latitude), Number(warehouse.longitude)];
    if (origin) {
      map.fitBounds(L.latLngBounds([origin.lat, origin.lng], dest), { padding: [45, 45] });
    } else {
      map.setView(dest, 13);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Navigation size={16} className="text-[#C8102E]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">Directions to {warehouse.name}</h3>
              <p className="text-[11px] text-slate-500">
                {origin ? `From ${originLabel}` : 'Search a starting location or open directly in Google Maps'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {/* Destination Point Card Only */}
          <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#C8102E]">
                <span className="w-2 h-2 rounded-full bg-[#C8102E]" /> Destination Point
              </div>
              {routeInfo?.distanceKm != null && (
                <span className="text-[11px] font-bold text-slate-800">
                  {routeInfo.distanceKm} km • ~{routeInfo.durationMin} min
                </span>
              )}
            </div>
            <div className="font-bold text-slate-900 mt-0.5">
              Swati Switchgears — {warehouse.name}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              {fullDestAddress || '—'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Search starting location, city or area (optional)..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300"
              />
              {suggestions.length > 1 && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                  {suggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        applyOrigin(s.latitude, s.longitude, s.city || s.displayName.split(',')[0]);
                        setManualQuery('');
                        setSuggestions([]);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-0 cursor-pointer flex items-start gap-2"
                    >
                      <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                      <span className="text-slate-700">{s.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {otherWarehouses.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const chosen = otherWarehouses.find((w) => String(w.id) === e.target.value);
                  if (chosen) applyOrigin(chosen.latitude, chosen.longitude, chosen.name);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold text-[11px]"
              >
                <option value="">From Warehouse...</option>
                {otherWarehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="relative">
            <div className="absolute top-2.5 right-2.5 z-[400] flex flex-col gap-1">
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomIn()}
                title="Zoom In"
                className="p-1.5 rounded bg-white border border-slate-300 shadow-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ZoomIn size={13} />
              </button>
              <button
                type="button"
                onClick={() => mapInstanceRef.current?.zoomOut()}
                title="Zoom Out"
                className="p-1.5 rounded bg-white border border-slate-300 shadow-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ZoomOut size={13} />
              </button>
              <button
                type="button"
                onClick={handleCenter}
                title="Center Map"
                className="p-1.5 rounded bg-white border border-slate-300 shadow-xs text-[#C8102E] hover:bg-slate-50 cursor-pointer"
              >
                <Crosshair size={13} />
              </button>
            </div>
            <div ref={mapRef} className="w-full h-64 rounded-lg border border-slate-200 z-0" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
            >
              Close
            </button>
            <div className="flex items-center gap-2">
              <a
                href={googleMapsSearchUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold"
              >
                <MapPin size={13} className="text-[#C8102E]" /> View Pin on Google Maps
              </a>
              <a
                href={googleMapsDirUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold"
              >
                <ExternalLink size={13} /> Open in Google Maps
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
