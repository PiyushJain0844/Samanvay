import { apiClient } from './apiClient.js';

export const supplierService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const response = await apiClient.get('/suppliers', { params: cleanParams });
    return {
      suppliers: response.data?.data?.suppliers || [],
      pagination: response.data?.meta?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    };
  },

  async getById(id) {
    const response = await apiClient.get(`/suppliers/${id}`);
    return response.data?.data?.supplier || null;
  },

  async create(payload) {
    const response = await apiClient.post('/suppliers', payload);
    return response.data?.data?.supplier || null;
  },

  async update(id, payload) {
    const response = await apiClient.patch(`/suppliers/${id}`, payload);
    return response.data?.data?.supplier || null;
  },

  async updateStatus(id, status) {
    const response = await apiClient.patch(`/suppliers/${id}/status`, { status });
    return response.data?.data?.supplier || null;
  },
};
