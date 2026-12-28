import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Search, MapPin, LocateFixed, ZoomIn, ZoomOut } from 'lucide-react';
import api from '../services/api';
import { warehouseApi } from '../services/warehouseApi';

const MARKER_COLORS = ['#C8102E', '#2563EB', '#059669', '#D97706', '#7C3AED', '#0F172A'];
const CAPACITY_UNITS = ['units', 'pcs', 'kg', 'sets'];

function createPinIcon(color = '#C8102E') {
  return L.divIcon({
    className: 'custom-wh-pin',
    html: `<div style="width:24px;height:24px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 24],
  });
}

export default function WarehouseLocationModal({ open, initialData, initialPin, onClose, onSave }) {
  const pickerMapRef = useRef(null);
  const pickerInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const skipSearchRef = useRef(false);

  const [usersList, setUsersList] = useState([]);
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [form, setForm] = useState({
    name: '',
    address: '',
    city: '',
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
  const [mapSearch, setMapSearch] = useState('');
  const [mapSearchSuggestions, setMapSearchSuggestions] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    api
      .get('/users')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : (res.data?.users || []);
        setUsersList(list.filter((u) => u?.name || u?.username));
      })
      .catch(() => setUsersList([]));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSuggestions([]);
    setMapSearch('');
    setMapSearchSuggestions([]);
    skipSearchRef.current = true;

    if (initialData) {
      setLocationConfirmed(
        initialData.latitude != null && initialData.longitude != null
      );
      setForm({
        name: initialData.name || '',
        address: initialData.address || '',
        city: initialData.city || '',
        latitude: initialData.latitude != null ? Number(initialData.latitude) : null,
        longitude: initialData.longitude != null ? Number(initialData.longitude) : null,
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
      setForm({
        name: '',
        address: initialPin.address || '',
        city: initialPin.city || '',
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
      setForm({
        name: '',
        address: '',
        city: '',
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

  const placeOrMoveMarker = (lat, lng, zoom = 14) => {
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
        await handlePinMoved(pos.lat, pos.lng);
      });
      markerRef.current = m;
    }
    map.setView([lat, lng], zoom);
  };

  const handlePinMoved = async (lat, lng) => {
    setLocationConfirmed(true);
    setError('');
    setForm((prev) => ({
      ...prev,
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
    }));
    try {
      const rev = await warehouseApi.geocodeReverse(lat, lng);
      if (rev?.displayName || rev?.city) {
        skipSearchRef.current = true;
        setForm((prev) => ({
          ...prev,
          address: rev.displayName || prev.address,
          city: rev.city || prev.city,
        }));
      }
    } catch {
      // ignore reverse geocode error
    }
  };

  useEffect(() => {
    if (!open || !pickerMapRef.current) return;
    if (pickerInstanceRef.current) {
      pickerInstanceRef.current.remove();
      pickerInstanceRef.current = null;
      markerRef.current = null;
    }

    const hasSaved = form.latitude != null && form.longitude != null;
    const center = hasSaved ? [Number(form.latitude), Number(form.longitude)] : [22.9186, 72.4264];
    const map = L.map(pickerMapRef.current, {
      center,
      zoom: hasSaved ? 13 : 7,
      zoomControl: false,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    if (hasSaved) {
      const m = L.marker(center, {
        draggable: true,
        icon: createPinIcon(form.markerColor),
      }).addTo(map);
      m.on('dragend', async (ev) => {
        const pos = ev.target.getLatLng();
        await handlePinMoved(pos.lat, pos.lng);
      });
      markerRef.current = m;
    }

    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      placeOrMoveMarker(lat, lng, Math.max(map.getZoom(), 13));
      await handlePinMoved(lat, lng);
    });

    pickerInstanceRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      pickerInstanceRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Update marker color when changed
  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setIcon(createPinIcon(form.markerColor));
    }
  }, [form.markerColor]);

  // Address field autocomplete suggestions
  useEffect(() => {
    if (!open) return;
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }
    const q = form.address.trim();
    if (q.length < 3) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      warehouseApi.geocodeSearch(q).then(setSuggestions).catch(() => setSuggestions([]));
    }, 400);
    return () => clearTimeout(timer);
  }, [open, form.address]);

  // Map search box suggestions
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
    skipSearchRef.current = true;
    const lat = Number(s.latitude.toFixed(6));
    const lng = Number(s.longitude.toFixed(6));
    setLocationConfirmed(true);
    setError('');
    setForm((prev) => ({
      ...prev,
      address: s.displayName,
      city: s.city || prev.city,
      latitude: lat,
      longitude: lng,
    }));
    placeOrMoveMarker(lat, lng, 14);
    setSuggestions([]);
    setMapSearchSuggestions([]);
    setMapSearch('');
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      placeOrMoveMarker(pos.coords.latitude, pos.coords.longitude, 14);
      await handlePinMoved(pos.coords.latitude, pos.coords.longitude);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!locationConfirmed || form.latitude == null || form.longitude == null) {
      setError('Please select a valid address suggestion or place the pin on the map before saving.');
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

          {/* 1. Warehouse Name * */}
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

          {/* 2. Address * (Full-Width Primary Location Input with Autocomplete) */}
          <div className="relative">
            <label className="block font-semibold text-slate-700 mb-1">Address *</label>
            <input
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Type complete warehouse address to locate on map..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            />
            {suggestions.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto">
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectSuggestion(s)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-0 flex items-start gap-2 cursor-pointer"
                  >
                    <MapPin size={12} className="text-[#C8102E] mt-0.5 shrink-0" />
                    <span className="text-slate-700 text-[11px]">{s.displayName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3. Warehouse Location Map (Directly Below Address) */}
          <div className="space-y-1.5">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
              <input
                type="text"
                value={mapSearch}
                onChange={(e) => setMapSearch(e.target.value)}
                placeholder="Search on map or click/drag pin to adjust..."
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
              <div ref={pickerMapRef} className="w-full h-48 rounded-lg border border-slate-300 z-0" />
            </div>
          </div>

          {/* 4-7. City, Warehouse Manager, Max Capacity + Unit, Contact Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">City</label>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Auto-detected from address"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Warehouse Manager</label>
              <select
                value={form.managerUserId || ''}
                onChange={(e) => {
                  const uid = e.target.value ? Number(e.target.value) : null;
                  const found = usersList.find((u) => u.id === uid);
                  setForm({
                    ...form,
                    managerUserId: uid,
                    managerName: found ? (found.name || found.username) : '',
                  });
                }}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
              >
                <option value="">-- Select Manager --</option>
                {usersList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.username}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Max Capacity</label>
                <input
                  type="number"
                  min="1"
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: parseFloat(e.target.value) || 1000 })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                <select
                  value={form.capacityUnit}
                  onChange={(e) => setForm({ ...form, capacityUnit: e.target.value })}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                >
                  {CAPACITY_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact Phone</label>
              <input
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                placeholder="Contact phone number"
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          {/* Marker Color & Active Location */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Marker Color:</span>
              {MARKER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, markerColor: c })}
                  className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                    form.markerColor === c ? 'border-slate-900 scale-110' : 'border-white'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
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
