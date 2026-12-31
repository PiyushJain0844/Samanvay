import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  listPurchaseOrdersQuerySchema,
  poIdParamSchema,
} from '../validators/purchaseOrderValidator.js';
import {
  create,
  list,
  getById,
  update,
  getHistory,
} from '../controllers/purchaseOrderController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_MANAGE),
  prepareAuditContext('PO_CREATED', 'purchaseOrders'),
  validateRequest({ body: createPurchaseOrderSchema }),
  create
);

router.get(
  '/',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_READ),
  validateRequest({ query: listPurchaseOrdersQuerySchema }),
  list
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_READ),
  validateRequest({ params: poIdParamSchema }),
  getById
);

router.patch(
  '/:id',
  requireAnyPermission(PERMISSIONS.PURCHASE_ORDERS_MANAGE, PERMISSIONS.PURCHASE_ORDERS_APPROVE),
  prepareAuditContext('PO_UPDATED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: updatePurchaseOrderSchema }),
  update
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_READ),
  validateRequest({ params: poIdParamSchema }),
  getHistory
);

export default router;
