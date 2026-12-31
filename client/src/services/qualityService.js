import { apiClient } from './apiClient.js';

export const qualityInspectionService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/quality-inspections', { params: cleanParams });
    return {
      inspections: data.data.inspections,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/quality-inspections/${id}`);
    return data.data.inspection;
  },

  async create(payload) {
    const { data } = await apiClient.post('/quality-inspections', payload);
    return data.data.inspection;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/quality-inspections/${id}`, payload);
    return data.data.inspection;
  },
};

export const discrepancyService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/discrepancies', { params: cleanParams });
    return {
      discrepancies: data.data.discrepancies,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/discrepancies/${id}`);
    return data.data.discrepancy;
  },

  async create(payload) {
    const { data } = await apiClient.post('/discrepancies', payload);
    return data.data.discrepancy;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/discrepancies/${id}`, payload);
    return data.data.discrepancy;
  },

  async resolve(id, resolutionRemarks) {
    const { data } = await apiClient.post(`/discrepancies/${id}/resolve`, { resolutionRemarks });
    return data.data.discrepancy;
  },
};
