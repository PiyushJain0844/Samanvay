import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createSupplierSchema,
  updateSupplierSchema,
  updateSupplierStatusSchema,
  listSuppliersQuerySchema,
  supplierIdParamSchema,
} from '../validators/supplierValidator.js';
import {
  create,
  list,
  getById,
  update,
  updateStatus,
} from '../controllers/supplierController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  prepareAuditContext('SUPPLIER_CREATED', 'suppliers'),
  validateRequest({ body: createSupplierSchema }),
  create
);

router.get(
  '/',
  requirePermission(PERMISSIONS.SUPPLIERS_READ),
  validateRequest({ query: listSuppliersQuerySchema }),
  list
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.SUPPLIERS_READ),
  validateRequest({ params: supplierIdParamSchema }),
  getById
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  prepareAuditContext('SUPPLIER_UPDATED', 'suppliers'),
  validateRequest({ params: supplierIdParamSchema, body: updateSupplierSchema }),
  update
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.SUPPLIERS_MANAGE),
  prepareAuditContext('SUPPLIER_STATUS_CHANGED', 'suppliers'),
  validateRequest({ params: supplierIdParamSchema, body: updateSupplierStatusSchema }),
  updateStatus
);

export default router;
