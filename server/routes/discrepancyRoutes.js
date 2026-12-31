import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createDiscrepancySchema,
  updateDiscrepancySchema,
  resolveDiscrepancySchema,
  discrepancyIdParamSchema,
  listDiscrepanciesQuerySchema,
} from '../validators/discrepancyValidator.js';
import {
  createItem,
  listItems,
  getItem,
  updateItem,
  resolveItem,
} from '../controllers/discrepancyController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.DISCREPANCIES_MANAGE),
  prepareAuditContext('DISCREPANCY_REPORTED', 'materialDiscrepancies'),
  validateRequest({ body: createDiscrepancySchema }),
  createItem
);

router.get(
  '/',
  requirePermission(PERMISSIONS.DISCREPANCIES_READ),
  validateRequest({ query: listDiscrepanciesQuerySchema }),
  listItems
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.DISCREPANCIES_READ),
  validateRequest({ params: discrepancyIdParamSchema }),
  getItem
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.DISCREPANCIES_MANAGE),
  prepareAuditContext('DISCREPANCY_UPDATED', 'materialDiscrepancies'),
  validateRequest({ params: discrepancyIdParamSchema, body: updateDiscrepancySchema }),
  updateItem
);

router.post(
  '/:id/resolve',
  requirePermission(PERMISSIONS.DISCREPANCIES_MANAGE),
  prepareAuditContext('DISCREPANCY_RESOLVED', 'materialDiscrepancies'),
  validateRequest({ params: discrepancyIdParamSchema, body: resolveDiscrepancySchema }),
  resolveItem
);

export default router;
