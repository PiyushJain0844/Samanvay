import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listShortagesQuerySchema,
  shortageIdParamSchema,
  requirementParamSchema,
  assignShortageSchema,
  updateShortageStatusSchema,
  resolveShortageSchema,
} from '../validators/materialShortageValidator.js';
import {
  syncForRequirement,
  listItems,
  getItem,
  assignItem,
  updateStatus,
  resolveItem,
  getHistory,
} from '../controllers/materialShortageController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/sync/:requirementId',
  requirePermission(PERMISSIONS.SHORTAGES_MANAGE),
  prepareAuditContext('SHORTAGES_SYNCED', 'materialShortages'),
  validateRequest({ params: requirementParamSchema }),
  syncForRequirement
);

router.get(
  '/',
  requirePermission(PERMISSIONS.SHORTAGES_READ),
  validateRequest({ query: listShortagesQuerySchema }),
  listItems
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.SHORTAGES_READ),
  validateRequest({ params: shortageIdParamSchema }),
  getHistory
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.SHORTAGES_READ),
  validateRequest({ params: shortageIdParamSchema }),
  getItem
);

router.post(
  '/:id/assign',
  requirePermission(PERMISSIONS.SHORTAGES_MANAGE),
  prepareAuditContext('SHORTAGE_ASSIGNED', 'materialShortages'),
  validateRequest({ params: shortageIdParamSchema, body: assignShortageSchema }),
  assignItem
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.SHORTAGES_MANAGE),
  prepareAuditContext('SHORTAGE_STATUS_UPDATED', 'materialShortages'),
  validateRequest({ params: shortageIdParamSchema, body: updateShortageStatusSchema }),
  updateStatus
);

router.post(
  '/:id/resolve',
  requirePermission(PERMISSIONS.SHORTAGES_MANAGE),
  prepareAuditContext('SHORTAGE_RESOLVED', 'materialShortages'),
  validateRequest({ params: shortageIdParamSchema, body: resolveShortageSchema }),
  resolveItem
);

export default router;
