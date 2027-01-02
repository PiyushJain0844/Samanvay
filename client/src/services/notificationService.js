import { apiClient } from './apiClient.js';

export const NOTIFICATIONS_CHANGED_EVENT = 'samanvay:notifications-changed';

export function emitNotificationsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_CHANGED_EVENT));
  }
}

export function resolveNotificationRoute(notification) {
  if (!notification) return '/notifications';
  const { module, referenceId } = notification;
  switch (module) {
    case 'purchase_orders':
      return referenceId ? `/purchase-orders/${referenceId}` : '/purchase-orders';
    case 'dispatches':
      return referenceId ? `/dispatches/${referenceId}` : '/dispatches';
    case 'gate_arrivals':
      return referenceId ? `/gate-arrivals/${referenceId}` : '/gate-arrivals';
    case 'goods_receipts':
      return '/goods-receipts';
    case 'quality_inspections':
      return '/goods-receipts/quality';
    case 'discrepancies':
      return '/goods-receipts/discrepancies';
    case 'inventory':
      return '/inventory';
    case 'shortages':
      return referenceId ? `/production/shortages/${referenceId}` : '/production/shortages';
    case 'production':
      return referenceId ? `/production/${referenceId}` : '/production';
    default:
      return '/notifications';
  }
}

export const notificationService = {
  async list(params = {}) {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined && value !== null)
    );
    const { data } = await apiClient.get('/notifications', { params: cleanParams });
    return {
      ...data.data,
      pagination: data.meta?.pagination || data.data?.pagination,
    };
  },

  async getUnreadCount() {
    const { data } = await apiClient.get('/notifications/unread-count');
    return data.data;
  },

  async markAsRead(id) {
    const { data } = await apiClient.patch(`/notifications/${id}/read`);
    emitNotificationsChanged();
    return data.data;
  },

  async markAllAsRead() {
    const { data } = await apiClient.patch('/notifications/read-all');
    emitNotificationsChanged();
    return data.data;
  },
};
