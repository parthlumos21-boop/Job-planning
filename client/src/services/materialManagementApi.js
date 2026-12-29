import api from './api';

export const materialManagementApi = {
  getDashboard: (eventType = 'ALL') =>
    api.get('/material-management/dashboard', { params: { eventType } }).then((r) => r.data),

  downloadTemplate: async () => {
    const res = await api.get('/material-management/template', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'Swati_BOM_Import_Template.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  previewBomImport: (data) =>
    api.post('/material-management/import/preview', data).then((r) => r.data),

  updatePreviewRows: (importId, data) =>
    api.put(`/material-management/import/${importId}/preview-rows`, data).then((r) => r.data),

  approveAndReserve: (importId, data) =>
    api.post(`/material-management/import/${importId}/approve-reserve`, data).then((r) => r.data),

  getReservations: (params) =>
    api.get('/material-management/reservations', { params }).then((r) => r.data),

  releaseReservation: (allocationId, releaseQty = null) =>
    api
      .post(
        `/material-management/reservations/${allocationId}/release`,
        releaseQty != null ? { releaseQty } : {}
      )
      .then((r) => r.data),

  getShortages: (status = 'PENDING') =>
    api.get('/material-management/shortages', { params: { status } }).then((r) => r.data),

  getImports: () =>
    api.get('/material-management/imports').then((r) => r.data),

  getTransferPlanningMaterials: (fromWarehouseId) =>
    api.get('/material-management/transfer-planning/materials', { params: { fromWarehouseId } }).then((r) => r.data),

  downloadBulkTransferTemplate: async () => {
    const res = await api.get('/material-management/transfer-planning/template', { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'Bulk_Transfer_Template.xlsx');
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  executeBulkTransferPlan: (data) =>
    api.post('/material-management/transfer-planning/execute', data).then((r) => r.data),
};
