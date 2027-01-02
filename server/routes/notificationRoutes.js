import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from '../validators/notificationValidator.js';
import {
  listMine,
  unreadCount,
  markRead,
  markAllRead,
} from '../controllers/notificationController.js';

const router = Router();

router.use(authenticate);

// Static routes MUST come before /:id
router.get('/unread-count', requirePermission(PERMISSIONS.NOTIFICATIONS_OWN), unreadCount);
router.patch('/read-all', requirePermission(PERMISSIONS.NOTIFICATIONS_OWN), markAllRead);

router.get(
  '/',
  requirePermission(PERMISSIONS.NOTIFICATIONS_OWN),
  validateRequest({ query: listNotificationsQuerySchema }),
  listMine
);

router.patch(
  '/:id/read',
  requirePermission(PERMISSIONS.NOTIFICATIONS_OWN),
  validateRequest({ params: notificationIdParamSchema }),
  markRead
);

export default router;
