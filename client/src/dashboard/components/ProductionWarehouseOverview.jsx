import { useState, useMemo } from 'react';
import {
  Factory, Clock, CheckCircle2, ShieldCheck, Truck,
  Warehouse, MapPin, Edit3, AlertTriangle, Package, X, Check
} from 'lucide-react';
import { cleanJobNo } from '../../config/marketingFormConfig';

const STORAGE_KEY = 'swati_warehouses_v1';

const DEFAULT_WAREHOUSES = [
  {
    id: 'wh-1',
    name: 'Ahmedabad Main Warehouse',
    location: 'Ahmedabad, Gujarat',
    manager: 'Kalpesh Sir',
    capacity: 1200,
    stockCount: 840,
    latitude: 23.0225,
    longitude: 72.5714,
  },
  {
    id: 'wh-2',
    name: 'Vadodara Plant Store',
    location: 'Vadodara, Gujarat',
    manager: 'Production Store',
    capacity: 900,
    stockCount: 615,
    latitude: 22.3072,
    longitude: 73.1812,
  },
  {
    id: 'wh-3',
    name: 'Surat Dispatch Hub',
    location: 'Surat, Gujarat',
    manager: 'Dispatch Team',
    capacity: 750,
    stockCount: 420,
    latitude: 21.1702,
    longitude: 72.8311,
  },
  {
    id: 'wh-4',
    name: 'Rajkot Regional Depot',
    location: 'Rajkot, Gujarat',
    manager: 'Regional Store',
    capacity: 600,
    stockCount: 280,
    latitude: 22.3039,
    longitude: 70.8022,
  },
];

// Bounds for Gujarat projection (lat: 20.1..24.7, lon: 68.1..74.5)
function projectGujarat(lat, lon) {
  const minLat = 20.1;
  const maxLat = 24.7;
  const minLon = 68.1;
  const maxLon = 74.5;
  const x = ((Number(lon) - minLon) / (maxLon - minLon)) * 320 + 40;
  const y = ((maxLat - Number(lat)) / (maxLat - minLat)) * 210 + 25;
  return {
    x: Math.max(24, Math.min(376, x)),
    y: Math.max(20, Math.min(235, y)),
  };
}

export default function ProductionWarehouseOverview({ jobs = [], onOpenJob }) {
  const [warehouses, setWarehouses] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {
      // fallback to defaults
    }
    return DEFAULT_WAREHOUSES;
  });
  const [editingWh, setEditingWh] = useState(null);
  const [draft, setDraft] = useState(null);
  const [selectedWhId, setSelectedWhId] = useState(null);

  const kpis = useMemo(() => {
    let inProd = 0;
    let completed = 0;
    let inTesting = 0;
    let readyDispatch = 0;
    jobs.forEach((j) => {
      const dsProd = String(j?.departmentStatus?.production || '').toLowerCase();
      const dsQc = String(j?.departmentStatus?.qc || '').toLowerCase();
      const cur = String(j?.currentDepartment || j?.targetDepartment || '').toLowerCase();
      if (dsProd === 'completed') completed += 1;
      else if (cur === 'qc' || dsQc === 'in_progress') inTesting += 1;
      else if (cur === 'dispatch') readyDispatch += 1;
      else inProd += 1;
    });
    return [
      { label: 'Total Production', value: jobs.length, Icon: Factory, cls: 'bg-[#C8102E] text-white' },
      { label: 'In Production', value: inProd, Icon: Clock, cls: 'bg-blue-600 text-white' },
      { label: 'Completed', value: completed, Icon: CheckCircle2, cls: 'bg-emerald-600 text-white' },
      { label: 'In Testing', value: inTesting, Icon: ShieldCheck, cls: 'bg-amber-500 text-white' },
      { label: 'Ready to Dispatch', value: readyDispatch, Icon: Truck, cls: 'bg-indigo-600 text-white' },
    ];
  }, [jobs]);

  const stockSummary = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    const alerts = [];
    warehouses.forEach((wh) => {
      const cap = Math.max(1, Number(wh.capacity || 1));
      const qty = Math.max(0, Number(wh.stockCount || 0));
      const ratio = qty / cap;
      if (qty === 0) {
        outOfStock += 1;
        alerts.push({ wh: wh.name, status: 'Out of Stock', cls: 'bg-rose-50 text-[#C8102E] border-rose-200' });
      } else if (ratio < 0.5) {
        lowStock += 1;
        alerts.push({ wh: wh.name, status: `Low (${Math.round(ratio * 100)}%)`, cls: 'bg-amber-50 text-amber-800 border-amber-200' });
      } else {
        inStock += 1;
      }
    });
    return { inStock, lowStock, outOfStock, alerts };
  }, [warehouses]);

  const openEdit = (wh) => {
    setEditingWh(wh.id);
    setDraft({ ...wh });
  };

  const saveEdit = () => {
    if (!draft) return;
    const next = warehouses.map((w) => (w.id === editingWh ? {
      ...draft,
      capacity: Number(draft.capacity) || 0,
      stockCount: Number(draft.stockCount) || 0,
      latitude: Number(draft.latitude) || w.latitude,
      longitude: Number(draft.longitude) || w.longitude,
    } : w));
    setWarehouses(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setEditingWh(null);
    setDraft(null);
  };

  return (
    <div className="space-y-4">
      {/* 5 Production KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpis.map(({ label, value, Icon, cls }) => (
          <div
            key={label}
            className="bg-white rounded-xl border border-slate-200/90 shadow-2xs px-3.5 py-3 flex items-center gap-3 min-w-0"
          >
            <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${cls}`}>
              <Icon size={16} />
            </div>
            <div className="min-w-0">
              <span className="text-xl font-bold text-slate-900 tabular-nums leading-none block">{value}</span>
              <span className="text-[11px] font-semibold text-slate-500 block truncate mt-1">{label}</span>
            </div>
          </div>
        ))}
      </div>

      {/* 4 Editable Warehouse Cards */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Warehouse size={16} className="text-[#C8102E]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Warehouses (Editable Locations &amp; Coordinates)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {warehouses.map((wh) => {
            const pct = Math.min(100, Math.round(((wh.stockCount || 0) / Math.max(1, wh.capacity || 1)) * 100));
            const isSelected = selectedWhId === wh.id;
            return (
              <div
                key={wh.id}
                onClick={() => setSelectedWhId(wh.id)}
                className={`bg-white rounded-xl border p-3.5 space-y-2 cursor-pointer transition-all shadow-2xs ${
                  isSelected ? 'border-[#C8102E] ring-1 ring-[#C8102E]/20' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-slate-900 truncate" title={wh.name}>{wh.name}</h4>
                    <p className="text-[10.5px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                      <MapPin size={10} className="shrink-0 text-[#C8102E]" />
                      <span>{wh.location}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEdit(wh);
                    }}
                    className="p-1 rounded-md text-slate-400 hover:text-[#C8102E] hover:bg-red-50 cursor-pointer shrink-0"
                    title="Edit Warehouse"
                  >
                    <Edit3 size={13} />
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10.5px] text-slate-600">
                  <span>Stock: <strong className="text-slate-900">{wh.stockCount}</strong> / {wh.capacity}</span>
                  <span className="font-bold text-[#C8102E]">{pct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pct < 50 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400 flex items-center justify-between">
                  <span className="truncate">{wh.manager}</span>
                  <span className="font-mono shrink-0">{Number(wh.latitude).toFixed(2)}, {Number(wh.longitude).toFixed(2)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Gujarat Map + Material Stock Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Gujarat Warehouse Map */}
        <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <MapPin size={14} />
              <span>Gujarat Warehouse Locations</span>
            </h3>
            <span className="text-[10.5px] font-semibold text-white/90">{warehouses.length} Locations</span>
          </div>
          <div className="p-3 bg-slate-50/60">
            <svg viewBox="0 0 400 260" className="w-full h-[220px] rounded-lg bg-blue-50/40 border border-slate-200/80">
              {/* Stylized Gujarat outline */}
              <path
                d="M70,70 L130,55 L210,45 L295,60 L330,105 L315,155 L285,185 L270,225 L235,215 L220,170 L195,180 L165,205 L125,190 L95,155 L110,130 L75,115 Z"
                fill="#ffffff"
                stroke="#cbd5e1"
                strokeWidth="2"
              />
              {warehouses.map((wh) => {
                const pt = projectGujarat(wh.latitude, wh.longitude);
                const isSel = selectedWhId === wh.id;
                return (
                  <g
                    key={wh.id}
                    onClick={() => setSelectedWhId(wh.id)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSel ? 9 : 6.5}
                      fill="#C8102E"
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 11}
                      textAnchor="middle"
                      className="fill-slate-800 text-[9.5px] font-bold"
                    >
                      {wh.location.split(',')[0]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Material Stock Summary */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
          <div className="bg-[#C8102E] px-4 py-2.5 flex items-center gap-1.5">
            <Package size={14} className="text-white" />
            <h3 className="text-sm font-bold text-white">Material Stock Summary</h3>
          </div>
          <div className="p-3.5 space-y-3 flex-1">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
                <span className="text-lg font-bold text-emerald-700 block leading-none">{stockSummary.inStock}</span>
                <span className="text-[10px] font-semibold text-emerald-700 mt-1 block">In Stock</span>
              </div>
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5">
                <span className="text-lg font-bold text-amber-700 block leading-none">{stockSummary.lowStock}</span>
                <span className="text-[10px] font-semibold text-amber-700 mt-1 block">Low Stock</span>
              </div>
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5">
                <span className="text-lg font-bold text-[#C8102E] block leading-none">{stockSummary.outOfStock}</span>
                <span className="text-[10px] font-semibold text-[#C8102E] mt-1 block">Out of Stock</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <AlertTriangle size={12} className="text-amber-500" />
                <span>Low-Stock Alerts</span>
              </h4>
              {stockSummary.alerts.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center bg-slate-50 rounded-lg border border-slate-100">
                  All warehouses are sufficiently stocked.
                </p>
              ) : (
                stockSummary.alerts.map((al) => (
                  <div
                    key={al.wh}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-between ${al.cls}`}
                  >
                    <span className="truncate">{al.wh}</span>
                    <span className="text-[10.5px] shrink-0">{al.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Recent Production Details */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="bg-[#C8102E] px-4 py-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Recent Production Details</h3>
          <span className="text-[11px] font-semibold text-white/90">{jobs.length} Jobs</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2 px-3">Job No.</th>
                <th className="py-2 px-3">Panel Name</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 w-[180px]">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    No production jobs handed over yet.
                  </td>
                </tr>
              ) : (
                jobs.slice(0, 6).map((j) => {
                  const pct = Number(j?.progressPercentage || j?.progress || 0);
                  const dsProd = String(j?.departmentStatus?.production || '').toLowerCase();
                  const statusLabel = dsProd === 'completed' ? 'Completed' : dsProd === 'in_progress' ? 'In Production' : 'Pending';
                  const statusCls =
                    dsProd === 'completed'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : dsProd === 'in_progress'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200';
                  return (
                    <tr
                      key={j.id}
                      onClick={() => onOpenJob && onOpenJob(j)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2 px-3 font-mono font-bold text-[#C8102E] whitespace-nowrap">
                        {cleanJobNo(j.jobNo) || j.id}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800 truncate max-w-[260px]">
                        {j.panelName || '—'}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusCls}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#C8102E]"
                              style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] font-bold text-slate-700 tabular-nums w-8 text-right">{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Warehouse Modal */}
      {editingWh && draft && (
        <div
          className="fixed inset-0 z-[999] bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => { setEditingWh(null); setDraft(null); }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Edit Warehouse</h3>
              <button
                type="button"
                onClick={() => { setEditingWh(null); setDraft(null); }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Warehouse Name</label>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Location</label>
                  <input
                    value={draft.location}
                    onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Manager</label>
                  <input
                    value={draft.manager}
                    onChange={(e) => setDraft({ ...draft, manager: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Stock Count</label>
                  <input
                    type="number"
                    value={draft.stockCount}
                    onChange={(e) => setDraft({ ...draft, stockCount: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Capacity</label>
                  <input
                    type="number"
                    value={draft.capacity}
                    onChange={(e) => setDraft({ ...draft, capacity: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Latitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={draft.latitude}
                    onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Longitude</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={draft.longitude}
                    onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                    className="w-full h-8 px-2.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setEditingWh(null); setDraft(null); }}
                className="h-8 px-3 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                className="h-8 px-4 rounded-md bg-[#C8102E] hover:bg-[#9E0B22] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Check size={13} />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
