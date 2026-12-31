import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listInventoryQuerySchema,
  inventoryIdParamSchema,
  materialIdParamSchema,
  listTransactionsQuerySchema,
  createAdjustmentSchema,
  createLocationSchema,
  updateLocationSchema,
  listLocationsQuerySchema,
  createTransferSchema,
} from '../validators/inventoryValidator.js';
import {
  listBalances,
  getBalance,
  getByMaterial,
  listTransactions,
  getTransaction,
  createAdjustment,
  getWarehouses,
  listLocations,
  createLocation,
  updateLocation,
  createTransfer,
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

router.get(
  '/warehouses',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  getWarehouses
);

router.get(
  '/locations',
  requirePermission(PERMISSIONS.INVENTORY_READ),
  validateRequest({ query: listLocationsQuerySchema }),
  listLocations
);

router.post(
  '/locations',
  requirePermission(PERMISSIONS.INVENTORY_ISSUE),
  prepareAuditContext('WAREHOUSE_LOCATION_CREATED', 'warehouseLocations'),
  validateRequest({ body: createLocationSchema }),
  createLocation
);

router.patch(
  '/locations/:id',
  requirePermission(PERMISSIONS.INVENTORY_ISSUE),
  prepareAuditContext('WAREHOUSE_LOCATION_UPDATED', 'warehouseLocations'),
  validateRequest({ params: inventoryIdParamSchema, body: updateLocationSchema }),
  updateLocation
);

router.post(
  '/transfers',
  requireAnyPermission([PERMISSIONS.INVENTORY_ISSUE, PERMISSIONS.INVENTORY_ADJUST_APPROVE]),
  prepareAuditContext('INVENTORY_TRANSFERRED', 'inventoryBalances'),
  validateRequest({ body: createTransferSchema }),
  createTransfer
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
