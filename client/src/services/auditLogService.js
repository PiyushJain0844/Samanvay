import { apiClient } from './apiClient.js';

export const auditLogService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const { data } = await apiClient.get('/audit-logs', { params: cleanParams });
    return {
      auditLogs: data.data?.auditLogs || [],
      pagination: data.meta?.pagination || data.data?.pagination,
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/audit-logs/${id}`);
    return data.data?.auditLog;
  },
};
