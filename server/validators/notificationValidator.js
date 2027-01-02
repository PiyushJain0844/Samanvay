import { z } from 'zod';
import { NOTIFICATION_TYPES, NOTIFICATION_PRIORITIES } from '../models/Notification.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  isRead: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  notificationType: z.enum(NOTIFICATION_TYPES).optional(),
  module: z.string().trim().max(40).optional(),
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
});

export const notificationIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid notification ID format.'),
});
