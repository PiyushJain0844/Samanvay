import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listInventoryQuerySchema,
  inventoryIdParamSchema,
  materialIdParamSchema,
  listTransactionsQuerySchema,
  createAdjustmentSchema,
} from '../validators/inventoryValidator.js';
import {
  listBalances,
  getBalance,
  getByMaterial,
  listTransactions,
  getTransaction,
  createAdjustment,
} from '../controllers/inventoryController.js';

const router = Router();

router.use(authenticate);

// NOTE: Static routes MUST be registered before /:id
router.get(
  '/transactions',
  requirePermission(PERMISSIONS.LEDGER_READ),
  validateRequest({ query: listTransactionsQuerySchema }),
  listTransactions
);

router.get(
  '/transactions/:id',
  requirePermission(PERMISSIONS.LEDGER_READ),
  validateRequest({ params: inventoryIdParamSchema }),
  getTransaction
);

router.get(
  '/material/:materialId',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  validateRequest({ params: materialIdParamSchema }),
  getByMaterial
);

router.post(
  '/adjustments',
  requirePermission(PERMISSIONS.INVENTORY_ADJUST_APPROVE),
  prepareAuditContext('INVENTORY_ADJUSTED', 'inventoryBalances'),
  validateRequest({ body: createAdjustmentSchema }),
  createAdjustment
);

router.get(
  '/',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  validateRequest({ query: listInventoryQuerySchema }),
  listBalances
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  validateRequest({ params: inventoryIdParamSchema }),
  getBalance
);

export default router;
