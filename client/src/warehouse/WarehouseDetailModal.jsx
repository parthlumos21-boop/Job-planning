import { useEffect, useState } from 'react';
import { X, MapPin, User, Phone, Trash2 } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export default function WarehouseDetailModal({ warehouseId, isAdmin = false, onDelete, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!warehouseId) return;
    setLoading(true);
    warehouseApi
      .getLocationDetails(warehouseId)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [warehouseId]);

  if (!warehouseId) return null;

  const wh = data?.warehouse;
  const sum = data?.summary;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {wh ? `${wh.name} (${wh.code})` : 'Warehouse Details'}
            </h3>
            {wh && (
              <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-3 mt-0.5">
                <span className="inline-flex items-center gap-1"><MapPin size={11} /> {wh.address}, {wh.city} ({Number(wh.latitude).toFixed(4)}, {Number(wh.longitude).toFixed(4)})</span>
                <span className="inline-flex items-center gap-1"><User size={11} /> {wh.managerName || '—'}</span>
                {wh.contactPhone && <span className="inline-flex items-center gap-1"><Phone size={11} /> {wh.contactPhone}</span>}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {loading || !data ? (
            <p className="text-slate-400 py-8 text-center">Loading warehouse inventory details...</p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">Material Types</div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">{sum.totalMaterialTypes}</div>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-[10px] font-semibold uppercase text-emerald-700">Available Stock</div>
                  <div className="text-lg font-bold text-emerald-800 mt-0.5">{sum.availableStock.toLocaleString()}</div>
                </div>
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                  <div className="text-[10px] font-semibold uppercase text-blue-700">Reserved Stock</div>
                  <div className="text-lg font-bold text-blue-800 mt-0.5">{sum.reservedStock.toLocaleString()}</div>
                </div>
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200">
                  <div className="text-[10px] font-semibold uppercase text-[#C8102E]">Low Stock</div>
                  <div className="text-lg font-bold text-[#C8102E] mt-0.5">{sum.lowStockMaterials}</div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-2">Stored Materials</h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3">Code</th>
                        <th className="py-2 px-3">Material Name</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3 text-right">Available</th>
                        <th className="py-2 px-3 text-right">Reserved</th>
                        <th className="py-2 px-3 text-right">Total</th>
                        <th className="py-2 px-3 text-right">Last Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.materials.map((m) => (
                        <tr key={m.materialId} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono text-slate-600">{m.sku}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{m.materialName}</td>
                          <td className="py-2 px-3 text-slate-600">{m.category}</td>
                          <td className="py-2 px-3 text-right font-semibold text-emerald-700 tabular-nums">{m.availableQty}</td>
                          <td className="py-2 px-3 text-right text-blue-700 tabular-nums">{m.reservedQty}</td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900 tabular-nums">{m.totalQty}</td>
                          <td className="py-2 px-3 text-right text-slate-400">
                            {m.lastUpdated ? new Date(m.lastUpdated).toLocaleDateString() : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-2">Recent Transactions</h4>
                <div className="space-y-1.5">
                  {data.recentTransactions.map((t) => (
                    <div key={t.id} className="flex items-center justify-between p-2 rounded-lg border border-slate-100 bg-slate-50">
                      <div>
                        <span className="font-bold text-slate-800">{t.transactionType}</span> — {t.materialName}
                        <div className="text-[10px] text-slate-500">
                          {t.fromLocation} → {t.toLocation} • By {t.performedByName}
                        </div>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">{t.quantity}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200 bg-slate-50 text-xs">
          {isAdmin && wh ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete?.(wh);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#C8102E] font-semibold cursor-pointer"
            >
              <Trash2 size={13} /> Delete Warehouse
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
