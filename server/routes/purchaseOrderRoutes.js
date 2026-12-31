import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  workflowCommentSchema,
  workflowReasonSchema,
  listPurchaseOrdersQuerySchema,
  poIdParamSchema,
} from '../validators/purchaseOrderValidator.js';
import {
  create,
  list,
  getById,
  update,
  submit,
  approve,
  reject,
  cancel,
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
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_MANAGE),
  prepareAuditContext('PO_UPDATED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: updatePurchaseOrderSchema }),
  update
);

router.post(
  '/:id/submit',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_MANAGE),
  prepareAuditContext('PO_SUBMITTED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: workflowCommentSchema }),
  submit
);

router.post(
  '/:id/approve',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_APPROVE),
  prepareAuditContext('PO_APPROVED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: workflowCommentSchema }),
  approve
);

router.post(
  '/:id/reject',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_APPROVE),
  prepareAuditContext('PO_REJECTED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: workflowReasonSchema }),
  reject
);

router.post(
  '/:id/cancel',
  requireAnyPermission(PERMISSIONS.PURCHASE_ORDERS_MANAGE, PERMISSIONS.PURCHASE_ORDERS_APPROVE),
  prepareAuditContext('PO_CANCELLED', 'purchaseOrders'),
  validateRequest({ params: poIdParamSchema, body: workflowReasonSchema }),
  cancel
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.PURCHASE_ORDERS_READ),
  validateRequest({ params: poIdParamSchema }),
  getHistory
);

export default router;
