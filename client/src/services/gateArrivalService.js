import { apiClient } from './apiClient.js';

export const gateArrivalService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const response = await apiClient.get('/gate-arrivals', { params: cleanParams });
    return {
      gateArrivals: response.data?.data?.gateArrivals || [],
      pagination: response.data?.meta?.pagination || {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 1,
      },
    };
  },

  async getById(id) {
    const response = await apiClient.get(`/gate-arrivals/${id}`);
    return response.data?.data?.gateArrival || null;
  },

  async createArrival(payload) {
    const response = await apiClient.post('/gate-arrivals', payload);
    return response.data?.data?.gateArrival || null;
  },

  async updateArrival(id, payload) {
    const response = await apiClient.patch(`/gate-arrivals/${id}`, payload);
    return response.data?.data?.gateArrival || null;
  },

  async getHistory(id) {
    const response = await apiClient.get(`/gate-arrivals/${id}/history`);
    return response.data?.data || { history: [] };
  },

  async getVerification(id) {
    const response = await apiClient.get(`/gate-arrivals/${id}/verification`);
    return response.data?.data || { gateArrival: null, verification: null };
  },

  async submitVerification(id, payload) {
    const response = await apiClient.post(`/gate-arrivals/${id}/verify`, payload);
    return response.data?.data || null;
  },

  async updateVerification(id, payload) {
    const response = await apiClient.patch(`/gate-arrivals/${id}/verification`, payload);
    return response.data?.data || null;
  },

  async forwardToWarehouse(id, payload = {}) {
    const response = await apiClient.post(`/gate-arrivals/${id}/forward-to-warehouse`, payload);
    return response.data?.data?.gateArrival || null;
  },
};
