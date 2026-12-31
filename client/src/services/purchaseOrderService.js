import { apiClient } from './apiClient.js';

export const purchaseOrderService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const response = await apiClient.get('/purchase-orders', { params: cleanParams });
    return {
      purchaseOrders: response.data?.data?.purchaseOrders || [],
      pagination: response.data?.meta?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    };
  },

  async getById(id) {
    const response = await apiClient.get(`/purchase-orders/${id}`);
    return response.data?.data?.purchaseOrder || null;
  },

  async getHistory(id) {
    const response = await apiClient.get(`/purchase-orders/${id}/history`);
    return response.data?.data || { history: [] };
  },

  async create(payload) {
    const response = await apiClient.post('/purchase-orders', payload);
    return response.data?.data?.purchaseOrder || null;
  },

  async update(id, payload) {
    const response = await apiClient.patch(`/purchase-orders/${id}`, payload);
    return response.data?.data?.purchaseOrder || null;
  },

  async submit(id, comment = '') {
    const response = await apiClient.post(`/purchase-orders/${id}/submit`, { comment });
    return response.data?.data?.purchaseOrder || null;
  },

  async approve(id, comment = '') {
    const response = await apiClient.post(`/purchase-orders/${id}/approve`, { comment });
    return response.data?.data?.purchaseOrder || null;
  },

  async reject(id, reason) {
    const response = await apiClient.post(`/purchase-orders/${id}/reject`, { reason });
    return response.data?.data?.purchaseOrder || null;
  },

  async cancel(id, reason) {
    const response = await apiClient.post(`/purchase-orders/${id}/cancel`, { reason });
    return response.data?.data?.purchaseOrder || null;
  },
};
