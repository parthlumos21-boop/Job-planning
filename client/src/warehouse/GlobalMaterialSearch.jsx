import { useEffect, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function GlobalMaterialSearch({ onSelectMaterial, onOpenImport }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    const t = setTimeout(() => {
      warehouseApi.globalSearch(q).then(setRows).catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Global Material Search &amp; Storage Location</h2>
          <p className="text-[11px] text-slate-500">Search by Material, Category, Warehouse, Rack, Shelf, Bin or Barcode</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search material, rack, shelf, bin, barcode..."
              className="pl-7 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs w-72 focus:outline-none focus:border-[#C8102E]"
            />
          </div>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-xs font-semibold cursor-pointer"
          >
            <Upload size={13} /> Import Material
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Material</th>
              <th className="py-2 px-2">Warehouse</th>
              <th className="py-2 px-2">Rack / Shelf / Bin</th>
              <th className="py-2 px-2 text-right">Available</th>
              <th className="py-2 px-2 text-right">Reserved</th>
              <th className="py-2 px-2 text-right">In-Transit</th>
              <th className="py-2 pl-2 text-right">Blocked (QC)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">No matching materials found.</td>
              </tr>
            ) : (
              rows.map((r, idx) => (
                <tr
                  key={`${r.materialId}-${r.warehouseId}-${idx}`}
                  onClick={() => onSelectMaterial?.(r.materialId)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-2 pr-2">
                    <div className="font-semibold text-slate-900">{r.materialName}</div>
                    <div className="text-[10px] text-slate-400">{r.materialCode} • {r.category}</div>
                  </td>
                  <td className="py-2 px-2 font-medium text-slate-800">{r.warehouseName}</td>
                  <td className="py-2 px-2 font-mono text-slate-600">{r.rack} / {r.shelf} / {r.bin}</td>
                  <td className="py-2 px-2 text-right font-bold text-emerald-700 tabular-nums">{r.availableQty} {r.unit}</td>
                  <td className="py-2 px-2 text-right text-blue-700 tabular-nums">{r.reservedQty}</td>
                  <td className="py-2 px-2 text-right text-amber-700 tabular-nums">{r.inTransitQty}</td>
                  <td className="py-2 pl-2 text-right text-[#C8102E] tabular-nums">{r.blockedQty}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
