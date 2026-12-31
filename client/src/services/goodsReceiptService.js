import { apiClient } from './apiClient.js';

export const goodsReceiptService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== undefined && value !== '')
    );
    const { data } = await apiClient.get('/goods-receipts', { params: cleanParams });
    return {
      goodsReceipts: data.data.goodsReceipts,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/goods-receipts/${id}`);
    return data.data.goodsReceipt;
  },

  async create(payload) {
    const { data } = await apiClient.post('/goods-receipts', payload);
    return data.data.goodsReceipt;
  },

  async update(id, payload) {
    const { data } = await apiClient.patch(`/goods-receipts/${id}`, payload);
    return data.data.goodsReceipt;
  },

  async post(id, payload = {}) {
    const { data } = await apiClient.post(`/goods-receipts/${id}/post`, payload);
    return data.data.goodsReceipt;
  },

  async getHistory(id) {
    const { data } = await apiClient.get(`/goods-receipts/${id}/history`);
    return data.data;
  },
};
