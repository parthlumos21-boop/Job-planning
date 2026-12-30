import { useEffect, useRef, useState } from 'react';
import { Map as GoogleMap, AdvancedMarker, useMapsLibrary } from '@vis.gl/react-google-maps';
import { X, Search, MapPin, Trash2, Save } from 'lucide-react';
import { wmApi } from '../services/wmApi';
import { warehouseApi } from '../services/warehouseApi';
import { useWmToast } from './WmToast';
import { useWmMapState } from './WmMapProvider';
import { WmLeafletPickerMap } from './WmLeafletFallbackMap';

const DEFAULT_CENTER = { lat: 23.0225, lng: 72.5714 };
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID').trim();

function PlacesAddressSearch({ onPick }) {
  const placesLib = useMapsLibrary('places');
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const tokenRef = useRef(null);

  useEffect(() => {
    if (!placesLib?.AutocompleteSuggestion || searchText.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        if (!tokenRef.current && placesLib.AutocompleteSessionToken) {
          tokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: searchText.trim(),
          sessionToken: tokenRef.current || undefined,
        });
        if (!cancelled) {
          setSuggestions(res?.suggestions || []);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [placesLib, searchText]);

  const handleSelectSuggestion = async (suggestion) => {
    try {
      const pred = suggestion?.placePrediction;
      if (!pred?.toPlace) return;
      const place = pred.toPlace();
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'id'] });
      const loc = place.location;
      onPick({
        lat: loc ? String(typeof loc.lat === 'function' ? loc.lat() : loc.lat) : null,
        lng: loc ? String(typeof loc.lng === 'function' ? loc.lng() : loc.lng) : null,
        displayName: place.displayName || '',
        formattedAddress: place.formattedAddress || '',
        placeId: place.id || '',
      });
      setSearchText(place.formattedAddress || pred.text?.text || '');
      setSuggestions([]);
      tokenRef.current = null;
    } catch {
      setSuggestions([]);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
        <Search size={13} className="text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Search address or city (Places API New)..."
          className="w-full text-xs outline-none text-slate-800"
        />
      </div>
      {suggestions.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg max-h-44 overflow-y-auto">
          {suggestions.map((s, idx) => {
            const text = s?.placePrediction?.text?.text || 'Location';
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 border-b border-slate-100 last:border-b-0 cursor-pointer"
              >
                {text}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GeocodeAddressSearch({ onPick }) {
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [picked, setPicked] = useState(false);

  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2 || picked) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await warehouseApi.geocodeSearch(q);
        if (!cancelled) {
          setSuggestions(Array.isArray(res) ? res : []);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 320);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchText, picked]);

  return (
    <div className="relative">
      <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-2">
        <Search size={14} className="text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchText}
          onChange={(e) => {
            setPicked(false);
            setSearchText(e.target.value);
          }}
          placeholder="Search warehouse or site address (e.g. Kathwada GIDC, Ahmedabad)..."
          className="w-full text-xs outline-none text-slate-800"
        />
      </div>
      {searchText.trim().length >= 2 && !picked && suggestions.length === 0 && (
        <p className="text-[10px] text-amber-700 mt-1">
          Select a matching result from the dropdown or click directly on the map below to move the pin.
        </p>
      )}
      {suggestions.length > 0 && (
        <div className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg max-h-44 overflow-y-auto">
          {suggestions.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                const latVal = s.latitude ?? s.lat;
                const lngVal = s.longitude ?? s.lon ?? s.lng;
                const display = s.displayName || s.display_name || s.name || '';
                onPick({
                  lat: latVal != null ? String(latVal) : null,
                  lng: lngVal != null ? String(lngVal) : null,
                  displayName: display.split(',')[0]?.trim() || '',
                  formattedAddress: display,
                  placeId: '',
                });
                setPicked(true);
                setSearchText(display);
                setSuggestions([]);
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 border-b border-slate-100 last:border-b-0 cursor-pointer"
            >
              {s.displayName || s.display_name || 'Location'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LocationPickerForm({
  title,
  initialLabel,
  initialAddress,
  initialLat,
  initialLng,
  initialPlaceId,
  showAddressNote,
  extraFields = null,
  saveLabel = 'Save Location',
  hideClear = false,
  onSave,
  onClear,
  busy,
}) {
  const { hasApiKey, mapError } = useWmMapState();

  const [label, setLabel] = useState(initialLabel || '');
  const [addressNote, setAddressNote] = useState(initialAddress || '');
  const [lat, setLat] = useState(initialLat != null ? String(initialLat) : '');
  const [lng, setLng] = useState(initialLng != null ? String(initialLng) : '');
  const [placeId, setPlaceId] = useState(initialPlaceId || '');

  useEffect(() => {
    setLabel(initialLabel || '');
    setAddressNote(initialAddress || '');
    setLat(initialLat != null ? String(initialLat) : '');
    setLng(initialLng != null ? String(initialLng) : '');
    setPlaceId(initialPlaceId || '');
  }, [title, initialLabel, initialAddress, initialLat, initialLng, initialPlaceId]);

  const parsedLat = Number(lat);
  const parsedLng = Number(lng);
  const hasValidPin =
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const handlePicked = (picked) => {
    if (picked.lat != null) setLat(picked.lat);
    if (picked.lng != null) setLng(picked.lng);
    if (!label.trim() && picked.displayName) setLabel(picked.displayName);
    if (showAddressNote && picked.formattedAddress) setAddressNote(picked.formattedAddress);
    setPlaceId(picked.placeId || '');
  };

  const handleMapClick = async (pickedLat, pickedLng) => {
    setLat(String(pickedLat));
    setLng(String(pickedLng));
    try {
      const rev = await warehouseApi.geocodeReverse(pickedLat, pickedLng);
      const addr = rev?.displayName || rev?.display_name || rev?.address || '';
      if (addr && showAddressNote) setAddressNote(addr);
    } catch {
      // keep coordinates even if reverse geocode is unavailable
    }
  };

  return (
    <div className="space-y-3">
      <div className="text-xs font-bold text-slate-800">{title}</div>

      {hasApiKey && !mapError ? (
        <PlacesAddressSearch key={`g-${title}`} onPick={handlePicked} />
      ) : (
        <GeocodeAddressSearch key={`o-${title}`} onPick={handlePicked} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {extraFields}
        <div className={showAddressNote ? '' : 'sm:col-span-2'}>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Display Label</label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g., Main Store / Assembly Floor"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
        </div>
        {showAddressNote && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Selected Address (Synced with Pin)</label>
            <input
              type="text"
              readOnly
              value={addressNote}
              placeholder="Auto-filled from address search or map click"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
            />
          </div>
        )}
      </div>

      {hasApiKey && !mapError ? (
        <div className="h-48 w-full rounded-lg border border-slate-200 overflow-hidden relative">
          <GoogleMap
            defaultCenter={hasValidPin ? { lat: parsedLat, lng: parsedLng } : DEFAULT_CENTER}
            defaultZoom={hasValidPin ? 13 : 5}
            mapId={MAP_ID}
            gestureHandling="greedy"
            streetViewControl={false}
            mapTypeControl={false}
            onClick={(ev) => {
              const ll = ev?.detail?.latLng;
              if (!ll) return;
              handleMapClick(ll.lat, ll.lng);
            }}
          >
            {hasValidPin && (
              <AdvancedMarker position={{ lat: parsedLat, lng: parsedLng }}>
                <div className="rounded-full bg-blue-700 p-1.5 text-white shadow border border-white">
                  <MapPin size={14} />
                </div>
              </AdvancedMarker>
            )}
          </GoogleMap>
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-white/90 px-2 py-0.5 text-[10px] font-medium text-slate-700 border border-slate-200">
            Click anywhere on map to drop pin
          </div>
        </div>
      ) : (
        <WmLeafletPickerMap
          lat={parsedLat}
          lng={parsedLng}
          hasValidPin={hasValidPin}
          onPick={handleMapClick}
        />
      )}

      <div className="text-[11px] text-slate-500">
        {hasValidPin
          ? `Pin ready on map${addressNote ? `: ${addressNote}` : '.'}`
          : 'Search an address above or click on the map to set the pin.'}
      </div>

      <div className="flex items-center justify-between pt-1">
        {!hideClear ? (
          <button
            type="button"
            disabled={busy}
            onClick={onClear}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Trash2 size={13} /> Clear Pin
          </button>
        ) : <span />}
        <button
          type="button"
          disabled={busy || !hasValidPin}
          onClick={() =>
            onSave({
              label: label.trim(),
              addressNote: addressNote.trim(),
              latitude: parsedLat,
              longitude: parsedLng,
              placeId: placeId || null,
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
        >
          <Save size={13} /> {saveLabel}
        </button>
      </div>
    </div>
  );
}

export default function WmEditLocationsModal({ open, onClose, ws, onSaved }) {
  const toast = useWmToast();
  const [tab, setTab] = useState('warehouses'); // 'warehouses' | 'add_warehouse' | 'jobs'
  const [whKey, setWhKey] = useState('W1');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [newWhName, setNewWhName] = useState('');
  const [newWhCode, setNewWhCode] = useState('');
  const [newWhType, setNewWhType] = useState('Auxiliary');
  const [busy, setBusy] = useState(false);

  const jobs = ws?.jobs || [];
  const jobSitesMap = new Map((ws?.locations?.jobSites || []).map((j) => [j.jobId, j]));

  useEffect(() => {
    if (open && !selectedJobId && jobs.length > 0) {
      setSelectedJobId(String(jobs[0].id));
    }
  }, [open, jobs, selectedJobId]);

  if (!open) return null;

  const w1 = ws?.locations?.warehouses?.w1 || null;
  const w2 = ws?.locations?.warehouses?.w2 || null;
  const activeWh = whKey === 'W1' ? w1 : w2;
  const activeJob = jobs.find((j) => String(j.id) === String(selectedJobId)) || null;
  const activeJobLoc = activeJob ? jobSitesMap.get(activeJob.id) : null;

  const handleSaveWh = async (data) => {
    setBusy(true);
    try {
      await wmApi.saveWarehouseLocation({
        warehouseKey: whKey,
        label: data.label,
        addressNote: data.addressNote,
        latitude: data.latitude,
        longitude: data.longitude,
        placeId: data.placeId,
      });
      toast(`${whKey === 'W1' ? 'Warehouse 1' : 'Warehouse 2'} location saved.`);
      await onSaved();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to save warehouse location.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClearWh = async () => {
    setBusy(true);
    try {
      await wmApi.saveWarehouseLocation({ warehouseKey: whKey, clear: true });
      toast(`${whKey === 'W1' ? 'Warehouse 1' : 'Warehouse 2'} pin cleared.`);
      await onSaved();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to clear warehouse pin.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveJob = async (data) => {
    if (!activeJob) return;
    setBusy(true);
    try {
      await wmApi.saveJobLocation({
        jobId: activeJob.id,
        siteLabel: data.label,
        latitude: data.latitude,
        longitude: data.longitude,
        sitePlaceId: data.placeId,
      });
      toast(`Job ${activeJob.jobNumber} site location saved.`);
      await onSaved();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to save job site location.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleClearJob = async () => {
    if (!activeJob) return;
    setBusy(true);
    try {
      await wmApi.saveJobLocation({ jobId: activeJob.id, clear: true });
      toast(`Job ${activeJob.jobNumber} site pin cleared.`);
      await onSaved();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to clear job site pin.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWarehouse = async (data) => {
    const finalName = newWhName.trim() || data.label;
    if (!finalName || finalName.length < 2) {
      toast('Please enter a Warehouse Name.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await wmApi.createWarehouse({
        name: finalName,
        code: newWhCode.trim(),
        type: newWhType.trim() || 'Auxiliary',
        address: data.addressNote || '',
        latitude: data.latitude,
        longitude: data.longitude,
      });
      toast(`Warehouse "${res.name}" (${res.code}) added.`);
      setNewWhName('');
      setNewWhCode('');
      setNewWhType('Auxiliary');
      await onSaved();
    } catch (e) {
      toast(e?.response?.data?.detail || 'Failed to add warehouse.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Edit Warehouse &amp; Job Site Locations</h2>
            <p className="text-xs text-slate-500">Warehouse Admin only · Search by address or click directly on the map</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
            aria-label="Close edit locations"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('warehouses')}
            className={`px-3 py-2 text-xs font-bold border-b-2 cursor-pointer ${
              tab === 'warehouses' ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'
            }`}
          >
            Warehouses (W1 &amp; W2)
          </button>
          <button
            type="button"
            onClick={() => setTab('add_warehouse')}
            className={`px-3 py-2 text-xs font-bold border-b-2 cursor-pointer ${
              tab === 'add_warehouse' ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'
            }`}
          >
            + Add Warehouse
          </button>
          <button
            type="button"
            onClick={() => setTab('jobs')}
            className={`px-3 py-2 text-xs font-bold border-b-2 cursor-pointer ${
              tab === 'jobs' ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'
            }`}
          >
            Job Sites
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'warehouses' ? (
            <>
              <div className="flex gap-2">
                {['W1', 'W2'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setWhKey(k)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      whKey === k
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {k === 'W1' ? ws?.warehouses?.wh1Name || 'Warehouse 1' : ws?.warehouses?.wh2Name || 'Warehouse 2'}
                  </button>
                ))}
              </div>
              <LocationPickerForm
                title={whKey === 'W1' ? 'Warehouse 1 Location' : 'Warehouse 2 Location'}
                initialLabel={activeWh?.label || (whKey === 'W1' ? 'Warehouse 1' : 'Warehouse 2')}
                initialAddress={activeWh?.addressNote || ''}
                initialLat={activeWh?.latitude}
                initialLng={activeWh?.longitude}
                initialPlaceId={activeWh?.placeId || ''}
                showAddressNote
                onSave={handleSaveWh}
                onClear={handleClearWh}
                busy={busy}
              />
            </>
          ) : tab === 'add_warehouse' ? (
            <LocationPickerForm
              title="Add New Warehouse (Admin Only)"
              initialLabel={newWhName}
              initialAddress=""
              initialLat={null}
              initialLng={null}
              initialPlaceId=""
              showAddressNote
              hideClear
              saveLabel="Create Warehouse"
              extraFields={
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Warehouse Name *</label>
                    <input
                      type="text"
                      value={newWhName}
                      onChange={(e) => setNewWhName(e.target.value)}
                      placeholder="e.g., Auxiliary Store - Naroda"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Warehouse Code (Optional)</label>
                    <input
                      type="text"
                      value={newWhCode}
                      onChange={(e) => setNewWhCode(e.target.value)}
                      placeholder="Auto-generated if blank"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Type</label>
                    <input
                      type="text"
                      value={newWhType}
                      onChange={(e) => setNewWhType(e.target.value)}
                      placeholder="Auxiliary / Regional"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </>
              }
              onSave={handleCreateWarehouse}
              onClear={() => {}}
              busy={busy}
            />
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Job</label>
                <select
                  value={selectedJobId}
                  onChange={(e) => setSelectedJobId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.jobNumber} — {j.clientName} ({j.panelName})
                    </option>
                  ))}
                </select>
              </div>
              {activeJob && (
                <LocationPickerForm
                  title={`Job Site: ${activeJob.jobNumber}`}
                  initialLabel={activeJobLoc?.siteLabel || activeJob.clientName || activeJob.jobNumber}
                  initialAddress=""
                  initialLat={activeJobLoc?.latitude}
                  initialLng={activeJobLoc?.longitude}
                  initialPlaceId={activeJobLoc?.placeId || ''}
                  showAddressNote={false}
                  onSave={handleSaveJob}
                  onClear={handleClearJob}
                  busy={busy}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
