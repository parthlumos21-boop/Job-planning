import api from './api';

export const wmApi = {
  getWorkspace: () => api.get('/wm/workspace').then((r) => r.data),
  importMaterials: (data) => api.post('/wm/materials/import', data).then((r) => r.data),
  deleteW1Materials: (ids) => api.post('/wm/materials/delete', { ids }).then((r) => r.data),
  deleteW2Materials: (ids) => api.post('/wm/warehouse2/materials/delete', { ids }).then((r) => r.data),
  deleteReservations: (ids) => api.post('/wm/reservations/delete', { ids }).then((r) => r.data),
  createHandover: (data) => api.post('/wm/handovers', data).then((r) => r.data),
  createHandoverBulk: (data) => api.post('/wm/handovers/bulk', data).then((r) => r.data),
  confirmHandover: (id) => api.post(`/wm/handovers/${id}/confirm`).then((r) => r.data),
  confirmHandoversBulk: (ids) => api.post('/wm/handovers/bulk-confirm', { ids }).then((r) => r.data),
  createReservation: (data) => api.post('/wm/reservations', data).then((r) => r.data),
  createReservationBulk: (data) => api.post('/wm/reservations/bulk', data).then((r) => r.data),
  recordUsage: (id, data) => api.post(`/wm/reservations/${id}/usage`, data).then((r) => r.data),
  createReturn: (data) => api.post('/wm/returns', data).then((r) => r.data),
  createReturnBulk: (data) => api.post('/wm/returns/bulk', data).then((r) => r.data),
  confirmReturn: (id) => api.post(`/wm/returns/${id}/confirm`).then((r) => r.data),
  confirmReturnsBulk: (ids) => api.post('/wm/returns/bulk-confirm', { ids }).then((r) => r.data),
  createJob: (data) => api.post('/wm/jobs', data).then((r) => r.data),
  saveWarehouseLocation: (data) => api.post('/wm/locations/warehouse', data).then((r) => r.data),
  saveJobLocation: (data) => api.post('/wm/locations/job', data).then((r) => r.data),
  createWarehouse: (data) => api.post('/wm/warehouses', data).then((r) => r.data),
};
