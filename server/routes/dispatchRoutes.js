import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createDispatchSchema,
  updateDispatchSchema,
  markInTransitSchema,
  listDispatchesQuerySchema,
  dispatchIdParamSchema,
} from '../validators/dispatchValidator.js';
import {
  create,
  list,
  getById,
  update,
  markInTransit,
  getHistory,
} from '../controllers/dispatchController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.DISPATCHES_MANAGE),
  prepareAuditContext('DISPATCH_CREATED', 'dispatches'),
  validateRequest({ body: createDispatchSchema }),
  create
);

router.get(
  '/',
  requirePermission(PERMISSIONS.DISPATCHES_READ),
  validateRequest({ query: listDispatchesQuerySchema }),
  list
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.DISPATCHES_READ),
  validateRequest({ params: dispatchIdParamSchema }),
  getById
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.DISPATCHES_MANAGE),
  prepareAuditContext('DISPATCH_UPDATED', 'dispatches'),
  validateRequest({ params: dispatchIdParamSchema, body: updateDispatchSchema }),
  update
);

router.post(
  '/:id/mark-in-transit',
  requirePermission(PERMISSIONS.DISPATCHES_MANAGE),
  prepareAuditContext('DISPATCH_IN_TRANSIT', 'dispatches'),
  validateRequest({ params: dispatchIdParamSchema, body: markInTransitSchema }),
  markInTransit
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.DISPATCHES_READ),
  validateRequest({ params: dispatchIdParamSchema }),
  getHistory
);

export default router;
