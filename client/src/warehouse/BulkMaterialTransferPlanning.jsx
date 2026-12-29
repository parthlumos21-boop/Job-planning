import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Calendar,
  Bell,
  CloudUpload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Copy,
  User,
  Warehouse,
  Menu,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { warehouseApi } from '../services/warehouseApi';
import { materialManagementApi } from '../services/materialManagementApi';
import BulkTransferStepper from './BulkTransferStepper';
import BulkTransferMaterialTable from './BulkTransferMaterialTable';
import BulkTransferSummaryCard from './BulkTransferSummaryCard';
import BulkTransferBottomPanels from './BulkTransferBottomPanels';

function pickExcelField(rec, keys) {
  const entries = Object.entries(rec || {});
  for (const key of keys) {
    const found = entries.find(([k]) => String(k || '').trim().toLowerCase() === key);
    if (found && found[1] !== '' && found[1] != null) return found[1];
  }
  return '';
}

function parseExcelQty(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const cleaned = String(val ?? '').replace(/,/g, '').replace(/[^0-9.-]/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

const EXCEL_QTY_KEYS = [
  'transfer qty',
  'opening qty',
  'opening stock',
  'total qty',
  'total quantity',
  'available qty',
  'qty',
  'qty.',
  'quantity',
  'stock',
  'balance',
  'pcs',
  'nos',
];

function genRef() {
  const d = new Date();
  const y = d.getFullYear();
  const rnd = String(Math.floor(100 + Math.random() * 900));
  return `TRF-${y}-${rnd}`;
}

export default function BulkMaterialTransferPlanning({
  warehouses = [],
  isAdmin = false,
  onCompleted,
}) {
  const { user } = useAuth();
  const mainWh = warehouses.find((w) => w.isDefaultMain || w.warehouseRole === 'MAIN') || warehouses[0];
  const prodWh =
    warehouses.find((w) => (w.isDefaultProduction || w.warehouseRole === 'PRODUCTION') && w.id !== mainWh?.id) ||
    warehouses.find((w) => w.id !== mainWh?.id) ||
    warehouses[0];

  const [fromWhId, setFromWhId] = useState('');
  const [toWhId, setToWhId] = useState('');
  const [transferRef, setTransferRef] = useState(genRef);
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [responsiblePerson, setResponsiblePerson] = useState(() => user?.name || user?.username || '');

  const [rows, setRows] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [filterMode, setFilterMode] = useState('ALL');
  const [search, setSearch] = useState('');
  const [excelLoadedCount, setExcelLoadedCount] = useState(0);
  const [activeStep, setActiveStep] = useState(3);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [nowStr, setNowStr] = useState(() =>
    new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  );

  useEffect(() => {
    if (!fromWhId && mainWh?.id) setFromWhId(String(mainWh.id));
    if (!toWhId && prodWh?.id) setToWhId(String(prodWh.id));
  }, [fromWhId, toWhId, mainWh, prodWh]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowStr(
        new Date().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      );
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const loadSourceMaterials = useCallback(async (whId) => {
    if (!whId) return;
    try {
      const data = await materialManagementApi.getTransferPlanningMaterials(Number(whId));
      const mapped = (data || []).map((m) => ({
        ...m,
        rowKey: `mat-${m.materialId}`,
        transferQty: m.totalStock > 0 ? m.totalStock : 0,
      }));
      setRows(mapped);
      setSelectedIds(mapped.filter((m) => m.totalStock > 0).map((m) => m.rowKey));
    } catch {
      setRows([]);
      setSelectedIds([]);
    }
  }, []);

  useEffect(() => {
    if (fromWhId) loadSourceMaterials(fromWhId);
  }, [fromWhId, loadSourceMaterials]);

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setSuccessMsg('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const raw = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (raw.length === 0) {
        setError('Excel file is empty.');
        return;
      }

      const byCode = new Map(rows.map((r) => [String(r.materialCode || '').trim().toLowerCase(), r]));
      const byName = new Map(rows.map((r) => [String(r.materialName || '').trim().toLowerCase(), r]));
      const matchedKeys = [];
      const qtyOverrides = new Map();
      const jobOverrides = new Map();
      const panelOverrides = new Map();
      const newRows = [];

      raw.forEach((rec, idx) => {
        const code = String(pickExcelField(rec, ['material code', 'code', 'sku', 'item code'])).trim();
        const job = String(pickExcelField(rec, ['job no', 'job number', 'jobno', 'job'])).trim();
        const name = String(
          pickExcelField(rec, ['material name', 'material', 'item name', 'description', 'name']) || job
        ).trim();
        if (!name && !code) return;

        const spec = String(pickExcelField(rec, ['specification', 'spec', 'specs', 'rating'])).trim();
        const category = String(pickExcelField(rec, ['category', 'type', 'group']) || 'Others').trim();
        const unit = String(pickExcelField(rec, ['unit', 'uom']) || 'pcs').trim();
        const panel = String(pickExcelField(rec, ['panel type', 'panel', 'panel name'])).trim();
        const qty = parseExcelQty(pickExcelField(rec, EXCEL_QTY_KEYS));

        const match =
          (code && byCode.get(code.toLowerCase())) || (name && byName.get(name.toLowerCase()));

        if (match) {
          matchedKeys.push(match.rowKey);
          if (qty > 0) qtyOverrides.set(match.rowKey, Math.min(qty, Math.max(match.totalStock, qty)));
          if (job) jobOverrides.set(match.rowKey, job);
          if (panel) panelOverrides.set(match.rowKey, panel);
        } else {
          const rowKey = `excel-${Date.now()}-${idx}`;
          newRows.push({
            rowKey,
            materialId: null,
            isExcelNew: true,
            materialCode: code || 'AUTO',
            materialName: name || code,
            specification: spec,
            category,
            unit,
            totalStock: qty,
            reservedQty: 0,
            availableQty: qty,
            minimumStock: 0,
            belowMinStock: false,
            transferQty: qty,
            jobNumber: job,
            panelType: panel,
            linkedReservations: [],
          });
          matchedKeys.push(rowKey);
        }
      });

      if (matchedKeys.length === 0) {
        setError('No readable rows found in Excel. Include a "Material Name", "Name", or "Job No" column.');
      } else {
        setRows((prev) => [
          ...prev.map((r) =>
            qtyOverrides.has(r.rowKey) || jobOverrides.has(r.rowKey) || panelOverrides.has(r.rowKey)
              ? {
                  ...r,
                  transferQty: qtyOverrides.get(r.rowKey) ?? r.transferQty,
                  jobNumber: jobOverrides.get(r.rowKey) || r.jobNumber,
                  panelType: panelOverrides.get(r.rowKey) || r.panelType,
                }
              : r
          ),
          ...newRows,
        ]);
        setSelectedIds(Array.from(new Set(matchedKeys)));
        setExcelLoadedCount(matchedKeys.length);
        setActiveStep(3);
      }
    } catch {
      setError('Failed to read Excel / CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleOne = (rowKey, checked) => {
    setSelectedIds((prev) => (checked ? Array.from(new Set([...prev, rowKey])) : prev.filter((id) => id !== rowKey)));
  };

  const handleToggleAll = (keys, checked) => {
    setSelectedIds((prev) =>
      checked ? Array.from(new Set([...prev, ...keys])) : prev.filter((id) => !keys.includes(id))
    );
  };

  const handleQtyChange = (rowKey, val) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowKey !== rowKey) return r;
        const rawNum = Math.max(0, Number(val) || 0);
        const n = r.isExcelNew ? rawNum : Math.min(r.totalStock, rawNum);
        return r.isExcelNew ? { ...r, transferQty: n, totalStock: n, availableQty: n } : { ...r, transferQty: n };
      })
    );
  };

  const selectedRowsAll = rows.filter((r) => selectedIds.includes(r.rowKey));
  const selectedRows = selectedRowsAll.filter((r) => Number(r.transferQty) > 0);
  const fromWarehouse = warehouses.find((w) => String(w.id) === String(fromWhId));
  const toWarehouse = warehouses.find((w) => String(w.id) === String(toWhId));

  const handleBulkDeleteSelected = async () => {
    const materialIds = Array.from(
      new Set(selectedRowsAll.map((r) => r.materialId).filter((id) => id != null))
    );
    if (materialIds.length === 0) return;
    const ok = window.confirm(
      `Delete ${materialIds.length} selected material(s)? This removes their stock, reservations, and movement history.`
    );
    if (!ok) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await warehouseApi.bulkDeleteMaterials(materialIds);
      setSelectedIds([]);
      setSuccessMsg(`Deleted ${res?.deletedCount ?? materialIds.length} material(s).`);
      await loadSourceMaterials(fromWhId);
      onCompleted?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to delete selected materials.');
    } finally {
      setBusy(false);
    }
  };

  const executePlan = async (mode) => {
    if (!fromWhId || !toWhId) {
      setError('Please select both From Warehouse and To Warehouse.');
      return;
    }
    if (fromWhId === toWhId) {
      setError('Source and destination warehouses must be different.');
      return;
    }
    if (selectedRowsAll.length === 0) {
      setError('Please select at least one material from the list.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      let itemsToTransfer = selectedRows;
      const newExcelRows = selectedRowsAll.filter((r) => r.isExcelNew);

      // Auto-register any new Excel rows into From Warehouse first, then resolve IDs
      if (mode === 'APPROVE_DISPATCH' && newExcelRows.length > 0) {
        await warehouseApi.bulkCreateMaterials({
          warehouseId: Number(fromWhId),
          rows: newExcelRows.map((r) => ({
            sku: r.materialCode && r.materialCode !== 'AUTO' ? r.materialCode : null,
            name: r.materialName,
            jobNumber: r.jobNumber || '',
            category: r.category || 'Others',
            unit: r.unit || 'pcs',
            openingQty: Number(r.transferQty || 0),
            minimumStock: 0,
            defaultPurchaseLocation: fromWarehouse?.address || fromWarehouse?.city || '',
          })),
        });

        const freshList = await materialManagementApi.getTransferPlanningMaterials(Number(fromWhId));
        const byName = new Map((freshList || []).map((m) => [String(m.materialName || '').trim().toLowerCase(), m]));
        const byCode = new Map((freshList || []).map((m) => [String(m.materialCode || '').trim().toLowerCase(), m]));

        const resolved = [];
        selectedRowsAll.forEach((r) => {
          const qty = Number(r.transferQty || 0);
          if (qty <= 0) return;
          if (r.materialId) {
            resolved.push(r);
          } else {
            const match =
              (r.materialCode && r.materialCode !== 'AUTO' && byCode.get(r.materialCode.toLowerCase())) ||
              byName.get(String(r.materialName || '').trim().toLowerCase());
            if (match) {
              resolved.push({ ...r, materialId: match.materialId, materialCode: match.materialCode });
            }
          }
        });
        itemsToTransfer = resolved;
      }

      if (itemsToTransfer.length === 0) {
        if (newExcelRows.length > 0) {
          setSuccessMsg(
            `Added ${newExcelRows.length} new material(s) to ${fromWarehouse?.name || 'source warehouse'}. Enter Transfer Qty > 0 to hand over to ${toWarehouse?.name || 'Warehouse 2'}.`
          );
          await loadSourceMaterials(fromWhId);
          onCompleted?.();
          setBusy(false);
          return;
        }
        setError('Please enter Transfer Qty > 0 for at least one selected material.');
        setBusy(false);
        return;
      }

      const res = await materialManagementApi.executeBulkTransferPlan({
        fromWarehouseId: Number(fromWhId),
        toWarehouseId: Number(toWhId),
        transferRef,
        transferDate,
        responsiblePerson,
        mode,
        items: itemsToTransfer.map((r) => ({
          materialId: r.materialId,
          materialCode: r.materialCode,
          transferQty: Number(r.transferQty),
          jobNumber: r.jobNumber || '',
          panelType: r.panelType || '',
        })),
      });
      setSuccessMsg(
        mode === 'DRAFT'
          ? `Saved draft ${res.transferRef} (${res.count} material(s)).`
          : mode === 'SUBMIT'
            ? `Submitted ${res.transferRef} for approval (${res.count} material(s)).`
            : `Handed over ${res.count} material(s) → ${toWarehouse?.name || 'Warehouse 2'} (${res.transferRef}, reservations preserved!).`
      );
      setActiveStep(mode === 'APPROVE_DISPATCH' ? 6 : 4);
      setTransferRef(genRef());
      setExcelLoadedCount(0);
      await loadSourceMaterials(fromWhId);
      onCompleted?.();
    } catch (err) {
      setError(err?.response?.data?.detail || 'Failed to process bulk transfer plan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Menu size={18} className="text-blue-700" />
          <h1 className="text-base font-bold text-slate-900">Bulk Material Transfer Planning</h1>
        </div>
        <div className="flex items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Live
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 font-medium">
            <Calendar size={13} /> {nowStr}
          </span>
          <div className="relative p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600">
            <Bell size={15} />
            {selectedRows.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#C8102E] text-white text-[9px] font-bold flex items-center justify-center">
                {selectedRows.length}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Top 5 Control Selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">From Warehouse</label>
          <div className="flex items-center gap-1.5">
            <Warehouse size={14} className="text-blue-700 shrink-0" />
            <select
              value={fromWhId}
              onChange={(e) => setFromWhId(e.target.value)}
              className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">To Warehouse</label>
          <div className="flex items-center gap-1.5">
            <Warehouse size={14} className="text-blue-700 shrink-0" />
            <select
              value={toWhId}
              onChange={(e) => setToWhId(e.target.value)}
              className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Transfer ID</label>
          <div className="flex items-center justify-between gap-1.5">
            <input
              value={transferRef}
              onChange={(e) => setTransferRef(e.target.value)}
              className="w-full text-xs font-bold font-mono text-slate-900 bg-transparent focus:outline-none"
            />
            <button
              type="button"
              title="Copy Transfer ID"
              onClick={() => navigator.clipboard?.writeText(transferRef)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            >
              <Copy size={13} />
            </button>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Transfer Date</label>
          <input
            type="date"
            value={transferDate}
            onChange={(e) => setTransferDate(e.target.value)}
            className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
          />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-3 py-2">
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Responsible Person</label>
          <div className="flex items-center gap-1.5">
            <User size={14} className="text-slate-500 shrink-0" />
            <input
              value={responsiblePerson}
              onChange={(e) => setResponsiblePerson(e.target.value)}
              placeholder="Name"
              className="w-full text-xs font-bold text-slate-900 bg-transparent focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
          <CloudUpload size={14} /> Import Excel
          <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} className="hidden" />
        </label>

        <button
          type="button"
          onClick={() => materialManagementApi.downloadBulkTransferTemplate()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
        >
          <Download size={14} /> Download Template
        </button>

        {excelLoadedCount > 0 && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 size={14} className="text-emerald-600" />
            Excel file loaded: {excelLoadedCount} materials
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-[#C8102E] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 6-Step Stepper */}
      <BulkTransferStepper
        activeStep={activeStep}
        toWarehouseLabel={toWarehouse?.code || toWarehouse?.name || 'WH-02'}
      />

      {/* 9/3 Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-9 min-w-0">
          <BulkTransferMaterialTable
            rows={rows}
            selectedIds={selectedIds}
            onToggleOne={handleToggleOne}
            onToggleAll={handleToggleAll}
            onQtyChange={handleQtyChange}
            filterMode={filterMode}
            onFilterModeChange={setFilterMode}
            search={search}
            onSearchChange={setSearch}
            toWarehouseName={toWarehouse?.name || 'Warehouse 2'}
            isAdmin={isAdmin}
            busy={busy}
            canSend={selectedRows.length > 0 && Boolean(fromWhId) && Boolean(toWhId) && fromWhId !== toWhId}
            onSendToWh2={() => executePlan('APPROVE_DISPATCH')}
            onBulkDelete={handleBulkDeleteSelected}
          />
        </div>
        <div className="lg:col-span-3 min-w-0">
          <BulkTransferSummaryCard
            selectedRows={selectedRows}
            isAdmin={isAdmin}
            busy={busy}
            onSaveDraft={() => executePlan('DRAFT')}
            onSubmitApproval={() => executePlan('SUBMIT')}
            onApproveDispatch={() => executePlan('APPROVE_DISPATCH')}
          />
        </div>
      </div>

      {/* Bottom 2 Panels */}
      <BulkTransferBottomPanels
        selectedRows={selectedRows}
        fromWarehouse={fromWarehouse}
        toWarehouse={toWarehouse}
        readyToDispatch={selectedRows.length > 0}
      />
    </div>
  );
}
