import { apiClient } from './apiClient.js';

export const searchService = {
  async search(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const { data } = await apiClient.get('/search', { params: cleanParams });
    return data.data;
  },
};
