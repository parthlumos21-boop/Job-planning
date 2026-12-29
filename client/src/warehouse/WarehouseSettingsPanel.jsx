import { useNavigate } from 'react-router-dom';
import { Settings, Edit3, Plus, Trash2, Navigation, ArrowRightLeft, Download } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';
import { exportRowsToExcel } from '../utils/excelExport';

export default function WarehouseSettingsPanel({
  warehouses = [],
  onAddWarehouse,
  onEditWarehouse,
  onDeleteWarehouse,
  onDirections,
}) {
  const navigate = useNavigate();

  const handleExportHistory = async () => {
    try {
      const data = await warehouseApi.getTransfers();
      exportRowsToExcel(data || [], 'Warehouse_History.xlsx', 'Warehouse History');
    } catch {
      exportRowsToExcel([], 'Warehouse_History.xlsx', 'Warehouse History');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Settings size={16} className="text-[#C8102E]" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">Warehouse Settings &amp; Name Configuration</h2>
            <p className="text-[11px] text-slate-500">
              Rename warehouses, update GPS coordinates, assign managers, or add additional locations
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportHistory}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
          >
            <Download size={13} /> Export History
          </button>
          <button
            type="button"
            onClick={onAddWarehouse}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus size={13} /> Add Warehouse
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 px-2">Warehouse Name</th>
              <th className="py-2 px-2">Role</th>
              <th className="py-2 px-2">City / Address</th>
              <th className="py-2 px-2">GPS Coordinates</th>
              <th className="py-2 px-2">Manager</th>
              <th className="py-2 pl-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {warehouses.map((w) => (
              <tr key={w.id} className="hover:bg-slate-50">
                <td className="py-2.5 pr-2 font-mono font-semibold text-slate-700">{w.code}</td>
                <td className="py-2.5 px-2 font-bold text-slate-900">{w.name}</td>
                <td className="py-2.5 px-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    {w.warehouseRole || 'AUXILIARY'}
                  </span>
                </td>
                <td className="py-2.5 px-2 text-slate-600 truncate max-w-[200px]">
                  {w.city}{w.address ? ` — ${w.address}` : ''}
                </td>
                <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">
                  {Number(w.latitude).toFixed(4)}, {Number(w.longitude).toFixed(4)}
                </td>
                <td className="py-2.5 px-2 text-slate-700">{w.managerName || '—'}</td>
                <td className="py-2.5 pl-2 text-right space-x-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => navigate('/admin/warehouse?tab=overview')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-800 cursor-pointer"
                  >
                    <ArrowRightLeft size={11} /> Stock Transfer
                  </button>
                  <button
                    type="button"
                    onClick={() => onDirections?.(w)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-blue-700 cursor-pointer"
                  >
                    <Navigation size={11} /> Route
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditWarehouse?.(w)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <Edit3 size={11} /> Edit Name / GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteWarehouse?.(w)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-[#C8102E] cursor-pointer"
                  >
                    <Trash2 size={11} /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
