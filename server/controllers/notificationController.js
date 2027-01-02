import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  listMyNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/notificationService.js';

export const listMine = asyncHandler(async (req, res) => {
  const { notifications, unreadCount, pagination } = await listMyNotifications(
    req.user.id,
    req.query
  );
  sendSuccess(res, {
    message: 'Notifications retrieved successfully',
    data: { notifications, unreadCount },
    meta: { pagination },
  });
});

export const unreadCount = asyncHandler(async (req, res) => {
  const data = await getUnreadCount(req.user.id);
  sendSuccess(res, {
    message: 'Unread count retrieved successfully',
    data,
  });
});

export const markRead = asyncHandler(async (req, res) => {
  const data = await markNotificationRead(req.params.id, req.user.id);
  sendSuccess(res, {
    message: 'Notification marked as read',
    data,
  });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const data = await markAllNotificationsRead(req.user.id);
  sendSuccess(res, {
    message: 'All notifications marked as read',
    data,
  });
});
