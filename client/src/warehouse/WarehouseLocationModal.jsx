import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  X,
  Search,
  MapPin,
  LocateFixed,
  ZoomIn,
  ZoomOut,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

function createPinIcon(color = '#C8102E') {
  return L.divIcon({
    className: 'custom-wh-pin',
    html: `<div style="width:24px;height:24px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
  });
}

function getZoomForMatch(matchType) {
  if (matchType === 'exact' || matchType === 'estate' || matchType === 'manual') return 16;
  if (matchType === 'locality') return 14;
  return 13;
}

export default function WarehouseLocationModal({ open, initialData, initialPin, onClose, onSave }) {
  const pickerMapRef = useRef(null);
  const pickerInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const skipSearchRef = useRef(false);

  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [form, setForm] = useState({
    name: '',
    address: '',
    city: '',
    pincode: '',
    latitude: null,
    longitude: null,
    markerColor: '#C8102E',
    managerUserId: null,
    managerName: '',
    contactPhone: '',
    capacity: 1000,
    capacityUnit: 'units',
    isActive: true,
  });
  const [suggestions, setSuggestions] = useState([]);
  const [locating, setLocating] = useState(false);
  const [matchStatus, setMatchStatus] = useState(null); // { type: 'exact'|'approx'|'none'|'manual', label, mapAddress }
  const [mapSearch, setMapSearch] = useState('');
  const [mapSearchSuggestions, setMapSearchSuggestions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSuggestions([]);
    setMapSearch('');
    setMapSearchSuggestions([]);
    skipSearchRef.current = true;

    if (initialData) {
      const hasCoords = initialData.latitude != null && initialData.longitude != null;
      setLocationConfirmed(hasCoords);
      setMatchStatus(
        hasCoords
          ? { type: 'exact', label: 'Saved warehouse location loaded', mapAddress: '' }
          : null
      );
      setForm({
        name: initialData.name || '',
        address: initialData.address || '',
        city: initialData.city || '',
        pincode: initialData.pincode || '',
        latitude: hasCoords ? Number(initialData.latitude) : null,
        longitude: hasCoords ? Number(initialData.longitude) : null,
        markerColor: initialData.markerColor || '#C8102E',
        managerUserId: initialData.managerUserId || null,
        managerName: initialData.managerName || '',
        contactPhone: initialData.contactPhone || '',
        capacity: Number(initialData.capacity ?? 1000),
        capacityUnit: initialData.capacityUnit || 'units',
        isActive: initialData.isActive !== false,
      });
    } else if (initialPin?.lat != null && initialPin?.lng != null) {
      setLocationConfirmed(true);
      setMatchStatus({
        type: 'exact',
        label: 'Location selected from map search',
        mapAddress: initialPin.address || '',
      });
      setForm({
        name: '',
        address: initialPin.address || '',
        city: initialPin.city || '',
        pincode: initialPin.pincode || '',
        latitude: Number(initialPin.lat),
        longitude: Number(initialPin.lng),
        markerColor: '#C8102E',
        managerUserId: null,
        managerName: '',
        contactPhone: '',
        capacity: 1000,
        capacityUnit: 'units',
        isActive: true,
      });
    } else {
      setLocationConfirmed(false);
      setMatchStatus(null);
      setForm({
        name: '',
        address: '',
        city: '',
        pincode: '',
        latitude: null,
        longitude: null,
        markerColor: '#C8102E',
        managerUserId: null,
        managerName: '',
        contactPhone: '',
        capacity: 1000,
        capacityUnit: 'units',
        isActive: true,
      });
    }
  }, [open, initialData, initialPin]);

  const handlePinMoved = useCallback(async (lat, lng, sourceLabel = 'Pin adjusted manually') => {
    const fixedLat = Number(lat.toFixed(6));
    const fixedLng = Number(lng.toFixed(6));
    setLocationConfirmed(true);
    setError('');
    setForm((prev) => ({
      ...prev,
      latitude: fixedLat,
      longitude: fixedLng,
    }));
    setMatchStatus((prev) => ({
      type: 'manual',
      label: sourceLabel,
      mapAddress: prev?.mapAddress || '',
    }));

    try {
      const rev = await warehouseApi.geocodeReverse(fixedLat, fixedLng);
      if (rev?.displayName || rev?.city || rev?.pincode) {
        skipSearchRef.current = true;
        setForm((prev) => ({
          ...prev,
          address: prev.address.trim() ? prev.address : (rev.displayName || ''),
          city: rev.city || prev.city,
          pincode: rev.pincode || prev.pincode,
        }));
        setMatchStatus({
          type: 'manual',
          label: sourceLabel,
          mapAddress: rev.displayName || '',
        });
      }
    } catch {
      // ignore reverse geocode error
    }
  }, []);

  const placeOrMoveMarker = useCallback(
    (lat, lng, zoom = 16) => {
      const map = pickerInstanceRef.current;
      if (!map) return;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        const m = L.marker([lat, lng], {
          draggable: true,
          icon: createPinIcon(form.markerColor),
        }).addTo(map);
        m.on('dragend', async (ev) => {
          const pos = ev.target.getLatLng();
          await handlePinMoved(pos.lat, pos.lng, 'Pin adjusted — drag anytime to fine-tune');
        });
        markerRef.current = m;
      }
      map.setView([lat, lng], zoom);
    },
    [form.markerColor, handlePinMoved]
  );

  useEffect(() => {
    if (!open || !pickerMapRef.current) return;
    if (pickerInstanceRef.current) {
      pickerInstanceRef.current.remove();
      pickerInstanceRef.current = null;
      markerRef.current = null;
    }

    const initLat =
      initialData?.latitude != null
        ? Number(initialData.latitude)
        : initialPin?.lat != null
          ? Number(initialPin.lat)
          : null;
    const initLng =
      initialData?.longitude != null
        ? Number(initialData.longitude)
        : initialPin?.lng != null
          ? Number(initialPin.lng)
          : null;
    const hasSaved = initLat != null && initLng != null && !Number.isNaN(initLat) && !Number.isNaN(initLng);
    const center = hasSaved ? [initLat, initLng] : [22.9186, 72.4264];
    const initColor = initialData?.markerColor || '#C8102E';

    const map = L.map(pickerMapRef.current, {
      center,
      zoom: hasSaved ? 16 : 7,
      zoomControl: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    if (hasSaved) {
      const m = L.marker(center, {
        draggable: true,
        icon: createPinIcon(initColor),
      }).addTo(map);
      m.on('dragend', async (ev) => {
        const pos = ev.target.getLatLng();
        await handlePinMoved(pos.lat, pos.lng, 'Pin adjusted — drag anytime to fine-tune');
      });
      markerRef.current = m;
    }

    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        const m = L.marker([lat, lng], {
          draggable: true,
          icon: createPinIcon(initColor),
        }).addTo(map);
        m.on('dragend', async (ev) => {
          const pos = ev.target.getLatLng();
          await handlePinMoved(pos.lat, pos.lng, 'Pin adjusted — drag anytime to fine-tune');
        });
        markerRef.current = m;
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 15));
      await handlePinMoved(lat, lng, 'Pin placed on map');
    });

    pickerInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      pickerInstanceRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialData?.id, initialPin?.lat, initialPin?.lng]);

  const applyGeocodeResult = useCallback(
    (s, { overwriteAddress = false } = {}) => {
      const lat = Number(Number(s.latitude).toFixed(6));
      const lng = Number(Number(s.longitude).toFixed(6));
      const matchType = s.matchType || 'exact';
      const isApprox = matchType === 'locality' || matchType === 'area' || matchType === 'pincode';

      skipSearchRef.current = true;
      setLocationConfirmed(true);
      setError('');
      setForm((prev) => ({
        ...prev,
        address: overwriteAddress || !prev.address.trim() ? s.displayName : prev.address,
        city: s.city || prev.city,
        pincode: s.pincode || prev.pincode,
        latitude: lat,
        longitude: lng,
      }));
      setMatchStatus({
        type: isApprox ? 'approx' : 'exact',
        label: isApprox
          ? `Approximate match (${matchType}: ${s.matchedQuery || s.city || 'nearby area'}) — drag pin to exact gate if needed`
          : 'Exact location found on map',
        mapAddress: s.displayName || '',
      });
      placeOrMoveMarker(lat, lng, getZoomForMatch(matchType));
    },
    [placeOrMoveMarker]
  );

  const locateAddressNow = useCallback(
    async (rawText, { autoMove = true } = {}) => {
      const q = String(rawText ?? form.address).trim();
      if (q.length < 3) return;

      setLocating(true);
      try {
        const res = await warehouseApi.geocodeSearch(q);
        const list = Array.isArray(res) ? res : [];
        setSuggestions(autoMove ? [] : list);
        if (list.length > 0 && autoMove) {
          applyGeocodeResult(list[0], { overwriteAddress: false });
        } else if (list.length === 0) {
          setMatchStatus({
            type: 'none',
            label: 'Address not found on map — drag pin to adjust location',
            mapAddress: '',
          });
        }
      } catch (err) {
        const status = err?.response?.status;
        setMatchStatus({
          type: 'none',
          label:
            status === 503 || !err?.response
              ? 'Backend server unavailable (503) — start server-py on port 8000'
              : 'Geocoding service unavailable — drag pin to adjust location',
          mapAddress: '',
        });
      } finally {
        setLocating(false);
      }
    },
    [form.address, applyGeocodeResult]
  );

  // Address field autocomplete + auto-locate for pasted/full addresses
  useEffect(() => {
    if (!open) return;
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }
    const q = form.address.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setMatchStatus(null);
      return;
    }
    const looksLikeFullAddress =
      q.length >= 16 || (q.includes(',') && /\b[1-9]\d{5}\b/.test(q));
    const timer = setTimeout(async () => {
      setLocating(true);
      try {
        const res = await warehouseApi.geocodeSearch(q);
        const list = Array.isArray(res) ? res : [];
        if (list.length > 0 && looksLikeFullAddress) {
          applyGeocodeResult(list[0], { overwriteAddress: false });
          setSuggestions([]);
        } else {
          setSuggestions(list);
          // Do not show "Address not found" prematurely while the user is still typing
        }
      } catch (err) {
        setSuggestions([]);
        const status = err?.response?.status;
        if (status === 503 || !err?.response) {
          setMatchStatus({
            type: 'none',
            label: 'Backend server unavailable (503) — start server-py on port 8000',
            mapAddress: '',
          });
        }
      } finally {
        setLocating(false);
      }
    }, 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.address]);

  // Nearby landmark search box on map toolbar
  useEffect(() => {
    const q = mapSearch.trim();
    if (q.length < 2) {
      setMapSearchSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      warehouseApi.geocodeSearch(q).then(setMapSearchSuggestions).catch(() => setMapSearchSuggestions([]));
    }, 350);
    return () => clearTimeout(timer);
  }, [mapSearch]);

  if (!open) return null;

  const selectSuggestion = (s) => {
    applyGeocodeResult(s, { overwriteAddress: false });
    setSuggestions([]);
    setMapSearchSuggestions([]);
    setMapSearch('');
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      placeOrMoveMarker(pos.coords.latitude, pos.coords.longitude, 16);
      await handlePinMoved(pos.coords.latitude, pos.coords.longitude, 'Using current GPS location');
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!locationConfirmed || form.latitude == null || form.longitude == null) {
      setError('Please locate the address on the map or place the pin before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          name: form.name,
          address: form.address,
          city: form.city,
          pincode: form.pincode,
          latitude: form.latitude,
          longitude: form.longitude,
          markerColor: form.markerColor,
          managerUserId: form.managerUserId,
          managerName: form.managerName,
          contactPhone: form.contactPhone,
          capacity: form.capacity,
          capacityUnit: form.capacityUnit,
          isActive: form.isActive,
        },
        initialData?.id
      );
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to save warehouse.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            {initialData ? 'Edit Warehouse' : 'Add New Warehouse'}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}

          {/* Warehouse Name * */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Warehouse Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Main Warehouse 1"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            />
          </div>

          {/* Address * + Direct Locate on Map */}
          <div className="relative space-y-1.5">
            <label className="block font-semibold text-slate-700">Address *</label>
            <div className="flex items-center gap-2">
              <input
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    locateAddressNow(form.address, { autoMove: true });
                  }
                }}
                placeholder="Type or paste full address to locate directly on map..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300"
              />
              <button
                type="button"
                onClick={() => locateAddressNow(form.address, { autoMove: true })}
                disabled={locating || form.address.trim().length < 3}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {locating ? <Loader2 size={12} className="animate-spin" /> : <MapPin size={12} />}
                Locate on Map
              </button>
            </div>

            {suggestions.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-0.5 bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto">
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectSuggestion(s)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-0 flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-slate-700 text-[11px]">{s.displayName}</div>
                      {s.matchType && s.matchType !== 'exact' && (
                        <div className="text-[10px] text-amber-700 font-medium">
                          Matched via {s.matchType}: {s.matchedQuery}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {matchStatus && (
              <div
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                  matchStatus.type === 'exact' || matchStatus.type === 'manual'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : matchStatus.type === 'approx'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-rose-50 border-rose-200 text-[#C8102E]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {matchStatus.type === 'exact' || matchStatus.type === 'manual' ? (
                    <CheckCircle2 size={12} className="shrink-0" />
                  ) : (
                    <AlertTriangle size={12} className="shrink-0" />
                  )}
                  {matchStatus.label}
                </span>
                {matchStatus.mapAddress && matchStatus.mapAddress !== form.address && (
                  <button
                    type="button"
                    onClick={() => {
                      skipSearchRef.current = true;
                      setForm((prev) => ({ ...prev, address: matchStatus.mapAddress }));
                    }}
                    className="underline font-semibold cursor-pointer shrink-0"
                  >
                    Use map address
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Warehouse Location Map */}
          <div className="space-y-1.5">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
              <input
                type="text"
                value={mapSearch}
                onChange={(e) => setMapSearch(e.target.value)}
                placeholder="Search nearby landmark on map (keeps your typed address)..."
                className="w-full pl-7 pr-8 py-1.5 rounded-lg border border-slate-300"
              />
              <button
                type="button"
                onClick={handleUseMyGps}
                title="Use Current Location"
                className="absolute right-2 top-1.5 text-slate-400 hover:text-[#C8102E] cursor-pointer"
              >
                <LocateFixed size={14} />
              </button>
              {mapSearchSuggestions.length > 0 && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                  {mapSearchSuggestions.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => selectSuggestion(s)}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 border-b border-slate-100 last:border-0 flex items-start gap-2 cursor-pointer"
                    >
                      <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                      <span className="text-slate-700 text-[11px]">{s.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <div className="absolute top-2 right-2 z-[400] flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => pickerInstanceRef.current?.zoomIn()}
                  title="Zoom In"
                  className="p-1.5 rounded bg-white border border-slate-300 shadow-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => pickerInstanceRef.current?.zoomOut()}
                  title="Zoom Out"
                  className="p-1.5 rounded bg-white border border-slate-300 shadow-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut size={13} />
                </button>
              </div>
              <div ref={pickerMapRef} className="w-full h-56 rounded-lg border border-slate-300 z-0" />
            </div>
          </div>

          {/* Active Location */}
          <div className="flex items-center justify-start pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Active Location
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Warehouse'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
