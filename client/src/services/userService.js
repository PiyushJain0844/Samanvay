import { apiClient } from './apiClient.js';

export const userService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const { data } = await apiClient.get('/users', { params: cleanParams });
    return {
      users: data.data?.users || [],
      pagination: data.meta?.pagination || data.data?.pagination,
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/users/${id}`);
    return data.data?.user;
  },

  async create(payload) {
    const { data } = await apiClient.post('/users', payload);
    return data.data?.user;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/users/${id}`, payload);
    return data.data?.user;
  },

  async updateStatus(id, payload) {
    const { data } = await apiClient.patch(`/users/${id}/status`, payload);
    return data.data?.user;
  },
};
