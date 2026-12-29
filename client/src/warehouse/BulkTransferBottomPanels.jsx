import { ClipboardList, ArrowRight, Truck, Warehouse, CheckCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function BulkTransferBottomPanels({
  selectedRows = [],
  fromWarehouse,
  toWarehouse,
  readyToDispatch = false,
}) {
  const navigate = useNavigate();

  const mappingRows = selectedRows.flatMap((r) =>
    (r.linkedReservations || []).map((lr) => ({
      key: `${r.rowKey}-${lr.reservationId}`,
      jobNumber: lr.jobNumber || '—',
      panelType: lr.panelType || 'GENERAL',
      reservationId: lr.reservationId,
      reservedQty: lr.reservedQty,
      destination: toWarehouse?.code || toWarehouse?.name || 'WH-02',
    }))
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* Left: Reservation Mapping Details */}
      <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <ClipboardList size={16} className="text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Reservation Mapping Details</h3>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/material-management')}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            View Details <ArrowRight size={12} />
          </button>
        </div>

        <div className="overflow-x-auto max-h-44 overflow-y-auto flex-1">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 text-[10px] font-semibold text-slate-500 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="py-2 px-3">Job Number</th>
                <th className="py-2 px-2">Panel Type</th>
                <th className="py-2 px-2">Reservation ID</th>
                <th className="py-2 px-2 text-right">Reserved Qty</th>
                <th className="py-2 px-3">Destination</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {mappingRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    Select reserved materials above to see job &amp; panel reservation mappings.
                  </td>
                </tr>
              ) : (
                mappingRows.map((m) => (
                  <tr key={m.key} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-semibold text-slate-900">{m.jobNumber}</td>
                    <td className="py-2 px-2 text-slate-600">{m.panelType}</td>
                    <td className="py-2 px-2 font-mono text-[11px] text-blue-700 font-semibold">{m.reservationId}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-slate-800">{m.reservedQty}</td>
                    <td className="py-2 px-3 font-semibold text-slate-700">{m.destination}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Warehouse Movement Preview */}
      <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-200">
          <Truck size={16} className="text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Warehouse Movement Preview</h3>
        </div>

        <div className="p-4 flex-1 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4">
          <div className="flex items-center justify-between gap-3 flex-1 min-w-[230px]">
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
                <Warehouse size={26} />
              </div>
              <div className="text-xs font-bold text-slate-900 mt-1 truncate max-w-[100px]">
                {fromWarehouse?.name || 'Warehouse 1'}
              </div>
              <div className="text-[10px] text-slate-400">(Source)</div>
            </div>

            <div className="flex-1 flex flex-col items-center gap-1 px-1">
              <Truck size={26} className="text-blue-700" />
              <div className="w-full h-0.5 bg-blue-600 relative rounded-full">
                <ArrowRight size={14} className="text-blue-600 absolute -right-1.5 -top-[6px]" />
              </div>
            </div>

            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
                <Warehouse size={26} />
              </div>
              <div className="text-xs font-bold text-slate-900 mt-1 truncate max-w-[100px]">
                {toWarehouse?.name || 'Warehouse 2'}
              </div>
              <div className="text-[10px] text-slate-400">(Destination)</div>
            </div>
          </div>

          <div
            className={`px-4 py-3 rounded-xl border flex flex-col items-center justify-center text-center min-w-[120px] shrink-0 ${
              readyToDispatch
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <CheckCircle2 size={24} className={readyToDispatch ? 'text-emerald-600' : 'text-slate-400'} />
            <div className="text-xs font-bold mt-1 leading-tight">
              {readyToDispatch ? 'Ready for Dispatch' : 'Select Materials'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
