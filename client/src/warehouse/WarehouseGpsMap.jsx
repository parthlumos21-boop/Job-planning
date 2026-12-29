import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Navigation,
  Eye,
  Edit3,
  Search,
  MapPin,
  LocateFixed,
  Package,
  Trash2,
  Crosshair,
} from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function WarehouseGpsMap({
  warehouses = [],
  materials = [],
  locationRows = [],
  selectedId,
  trackedMaterialId,
  onTrackMaterial,
  onSelectWarehouse,
  onAddWarehouse,
  onEditWarehouse,
  onDeleteWarehouse,
  onViewDetails,
  onDirections,
  isAdmin = false,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const searchLayerRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [searchedPin, setSearchedPin] = useState(null);

  const selectedWh = warehouses.find((w) => w.id === selectedId) || warehouses[0] || null;

  // Map of warehouseId -> inventory row for the currently tracked material
  const trackedByWh = {};
  if (trackedMaterialId) {
    locationRows
      .filter((r) => String(r.materialId) === String(trackedMaterialId))
      .forEach((r) => {
        trackedByWh[r.warehouseId] = r;
      });
  }
  const trackedMaterial = materials.find((m) => String(m.id) === String(trackedMaterialId));

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [22.3, 72.3],
      zoom: 7,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 18,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    searchLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      searchLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = [];

    warehouses.forEach((wh) => {
      const lat = Number(wh.latitude);
      const lng = Number(wh.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;

      const trackedRow = trackedByWh[wh.id];
      const isDimmed = Boolean(trackedMaterialId && (!trackedRow || trackedRow.totalQty <= 0));
      const color = isDimmed ? '#CBD5E1' : (wh.isActive ? (wh.markerColor || '#C8102E') : '#94A3B8');
      const isSelected = selectedWh?.id === wh.id;

      if (!isDimmed) bounds.push([lat, lng]);

      const marker = L.circleMarker([lat, lng], {
        radius: trackedRow ? 11 : (isSelected ? 10 : 8),
        fillColor: color,
        color: trackedRow ? '#0F172A' : '#FFFFFF',
        weight: isSelected || trackedRow ? 3 : 2,
        opacity: isDimmed ? 0.55 : 1,
        fillOpacity: isDimmed ? 0.45 : 0.95,
      });

      const tooltipText = trackedRow
        ? `${wh.name}: ${trackedRow.availableQty} ${trackedRow.unit} avail`
        : `${wh.name}${wh.city ? ` (${wh.city})` : ''} • Stock: ${Number(wh.totalStockQty || 0).toLocaleString()}`;
      marker.bindTooltip(tooltipText, { direction: 'top', offset: [0, -6] });
      marker.on('click', () => onSelectWarehouse?.(wh.id));
      marker.addTo(layer);
    });

    if (bounds.length > 0 && !searchedPin) {
      if (selectedId) {
        const sel = warehouses.find((w) => w.id === selectedId);
        const sLat = Number(sel?.latitude);
        const sLng = Number(sel?.longitude);
        if (sel && !Number.isNaN(sLat) && !Number.isNaN(sLng)) {
          map.flyTo([sLat, sLng], Math.max(map.getZoom(), 11), { duration: 0.45 });
        } else {
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: 10 });
        }
      } else {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 10 });
      }
    }
    setTimeout(() => map.invalidateSize(), 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouses, selectedId, selectedWh?.id, trackedMaterialId, locationRows]);

  const handleFitAll = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const pts = warehouses
      .map((w) => [Number(w.latitude), Number(w.longitude)])
      .filter(([la, ln]) => !Number.isNaN(la) && !Number.isNaN(ln));
    if (pts.length > 0) {
      setSearchedPin(null);
      map.fitBounds(pts, { padding: [32, 32], maxZoom: 10 });
    }
  };

  useEffect(() => {
    const map = mapInstanceRef.current;
    const sLayer = searchLayerRef.current;
    if (!map || !sLayer) return;
    sLayer.clearLayers();
    if (searchedPin) {
      L.circleMarker([searchedPin.lat, searchedPin.lng], {
        radius: 9,
        fillColor: '#7C3AED',
        color: '#FFFFFF',
        weight: 2,
        fillOpacity: 0.95,
      })
        .bindTooltip(searchedPin.label || 'Searched Location', { permanent: true, direction: 'top' })
        .addTo(sLayer);
      map.setView([searchedPin.lat, searchedPin.lng], 13);
    }
  }, [searchedPin]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (map) {
      setTimeout(() => map.invalidateSize(), 150);
    }
  }, [isFullscreen]);

  // Debounced address + warehouse search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const localMatches = warehouses
      .filter((w) =>
        `${w.name} ${w.address} ${w.city} ${w.pincode}`.toLowerCase().includes(q.toLowerCase())
      )
      .map((w) => ({
        isLocalWarehouse: true,
        warehouseId: w.id,
        displayName: `${w.name} — ${w.address}, ${w.city}`,
        latitude: w.latitude,
        longitude: w.longitude,
      }));

    const timer = setTimeout(async () => {
      try {
        const remote = await warehouseApi.geocodeSearch(q);
        setSuggestions([...localMatches, ...remote]);
      } catch {
        setSuggestions(localMatches);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, warehouses]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setSearchedPin({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        label: 'Your Current Location',
      });
    });
  };

  return (
    <div
      className={`bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-col ${
        isFullscreen ? 'fixed inset-4 z-50' : 'h-full'
      }`}
    >
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Gujarat Warehouse Locations</h2>
          <p className="text-[11px] text-slate-500">
            {warehouses.filter((w) => w.isActive).length} active / {warehouses.length} total • Live GPS &amp; stock tracker
          </p>
        </div>
        <div className="flex items-center gap-1">
          {isAdmin && (
            <button
              type="button"
              onClick={() => onAddWarehouse?.(searchedPin)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#C8102E] hover:bg-[#A60D25] text-white text-[11px] font-semibold cursor-pointer"
            >
              <Plus size={12} /> Add Warehouse
            </button>
          )}
          <button
            type="button"
            onClick={handleFitAll}
            title="Fit All Warehouses"
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Crosshair size={13} />
          </button>
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.zoomIn()}
            title="Zoom In"
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => mapInstanceRef.current?.zoomOut()}
            title="Zoom Out"
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>

      {/* Direct Location Search + Material GPS Tracker */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mt-2.5 text-xs">
        <div className="sm:col-span-7 relative">
          <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search warehouse, address, area, city or PIN code..."
            className="w-full pl-7 pr-8 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C8102E]"
          />
          <button
            type="button"
            onClick={handleUseMyLocation}
            title="Use My Current GPS Location"
            className="absolute right-2 top-1.5 text-slate-400 hover:text-[#C8102E] cursor-pointer"
          >
            <LocateFixed size={14} />
          </button>

          {suggestions.length > 0 && (
            <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    if (s.isLocalWarehouse) {
                      onSelectWarehouse?.(s.warehouseId);
                      mapInstanceRef.current?.setView([s.latitude, s.longitude], 12);
                    } else {
                      setSearchedPin({
                        lat: s.latitude,
                        lng: s.longitude,
                        label: s.displayName.split(',')[0],
                        address: s.displayName,
                        city: s.city,
                      });
                    }
                    setSuggestions([]);
                    setSearchQuery('');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50 border-b border-slate-100 last:border-0 flex items-start gap-2 cursor-pointer"
                >
                  <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                  <span className="text-slate-700 text-[11px]">{s.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sm:col-span-5 relative">
          <Package size={13} className="absolute left-2.5 top-2 text-slate-400 pointer-events-none" />
          <select
            value={trackedMaterialId || ''}
            onChange={(e) => onTrackMaterial?.(e.target.value)}
            className="w-full pl-7 pr-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#C8102E]"
          >
            <option value="">Track Material on Map (All)</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.sku})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tracked Material Quick Banner */}
      {trackedMaterial && (
        <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-[#C8102E]/5 border border-[#C8102E]/20 text-[11px] flex flex-wrap items-center justify-between gap-2">
          <span className="text-slate-700">
            Tracking <strong>{trackedMaterial.name}</strong>
            {trackedMaterial.defaultPurchaseLocation
              ? ` • Purchase From: ${trackedMaterial.defaultPurchaseLocation}`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => onTrackMaterial?.('')}
            className="text-[#C8102E] font-semibold hover:underline cursor-pointer"
          >
            Clear Filter
          </button>
        </div>
      )}

      <div
        ref={mapContainerRef}
        className={`w-full rounded-lg overflow-hidden border border-slate-200 mt-2.5 z-0 ${
          isFullscreen ? 'flex-1 min-h-[340px]' : 'h-[230px] min-h-[230px]'
        }`}
      />

      {selectedWh && (
        <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: selectedWh.markerColor || '#C8102E' }}
                />
                <span className="font-bold text-slate-900 truncate">{selectedWh.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                    selectedWh.isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {selectedWh.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 truncate mt-0.5">
                {selectedWh.address ? `${selectedWh.address}, ` : ''}{selectedWh.city}
              </p>
              <p className="text-[10px] text-slate-400 font-mono">
                GPS: {Number(selectedWh.latitude).toFixed(4)}, {Number(selectedWh.longitude).toFixed(4)} • Stock:{' '}
                <strong className="text-slate-700">
                  {Number(selectedWh.totalStockQty || 0).toLocaleString()}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onViewDetails?.(selectedWh)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
            >
              <Eye size={12} /> View Details
            </button>
            <button
              type="button"
              onClick={() => onDirections?.(selectedWh)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 text-blue-700 hover:bg-blue-50 text-[11px] font-semibold cursor-pointer"
            >
              <Navigation size={12} /> Directions
            </button>
            {isAdmin && (
              <div className="ml-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEditWarehouse?.(selectedWh)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                >
                  <Edit3 size={12} /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteWarehouse?.(selectedWh)}
                  title="Delete Warehouse"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 border border-rose-200 text-[#C8102E] hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
