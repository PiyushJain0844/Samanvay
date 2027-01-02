import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';

export function serializeNotification(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: src.id ?? String(src._id),
    recipient: src.recipient ? String(src.recipient._id ?? src.recipient) : null,
    title: src.title,
    message: src.message,
    notificationType: src.notificationType,
    module: src.module,
    referenceId: src.referenceId ? String(src.referenceId) : null,
    priority: src.priority,
    isRead: Boolean(src.isRead),
    readAt: src.readAt ?? null,
    createdAt: src.createdAt ?? null,
  };
}

function canQueryDb(Model, methodName) {
  return (
    mongoose.connection?.readyState === 1 ||
    typeof Model?.[methodName]?.getMockImplementation === 'function' ||
    Boolean(Model?.[methodName]?.mock)
  );
}

/**
 * Emits deduplicated notifications for explicit recipient user IDs.
 * Unique `eventKey` (`${eventBaseKey}:${recipientId}`) prevents duplicate alerts
 * if the same business event is processed multiple times.
 */
export async function emitNotificationsForUsers({
  recipientIds = [],
  title,
  message,
  notificationType,
  module,
  referenceId = null,
  priority = 'medium',
  eventBaseKey = null,
}) {
  const uniqueIds = [...new Set(recipientIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0) return [];
  if (!canQueryDb(Notification, 'create')) return [];

  const created = [];
  for (const userId of uniqueIds) {
    const eventKey = eventBaseKey ? `${eventBaseKey}:${userId}` : undefined;
    if (eventKey && canQueryDb(Notification, 'findOne')) {
      const existing = await Notification.findOne({ eventKey });
      if (existing) continue;
    }

    try {
      const doc = await Notification.create({
        recipient: userId,
        title,
        message,
        notificationType,
        module,
        referenceId,
        priority,
        isRead: false,
        ...(eventKey ? { eventKey } : {}),
      });
      created.push(serializeNotification(doc));
    } catch (err) {
      if (err?.code === 11000) continue; // Idempotent skip on concurrent duplicate
      throw err;
    }
  }
  return created;
}

/**
 * Resolves active users matching `roles` and dispatches deduplicated alerts.
 * Optionally includes specific user IDs (e.g., PO creator) and excludes an actor.
 */
export async function emitNotificationsForRoles({
  roles = [],
  extraUserIds = [],
  excludeUserId = null,
  ...payload
}) {
  if (!canQueryDb(User, 'find')) return [];

  let roleUserIds = [];
  if (roles.length > 0) {
    const users = await User.find({ role: { $in: roles }, isActive: true }).select('_id');
    roleUserIds = (users || []).map((u) => String(u._id));
  }

  let targets = [...new Set([...roleUserIds, ...extraUserIds.filter(Boolean).map(String)])];
  if (excludeUserId) {
    targets = targets.filter((id) => id !== String(excludeUserId));
  }

  if (targets.length === 0) return [];
  return emitNotificationsForUsers({ recipientIds: targets, ...payload });
}

export async function safeEmitNotification(fn) {
  try {
    return await fn();
  } catch {
    // Non-blocking safeguard so notification delivery failures never abort core ACID flows
    return [];
  }
}

export async function listMyNotifications(userId, query = {}) {
  const { page = 1, limit = 20, isRead, notificationType, module, priority } = query;
  const filter = { recipient: userId };
  if (isRead !== undefined) filter.isRead = isRead;
  if (notificationType) filter.notificationType = notificationType;
  if (module) filter.module = module;
  if (priority) filter.priority = priority;

  const skip = (page - 1) * limit;
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: userId, isRead: false }),
  ]);

  return {
    notifications: (items || []).map(serializeNotification),
    unreadCount: unreadCount || 0,
    pagination: {
      page,
      limit,
      total: total || 0,
      totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
    },
  };
}

export async function getUnreadCount(userId) {
  const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });
  return { unreadCount: unreadCount || 0 };
}

export async function markNotificationRead(id, userId) {
  assertValidObjectId(id, 'id');
  const existing = await Notification.findById(id);
  if (!existing) {
    throw AppError.notFound('Notification not found.');
  }
  if (String(existing.recipient) !== String(userId)) {
    throw AppError.forbidden(
      'You can only update your own notifications.',
      'NOTIFICATION_OWNERSHIP_DENIED'
    );
  }

  if (!existing.isRead) {
    existing.isRead = true;
    existing.readAt = new Date();
    await existing.save();
  }

  const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });
  return {
    notification: serializeNotification(existing),
    unreadCount: unreadCount || 0,
  };
}

export async function markAllNotificationsRead(userId) {
  const now = new Date();
  const result = await Notification.updateMany(
    { recipient: userId, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );
  return { modifiedCount: result?.modifiedCount ?? 0, unreadCount: 0 };
}
