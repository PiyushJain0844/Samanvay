import { apiClient } from './apiClient.js';

export const authService = {
  async login(credentials) {
    const response = await apiClient.post('/auth/login', credentials);
    return response.data?.data?.user || null;
  },

  async fetchCurrentUser() {
    const response = await apiClient.get('/auth/me');
    return response.data?.data?.user || null;
  },

  async fetchPermissions() {
    const response = await apiClient.get('/auth/permissions');
    return response.data?.data || { role: null, permissions: [] };
  },

  async logout() {
    await apiClient.post('/auth/logout');
  },

  async changePassword(payload) {
    const response = await apiClient.patch('/auth/change-password', payload);
    return response.data?.data?.user || null;
  },
};
