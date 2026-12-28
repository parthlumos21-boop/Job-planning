import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { warehouseApi } from '../services/warehouseApi';

export function StockTransactionModal({ mode, warehouses = [], materials = [], onClose, onSaved }) {
  const [form, setForm] = useState({
    warehouseId: warehouses[0]?.id || '',
    fromWarehouseId: warehouses[0]?.id || '',
    toWarehouseId: warehouses[1]?.id || warehouses[0]?.id || '',
    materialId: materials[0]?.id || '',
    quantity: 1,
    jobNumber: '',
    department: '',
    purchaseLocation: '',
    vendorName: '',
    referenceNo: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!mode) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (mode === 'INWARD') {
        await warehouseApi.recordInward({
          warehouseId: Number(form.warehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          purchaseLocation: form.purchaseLocation,
          vendorName: form.vendorName,
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      } else if (mode === 'OUTWARD') {
        await warehouseApi.recordOutward({
          warehouseId: Number(form.warehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          jobNumber: form.jobNumber,
          department: form.department,
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      } else if (mode === 'TRANSFER') {
        await warehouseApi.recordTransfer({
          fromWarehouseId: Number(form.fromWarehouseId),
          toWarehouseId: Number(form.toWarehouseId),
          materialId: Number(form.materialId),
          quantity: Number(form.quantity),
          referenceNo: form.referenceNo,
          notes: form.notes,
        });
      }
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Transaction failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            {mode === 'INWARD' ? 'Record Material Inward' : mode === 'OUTWARD' ? 'Record Material Outward' : 'Stock Transfer'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Material *</label>
            <select
              required
              value={form.materialId}
              onChange={(e) => setForm({ ...form, materialId: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.sku})</option>
              ))}
            </select>
          </div>

          {mode === 'TRANSFER' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">From Warehouse *</label>
                <select
                  required
                  value={form.fromWarehouseId}
                  onChange={(e) => setForm({ ...form, fromWarehouseId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                >
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To Warehouse *</label>
                <select
                  required
                  value={form.toWarehouseId}
                  onChange={(e) => setForm({ ...form, toWarehouseId: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                >
                  {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Warehouse *</label>
              <select
                required
                value={form.warehouseId}
                onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              >
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reference / Challan No</label>
              <input
                value={form.referenceNo}
                onChange={(e) => setForm({ ...form, referenceNo: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          {mode === 'INWARD' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Purchase Location</label>
                <input
                  value={form.purchaseLocation}
                  onChange={(e) => setForm({ ...form, purchaseLocation: e.target.value })}
                  placeholder="e.g. GIDC Naroda, Ahmedabad"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vendor / Supplier</label>
                <input
                  value={form.vendorName}
                  onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
                  placeholder="Supplier name"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          )}

          {mode === 'OUTWARD' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Job Number</label>
                <input
                  value={form.jobNumber}
                  onChange={(e) => setForm({ ...form, jobNumber: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Department</label>
                <input
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="Production / Design"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Processing...' : 'Confirm'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MaterialCreateModal({ open, onClose, onSaved }) {
  const [form, setForm] = useState({
    sku: '',
    name: '',
    category: 'Electrical',
    unit: 'pcs',
    minimumStock: 10,
    reorderQuantity: 25,
    unitCost: 0,
    defaultPurchaseLocation: '',
  });
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await warehouseApi.createMaterial({
        ...form,
        minimumStock: Number(form.minimumStock),
        reorderQuantity: Number(form.reorderQuantity),
        unitCost: Number(form.unitCost),
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to add material.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Add New Material</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
          {error && <div className="p-2.5 rounded-lg bg-rose-50 text-[#C8102E] border border-rose-200">{error}</div>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">SKU *</label>
              <input required value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Category *</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300">
                <option value="Electrical">Electrical</option>
                <option value="Mechanical">Mechanical</option>
                <option value="Control Panel">Control Panel</option>
                <option value="Others">Others</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Material Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit</label>
              <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Minimum Stock</label>
              <input type="number" min="0" value={form.minimumStock} onChange={(e) => setForm({ ...form, minimumStock: e.target.value })} className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Default Purchase Location</label>
              <input value={form.defaultPurchaseLocation} onChange={(e) => setForm({ ...form, defaultPurchaseLocation: e.target.value })} placeholder="e.g. Ahmedabad / Vadodara Vendor" className="w-full px-3 py-1.5 rounded-lg border border-slate-300" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#C8102E] text-white font-semibold cursor-pointer">Save Material</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function MaterialDetailDrawer({ materialId, onClose }) {
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!materialId) return;
    setDetail(null);
    warehouseApi.getMaterialDetail(materialId).then(setDetail).catch(() => setDetail(null));
  }, [materialId]);

  if (!materialId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
      <div className="bg-white w-full max-w-md h-full shadow-2xl border-l border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {detail?.material?.name || 'Material Stock Detail'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {detail?.material?.sku} • {detail?.material?.category} • Min Stock: {detail?.material?.minimumStock}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {!detail ? (
            <p className="text-slate-400">Loading material details...</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-slate-500">Purchase Origin:</span>{' '}
                  <strong className="text-slate-900">
                    {detail.lastInward?.purchaseLocation || detail.material?.defaultPurchaseLocation || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Last Inward:</span>{' '}
                  <span className="text-slate-800">
                    {detail.lastInward ? `${detail.lastInward.quantity} → ${detail.lastInward.toWarehouse}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Last Outward:</span>{' '}
                  <span className="text-slate-800">
                    {detail.lastOutward ? `${detail.lastOutward.quantity} from ${detail.lastOutward.fromWarehouse}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Last Transfer:</span>{' '}
                  <span className="text-slate-800">
                    {detail.lastTransfer ? `${detail.lastTransfer.fromWarehouse} → ${detail.lastTransfer.toWarehouse} (${detail.lastTransfer.quantity})` : '—'}
                  </span>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2">Stock by Warehouse</h4>
                <div className="space-y-1.5">
                  {detail.stockByWarehouse.map((s) => (
                    <div key={s.warehouseId} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <div>
                        <div className="font-semibold text-slate-900">{s.warehouseName}</div>
                        <div className="text-[10px] text-slate-500">{s.city} • Rack {s.rackLocation || '—'}</div>
                      </div>
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-slate-900">{s.availableQuantity} avail</div>
                        <div className="text-[10px] text-slate-400">
                          Total: {s.quantity} | Res: {s.reservedQuantity}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 mb-2">Recent Transactions</h4>
                <div className="space-y-1.5">
                  {detail.recentTransactions.map((t) => (
                    <div key={t.id} className="p-2 rounded border border-slate-100 flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-slate-800">{t.transactionType}</div>
                        <div className="text-[10px] text-slate-500">
                          {t.fromWarehouse || 'External'} → {t.toWarehouse || 'Job'} • {t.performedByName}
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
      </div>
    </div>
  );
}
