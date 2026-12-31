import { apiClient } from './apiClient.js';

export const dashboardService = {
  async getMyDashboard(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/dashboard', { params: cleanParams });
    return data.data.dashboard;
  },
};
