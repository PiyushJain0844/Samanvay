import { apiClient } from './apiClient.js';

export const settingService = {
  async get() {
    const { data } = await apiClient.get('/settings');
    return data.data?.settings;
  },

  async update(payload) {
    const { data } = await apiClient.patch('/settings', payload);
    return data.data?.settings;
  },
};
