import api from './api';

const makeIdempotencyKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export const warehouseApi = {
  getLocations: () => api.get('/warehouse/locations').then((r) => r.data),
  getLocationDetails: (id) => api.get(`/warehouse/locations/${id}/details`).then((r) => r.data),
  createLocation: (data) => api.post('/warehouse/locations', data).then((r) => r.data),
  updateLocation: (id, data) => api.put(`/warehouse/locations/${id}`, data).then((r) => r.data),
  toggleLocationStatus: (id, isActive) =>
    api.patch(`/warehouse/locations/${id}/status`, null, { params: { isActive } }).then((r) => r.data),
  deleteLocation: (id, force = false) =>
    api.delete(`/warehouse/locations/${id}`, { params: { force } }).then((r) => r.data),

  getMaterials: (params) => api.get('/warehouse/materials', { params }).then((r) => r.data),
  createMaterial: (data) => api.post('/warehouse/materials', data).then((r) => r.data),
  bulkCreateMaterials: (data) => api.post('/warehouse/materials/bulk-add', data).then((r) => r.data),
  uploadMaterialPdf: (materialId, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post(`/warehouse/materials/${materialId}/document`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data);
  },
  deleteMaterial: (id, force = false) =>
    api.delete(`/warehouse/materials/${id}`, { params: { force } }).then((r) => r.data),
  bulkDeleteMaterials: (materialIds) =>
    api.post('/warehouse/materials/bulk-delete', { materialIds }).then((r) => r.data),

  getInventoryByLocation: (params) =>
    api.get('/warehouse/inventory/by-location', { params }).then((r) => r.data),
  getInventoryLocations: (params) =>
    api.get('/warehouse/inventory/locations', { params }).then((r) => r.data),
  getMaterialDetail: (materialId) =>
    api.get(`/warehouse/inventory/materials/${materialId}`).then((r) => r.data),

  recordInward: (data) =>
    api.post('/warehouse/transactions/inward', data, {
      headers: { 'X-Idempotency-Key': makeIdempotencyKey() },
    }).then((r) => r.data),
  recordOutward: (data) =>
    api.post('/warehouse/transactions/outward', data, {
      headers: { 'X-Idempotency-Key': makeIdempotencyKey() },
    }).then((r) => r.data),
  recordTransfer: (data) =>
    api.post('/warehouse/transactions/transfer', data, {
      headers: { 'X-Idempotency-Key': makeIdempotencyKey() },
    }).then((r) => r.data),
  recordAdjustment: (data) =>
    api.post('/warehouse/transactions/adjustment', data, {
      headers: { 'X-Idempotency-Key': makeIdempotencyKey() },
    }).then((r) => r.data),

  lookupJobs: (search = '') =>
    api.get('/warehouse/jobs/lookup', { params: { search } }).then((r) => r.data),
  getRequests: (params) => api.get('/warehouse/requests', { params }).then((r) => r.data),
  createRequest: (data) => api.post('/warehouse/requests', data).then((r) => r.data),
  approveRequest: (id) => api.post(`/warehouse/requests/${id}/approve`).then((r) => r.data),
  issueRequest: (id, data) =>
    api.post(`/warehouse/requests/${id}/issue`, data, {
      headers: { 'X-Idempotency-Key': makeIdempotencyKey() },
    }).then((r) => r.data),
  deleteRequest: (id) => api.delete(`/warehouse/requests/${id}`).then((r) => r.data),

  getKpis: () => api.get('/warehouse/dashboard/kpis').then((r) => r.data),
  getStockTrend: (period = '30d') =>
    api.get('/warehouse/dashboard/stock-trend', { params: { period } }).then((r) => r.data),
  getStockByCategory: () =>
    api.get('/warehouse/dashboard/stock-by-category').then((r) => r.data),
  getLowStockAlerts: (limit = 50) =>
    api.get('/warehouse/alerts/low-stock', { params: { limit } }).then((r) => r.data),
  getTransactions: (params) => api.get('/warehouse/transactions', { params }).then((r) => r.data),
  getActivityFeed: (paramsOrLimit = 25) => {
    const params =
      typeof paramsOrLimit === 'object' && paramsOrLimit !== null
        ? paramsOrLimit
        : { limit: paramsOrLimit };
    return api.get('/warehouse/activity-feed', { params }).then((r) => r.data);
  },
  getProductionMaterials: (limit = 20) =>
    api.get('/warehouse/production-materials', { params: { limit } }).then((r) => r.data),
  geocodeSearch: (q) =>
    api.get('/warehouse/geocode/search', { params: { q } }).then((r) => r.data),
  geocodeReverse: (lat, lon) =>
    api.get('/warehouse/geocode/reverse', { params: { lat, lon } }).then((r) => r.data),
  getDirectionsRoute: (params) =>
    api.get('/warehouse/directions/route', { params }).then((r) => r.data),

  // Two-Warehouse Workflow APIs
  previewImport: (data) => api.post('/warehouse/imports/preview', data).then((r) => r.data),
  approveImport: (id) => api.post(`/warehouse/imports/${id}/approve`).then((r) => r.data),
  getImportHistory: () => api.get('/warehouse/imports/history').then((r) => r.data),

  uploadJobBom: (jobId, data) => api.post(`/warehouse/jobs/${jobId}/bom/upload`, data).then((r) => r.data),
  approveJobBom: (jobId) => api.post(`/warehouse/jobs/${jobId}/bom/approve`).then((r) => r.data),
  getJobMaterialSummary: (jobId) => api.get(`/warehouse/jobs/${jobId}/material-summary`).then((r) => r.data),
  reconcileJob: (jobId, approvalNotes = '') =>
    api.post(`/warehouse/jobs/${jobId}/reconcile`, null, { params: { approvalNotes } }).then((r) => r.data),

  getTransfers: () => api.get('/warehouse/transfers').then((r) => r.data),
  requestTransfer: (data) => api.post('/warehouse/transfers/request', data).then((r) => r.data),
  approveDispatchTransfer: (id) => api.post(`/warehouse/transfers/${id}/approve-dispatch`).then((r) => r.data),
  receiveTransfer: (id, data) => api.post(`/warehouse/transfers/${id}/receive`, data).then((r) => r.data),

  productionIssue: (data) => api.post('/warehouse/production/issue', data).then((r) => r.data),
  recordConsumption: (data) => api.post('/warehouse/production/consumption', data).then((r) => r.data),

  getReturns: () => api.get('/warehouse/returns').then((r) => r.data),
  requestReturn: (data) => api.post('/warehouse/returns/request', data).then((r) => r.data),
  verifyReturnWh2: (id) => api.post(`/warehouse/returns/${id}/verify-wh2`).then((r) => r.data),
  receiveReturnWh1: (id) => api.post(`/warehouse/returns/${id}/receive-wh1`).then((r) => r.data),
  qcInspectReturn: (id, data) => api.post(`/warehouse/returns/${id}/qc-inspect`, data).then((r) => r.data),

  globalSearch: (q = '') => api.get('/warehouse/search', { params: { q } }).then((r) => r.data),
  getWorkflowAlerts: () => api.get('/warehouse/dashboard/alerts').then((r) => r.data),
};
