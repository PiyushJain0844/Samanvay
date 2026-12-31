import { apiClient } from './apiClient.js';

export const productionService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/production-requirements', { params: cleanParams });
    return {
      requirements: data.data.requirements || [],
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/production-requirements/${id}`);
    return data.data.requirement;
  },

  async create(payload) {
    const { data } = await apiClient.post('/production-requirements', payload);
    return data.data.requirement;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/production-requirements/${id}`, payload);
    return data.data.requirement;
  },

  async submit(id, comment = '') {
    const { data } = await apiClient.post(`/production-requirements/${id}/submit`, { comment });
    return data.data.requirement;
  },

  async approve(id, comment = '') {
    const { data } = await apiClient.post(`/production-requirements/${id}/approve`, { comment });
    return data.data.requirement;
  },

  async getHistory(id) {
    const { data } = await apiClient.get(`/production-requirements/${id}/history`);
    return data.data;
  },

  async getReadinessDashboard(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/production-readiness', { params: cleanParams });
    return data.data;
  },

  async getReadinessByRequirement(requirementId) {
    const { data } = await apiClient.get(`/production-readiness/${requirementId}`);
    return data.data.readiness;
  },

  async recalculateReadiness(requirementId) {
    const { data } = await apiClient.post(`/production-readiness/${requirementId}/recalculate`);
    return data.data.readiness;
  },
};
