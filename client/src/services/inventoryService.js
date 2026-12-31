import { apiClient } from './apiClient.js';

export const inventoryService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/inventory', { params: cleanParams });
    return {
      inventory: data.data.inventory,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getById(id) {
    const { data } = await apiClient.get(`/inventory/${id}`);
    return data.data.inventory;
  },

  async getByMaterial(materialId) {
    const { data } = await apiClient.get(`/inventory/material/${materialId}`);
    return data.data;
  },

  async listTransactions(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/inventory/transactions', { params: cleanParams });
    return {
      transactions: data.data.transactions,
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getTransactionById(id) {
    const { data } = await apiClient.get(`/inventory/transactions/${id}`);
    return data.data.transaction;
  },

  async createAdjustment(payload) {
    const { data } = await apiClient.post('/inventory/adjustments', payload);
    return data.data;
  },

  async getWarehouseSummary() {
    const { data } = await apiClient.get('/inventory/warehouses');
    return data.data.warehouses || [];
  },

  async listLocations(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/inventory/locations', { params: cleanParams });
    return {
      locations: data.data.locations || [],
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async createLocation(payload) {
    const { data } = await apiClient.post('/inventory/locations', payload);
    return data.data.location;
  },

  async updateLocation(id, payload) {
    const { data } = await apiClient.patch(`/inventory/locations/${id}`, payload);
    return data.data.location;
  },

  async createTransfer(payload) {
    const { data } = await apiClient.post('/inventory/transfers', payload);
    return data.data;
  },

  async listReservations(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    );
    const { data } = await apiClient.get('/inventory/reservations', { params: cleanParams });
    return {
      reservations: data.data.reservations || [],
      pagination: data.meta?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 },
    };
  },

  async getReservationById(id) {
    const { data } = await apiClient.get(`/inventory/reservations/${id}`);
    return data.data.reservation;
  },

  async createReservation(payload) {
    const { data } = await apiClient.post('/inventory/reservations', payload);
    return data.data;
  },

  async releaseReservation(id, payload) {
    const { data } = await apiClient.post(`/inventory/reservations/${id}/release`, payload);
    return data.data;
  },

  async consumeReservation(id, payload) {
    const { data } = await apiClient.post(`/inventory/reservations/${id}/consume`, payload);
    return data.data;
  },

  async getReservationHistory(id) {
    const { data } = await apiClient.get(`/inventory/reservations/${id}/history`);
    return data.data;
  },
};
