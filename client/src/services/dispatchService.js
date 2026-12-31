import { apiClient } from './apiClient.js';

export const dispatchService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const response = await apiClient.get('/dispatches', { params: cleanParams });
    return {
      dispatches: response.data?.data?.dispatches || [],
      pagination: response.data?.meta?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    };
  },

  async getById(id) {
    const response = await apiClient.get(`/dispatches/${id}`);
    return response.data?.data?.dispatch || null;
  },

  async getHistory(id) {
    const response = await apiClient.get(`/dispatches/${id}/history`);
    return response.data?.data || { history: [] };
  },

  async create(payload) {
    const response = await apiClient.post('/dispatches', payload);
    return response.data?.data?.dispatch || null;
  },

  async update(id, payload) {
    const response = await apiClient.patch(`/dispatches/${id}`, payload);
    return response.data?.data?.dispatch || null;
  },

  async markInTransit(id, comment = '') {
    const response = await apiClient.post(`/dispatches/${id}/mark-in-transit`, { comment });
    return response.data?.data?.dispatch || null;
  },
};
