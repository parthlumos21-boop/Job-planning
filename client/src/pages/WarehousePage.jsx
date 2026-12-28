import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/authUtils';
import { warehouseApi } from '../services/warehouseApi';
import WarehouseKpiRow from '../warehouse/WarehouseKpiRow';
import WarehouseCardsGrid from '../warehouse/WarehouseCardsGrid';
import StockTrendChart from '../warehouse/StockTrendChart';
import WarehouseGpsMap from '../warehouse/WarehouseGpsMap';
import WarehouseLocationModal from '../warehouse/WarehouseLocationModal';
import WarehouseDirectionsModal from '../warehouse/WarehouseDirectionsModal';
import WarehouseDetailModal from '../warehouse/WarehouseDetailModal';
import MaterialLocationTracking from '../warehouse/MaterialLocationTracking';
import StockByCategoryDonut from '../warehouse/StockByCategoryDonut';
import LowStockAlertsTable from '../warehouse/LowStockAlertsTable';
import RecentMovementsTable from '../warehouse/RecentMovementsTable';
import WarehouseActivityFeed from '../warehouse/WarehouseActivityFeed';
import RecentProductionMaterialsTable from '../warehouse/RecentProductionMaterialsTable';
import JobMaterialRequestsPanel from '../warehouse/JobMaterialRequestsPanel';
import MaterialImportModal from '../warehouse/MaterialImportModal';
import GlobalMaterialSearch from '../warehouse/GlobalMaterialSearch';
import TransferWorkflowPanel from '../warehouse/TransferWorkflowPanel';
import ReturnQcPanel from '../warehouse/ReturnQcPanel';
import WarehouseSettingsPanel from '../warehouse/WarehouseSettingsPanel';
import ProductionIssueConsumptionPanel from '../warehouse/ProductionIssueConsumptionPanel';
import {
  StockTransactionModal,
  MaterialCreateModal,
  MaterialDetailDrawer,
} from '../warehouse/WarehouseModals';

export default function WarehousePage() {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';

  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState(null);
  const [period, setPeriod] = useState('30d');
  const [trendSeries, setTrendSeries] = useState([]);
  const [trendLoading, setTrendLoading] = useState(false);

  const [warehouses, setWarehouses] = useState([]);
  const [selectedWhId, setSelectedWhId] = useState(null);
  const [trackedMaterialId, setTrackedMaterialId] = useState('');
  const [categoryData, setCategoryData] = useState({ totalStock: 0, categories: [] });
  const [locTracking, setLocTracking] = useState({ summary: { inStock: 0, lowStock: 0, outOfStock: 0 }, rows: [] });
  const [materials, setMaterials] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [workflowAlerts, setWorkflowAlerts] = useState({});
  const [transactions, setTransactions] = useState([]);
  const [activityEvents, setActivityEvents] = useState([]);
  const [productionRows, setProductionRows] = useState([]);
  const [requests, setRequests] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [returns, setReturns] = useState([]);

  // Modals / Drawers
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [editingWh, setEditingWh] = useState(null);
  const [initialPin, setInitialPin] = useState(null);
  const [detailWhId, setDetailWhId] = useState(null);
  const [directionsWh, setDirectionsWh] = useState(null);
  const [txMode, setTxMode] = useState(null);
  const [matCreateOpen, setMatCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [selectedMaterialId, setSelectedMaterialId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        warehouseApi.getKpis(),
        warehouseApi.getLocations(),
        warehouseApi.getStockByCategory(),
        warehouseApi.getInventoryLocations(),
        warehouseApi.getMaterials(),
        warehouseApi.getLowStockAlerts(50),
        warehouseApi.getTransactions({ limit: 30 }),
        warehouseApi.getActivityFeed(25),
        warehouseApi.getProductionMaterials(20),
        warehouseApi.getRequests(),
        warehouseApi.getTransfers(),
        warehouseApi.getReturns(),
        warehouseApi.getWorkflowAlerts(),
      ]);
      const val = (idx, fallback) =>
        results[idx]?.status === 'fulfilled' && results[idx].value !== undefined
          ? results[idx].value
          : fallback;

      const whRes = val(1, []);
      setKpis(val(0, null));
      setWarehouses(whRes);
      if (whRes.length > 0 && !selectedWhId) setSelectedWhId(whRes[0].id);
      setCategoryData(val(2, { totalStock: 0, categories: [] }));
      setLocTracking(val(3, { summary: { inStock: 0, lowStock: 0, outOfStock: 0 }, rows: [] }));
      setMaterials(val(4, []));
      setAlerts(val(5, []));
      setTransactions(val(6, []));
      setActivityEvents(val(7, []));
      setProductionRows(val(8, []));
      setRequests(val(9, []));
      setTransfers(val(10, []));
      setReturns(val(11, []));
      setWorkflowAlerts(val(12, {}));
    } catch (err) {
      console.error('Failed to load warehouse dashboard:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedWhId]);

  const loadTrend = useCallback(async (p) => {
    setTrendLoading(true);
    try {
      const res = await warehouseApi.getStockTrend(p);
      setTrendSeries(res?.series || []);
    } catch {
      setTrendSeries([]);
    } finally {
      setTrendLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    loadTrend(period);
  }, [period, loadTrend]);

  const handleSaveWarehouse = async (form, id) => {
    if (id) {
      await warehouseApi.updateLocation(id, form);
    } else {
      await warehouseApi.createLocation(form);
    }
    await loadAll();
  };

  const handleDeleteWarehouse = async (wh) => {
    if (!window.confirm(`Delete warehouse "${wh.name}"?`)) return;
    try {
      await warehouseApi.deleteLocation(wh.id, false);
      if (selectedWhId === wh.id) setSelectedWhId(null);
      await loadAll();
    } catch (err) {
      const msg = err?.response?.data?.detail || '';
      if (err?.response?.status === 400 && window.confirm(`${msg}\n\nForce delete "${wh.name}" and its inventory records?`)) {
        await warehouseApi.deleteLocation(wh.id, true);
        if (selectedWhId === wh.id) setSelectedWhId(null);
        await loadAll();
      } else if (msg) {
        alert(msg);
      }
    }
  };

  const handleDeleteMaterial = async (row) => {
    if (!window.confirm(`Delete material "${row.materialName}" (${row.sku})?`)) return;
    try {
      await warehouseApi.deleteMaterial(row.materialId, false);
      await loadAll();
    } catch (err) {
      const msg = err?.response?.data?.detail || '';
      if (err?.response?.status === 400 && window.confirm(`${msg}\n\nForce delete "${row.materialName}" and its stock history?`)) {
        await warehouseApi.deleteMaterial(row.materialId, true);
        await loadAll();
      } else if (msg) {
        alert(msg);
      }
    }
  };

  const mainWh = warehouses.find((w) => w.isDefaultMain || w.warehouseRole === 'MAIN') || warehouses[0];
  const prodWh = warehouses.find((w) => w.isDefaultProduction || w.warehouseRole === 'PRODUCTION') || warehouses[1];
  const mainName = mainWh?.name || 'Warehouse 1';
  const prodName = prodWh?.name || 'Warehouse 2';

  const tabs = [
    { key: 'overview', label: 'Warehouse & GPS' },
    { key: 'main', label: mainName },
    { key: 'production', label: prodName },
    { key: 'search', label: 'Material Search & Import' },
    ...(isAdmin ? [{ key: 'settings', label: 'Warehouse Settings' }] : []),
  ];

  return (
    <div className="space-y-4 pb-8">
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-1.5 h-6 rounded-full bg-[#C8102E] shrink-0" />
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-tight">
            Warehouse &amp; Materials
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8102E] hover:bg-[#A60D25] text-white text-xs font-semibold cursor-pointer shadow-2xs"
          >
            <Upload size={13} /> Import Material
          </button>
          <button
            type="button"
            onClick={() => {
              loadAll();
              loadTrend(period);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shadow-2xs"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs synced with WAREHOUSE TOOLS sidebar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 pb-0">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setSearchParams({ tab: t.key })}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-lg border border-b-0 transition-colors cursor-pointer ${
              activeTab === t.key
                ? 'bg-[#C8102E] text-white border-[#C8102E]'
                : 'bg-white text-slate-600 border-slate-200 hover:text-[#C8102E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'settings' && isAdmin && (
        <WarehouseSettingsPanel
          warehouses={warehouses}
          onAddWarehouse={() => {
            setEditingWh(null);
            setInitialPin(null);
            setWhModalOpen(true);
          }}
          onEditWarehouse={(wh) => {
            setEditingWh(wh);
            setInitialPin(null);
            setWhModalOpen(true);
          }}
          onDeleteWarehouse={handleDeleteWarehouse}
          onDirections={(wh) => setDirectionsWh(wh)}
        />
      )}

      {activeTab === 'search' && (
        <>
          <GlobalMaterialSearch
            onSelectMaterial={setSelectedMaterialId}
            onOpenImport={() => setImportOpen(true)}
          />
          <MaterialLocationTracking
            summary={locTracking.summary}
            rows={locTracking.rows}
            isAdmin={isAdmin}
            onSelectMaterial={setSelectedMaterialId}
            onTrackOnMap={(matId, whId) => {
              setTrackedMaterialId(String(matId));
              setSelectedWhId(whId);
              setSearchParams({ tab: 'overview' });
            }}
            onAddMaterial={() => setMatCreateOpen(true)}
            onDeleteMaterial={handleDeleteMaterial}
          />
        </>
      )}

      {activeTab === 'main' && (
        <>
          <MaterialLocationTracking
            summary={locTracking.summary}
            rows={mainWh ? locTracking.rows.filter((r) => r.warehouseId === mainWh.id) : locTracking.rows}
            isAdmin={isAdmin}
            onSelectMaterial={setSelectedMaterialId}
            onTrackOnMap={(matId, whId) => {
              setTrackedMaterialId(String(matId));
              setSelectedWhId(whId);
              setSearchParams({ tab: 'overview' });
            }}
            onAddMaterial={() => setMatCreateOpen(true)}
            onDeleteMaterial={handleDeleteMaterial}
          />
          <TransferWorkflowPanel
            transfers={transfers}
            materials={materials}
            mainName={mainName}
            prodName={prodName}
            onRefresh={loadAll}
          />
          <ReturnQcPanel
            returns={returns}
            materials={materials}
            mainName={mainName}
            prodName={prodName}
            onRefresh={loadAll}
          />
        </>
      )}

      {activeTab === 'production' && (
        <>
          <TransferWorkflowPanel
            transfers={transfers}
            materials={materials}
            mainName={mainName}
            prodName={prodName}
            onRefresh={loadAll}
          />
          <ProductionIssueConsumptionPanel
            materials={materials}
            prodName={prodName}
            onRefresh={loadAll}
          />
          <ReturnQcPanel
            returns={returns}
            materials={materials}
            mainName={mainName}
            prodName={prodName}
            onRefresh={loadAll}
          />
        </>
      )}

      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Low Stock</span>
              <strong className="text-[#C8102E]">{workflowAlerts.lowStock ?? 0}</strong>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Pending Transfer</span>
              <strong className="text-amber-700">{workflowAlerts.pendingTransferApproval ?? 0}</strong>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Awaiting WH2 Receipt</span>
              <strong className="text-blue-700">{workflowAlerts.awaitingWarehouseReceipt ?? 0}</strong>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Uninspected Returns</span>
              <strong className="text-indigo-700">{workflowAlerts.uninspectedReturns ?? 0}</strong>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-slate-500 font-medium">Scrap Pending</span>
              <strong className="text-slate-900">{workflowAlerts.scrapApprovalPending ?? 0}</strong>
            </div>
          </div>

          <WarehouseKpiRow kpis={kpis} loading={loading} />

          <WarehouseCardsGrid
            warehouses={warehouses}
            selectedId={selectedWhId}
            isAdmin={isAdmin}
            onSelect={setSelectedWhId}
            onEdit={(wh) => {
              setEditingWh(wh);
              setInitialPin(null);
              setWhModalOpen(true);
            }}
            onDelete={handleDeleteWarehouse}
            onViewDetails={(wh) => setDetailWhId(wh.id)}
            onDirections={(wh) => setDirectionsWh(wh)}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 xl:col-span-6 min-w-0">
              <StockTrendChart
                series={trendSeries}
                period={period}
                onPeriodChange={setPeriod}
                loading={trendLoading}
              />
            </div>
            <div className="lg:col-span-6 xl:col-span-6 min-w-0">
              <WarehouseGpsMap
                warehouses={warehouses}
                materials={materials}
                locationRows={locTracking.rows}
                selectedId={selectedWhId}
                trackedMaterialId={trackedMaterialId}
                onTrackMaterial={setTrackedMaterialId}
                onSelectWarehouse={setSelectedWhId}
                isAdmin={isAdmin}
                onAddWarehouse={(pin) => {
                  setEditingWh(null);
                  setInitialPin(pin || null);
                  setWhModalOpen(true);
                }}
                onEditWarehouse={(wh) => {
                  setEditingWh(wh);
                  setInitialPin(null);
                  setWhModalOpen(true);
                }}
                onDeleteWarehouse={handleDeleteWarehouse}
                onViewDetails={(wh) => setDetailWhId(wh.id)}
                onDirections={(wh) => setDirectionsWh(wh)}
              />
            </div>
          </div>

          <MaterialLocationTracking
            summary={locTracking.summary}
            rows={locTracking.rows}
            isAdmin={isAdmin}
            onSelectMaterial={setSelectedMaterialId}
            onTrackOnMap={(matId, whId) => {
              setTrackedMaterialId(String(matId));
              setSelectedWhId(whId);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAddMaterial={() => setMatCreateOpen(true)}
            onDeleteMaterial={handleDeleteMaterial}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 min-w-0">
              <StockByCategoryDonut data={categoryData} />
            </div>
            <div className="lg:col-span-7 min-w-0">
              <LowStockAlertsTable
                alerts={alerts}
                onSelectMaterial={setSelectedMaterialId}
                onViewAll={() => {
                  if (alerts[0]) setSelectedMaterialId(alerts[0].materialId);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 min-w-0">
              <RecentMovementsTable
                transactions={transactions}
                onOpenTransaction={setTxMode}
                onViewAll={() => setTxMode('INWARD')}
              />
            </div>
            <div className="lg:col-span-5 min-w-0">
              <WarehouseActivityFeed events={activityEvents} />
            </div>
          </div>

          <RecentProductionMaterialsTable rows={productionRows} />

          <JobMaterialRequestsPanel
            requests={requests}
            warehouses={warehouses}
            materials={materials}
            isAdmin={isAdmin}
            onRefresh={loadAll}
          />

          <GlobalMaterialSearch
            onSelectMaterial={setSelectedMaterialId}
            onOpenImport={() => setImportOpen(true)}
          />
        </>
      )}

      {/* Modals & Drawers */}
      <MaterialImportModal
        open={importOpen}
        isAdmin={isAdmin}
        onClose={() => setImportOpen(false)}
        onApproved={() => {
          loadAll();
          loadTrend(period);
        }}
      />
      <WarehouseLocationModal
        open={whModalOpen}
        initialData={editingWh}
        initialPin={initialPin}
        onClose={() => setWhModalOpen(false)}
        onSave={handleSaveWarehouse}
      />
      <WarehouseDetailModal
        warehouseId={detailWhId}
        isAdmin={isAdmin}
        onDelete={handleDeleteWarehouse}
        onClose={() => setDetailWhId(null)}
      />
      <WarehouseDirectionsModal
        warehouse={directionsWh}
        warehouses={warehouses}
        onClose={() => setDirectionsWh(null)}
      />
      <StockTransactionModal
        mode={txMode}
        warehouses={warehouses}
        materials={materials}
        onClose={() => setTxMode(null)}
        onSaved={() => {
          loadAll();
          loadTrend(period);
        }}
      />
      <MaterialCreateModal
        open={matCreateOpen}
        onClose={() => setMatCreateOpen(false)}
        onSaved={loadAll}
      />
      <MaterialDetailDrawer
        materialId={selectedMaterialId}
        onClose={() => setSelectedMaterialId(null)}
      />
    </div>
  );
}
