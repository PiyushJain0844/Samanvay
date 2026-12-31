import { apiClient } from './apiClient.js';

export const shortageService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/shortages', { params: cleanParams });
    return {
      summary: data.data.summary,
      shortages: data.data.shortages || [],
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/shortages/${id}`);
    return data.data.shortage;
  },

  async syncForRequirement(requirementId) {
    const { data } = await apiClient.post(`/shortages/sync/${requirementId}`);
    return data.data.shortages || [];
  },

  async assign(id, payload) {
    const { data } = await apiClient.post(`/shortages/${id}/assign`, payload);
    return data.data.shortage;
  },

  async updateStatus(id, payload) {
    const { data } = await apiClient.patch(`/shortages/${id}/status`, payload);
    return data.data.shortage;
  },

  async resolve(id, payload) {
    const { data } = await apiClient.post(`/shortages/${id}/resolve`, payload);
    return data.data.shortage;
  },

  async getHistory(id) {
    const { data } = await apiClient.get(`/shortages/${id}/history`);
    return data.data;
  },
};
