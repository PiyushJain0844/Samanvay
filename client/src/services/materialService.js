import { apiClient } from './apiClient.js';

export const materialService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const response = await apiClient.get('/materials', { params: cleanParams });
    return {
      materials: response.data?.data?.materials || [],
      pagination: response.data?.meta?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    };
  },

  async getById(id) {
    const response = await apiClient.get(`/materials/${id}`);
    return response.data?.data?.material || null;
  },

  async create(payload) {
    const response = await apiClient.post('/materials', payload);
    return response.data?.data?.material || null;
  },

  async update(id, payload) {
    const response = await apiClient.patch(`/materials/${id}`, payload);
    return response.data?.data?.material || null;
  },

  async updateStatus(id, status) {
    const response = await apiClient.patch(`/materials/${id}/status`, { status });
    return response.data?.data?.material || null;
  },
};
