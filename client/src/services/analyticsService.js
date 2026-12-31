import { apiClient } from './apiClient.js';

export const analyticsService = {
  async fetchModule(moduleKey, params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get(`/analytics/${moduleKey}`, { params: cleanParams });
    return data.data.analytics;
  },
};
