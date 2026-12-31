import { Router } from 'express';
import { USER_ROLES } from '../config/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requireRoles } from '../middleware/rbacMiddleware.js';
import {
  getMyDashboard,
  adminDashboard,
  purchaseManagerDashboard,
  gateStaffDashboard,
  warehouseStaffDashboard,
  productionManagerDashboard,
  plantManagerDashboard,
} from '../controllers/dashboardController.js';

const router = Router();

router.use(authenticate);

// Returns dashboard strictly scoped to req.user.role
router.get('/', getMyDashboard);

// Role-restricted dedicated dashboard endpoints
router.get('/admin', requireRoles(USER_ROLES.ADMIN), adminDashboard);
router.get(
  '/purchase-manager',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.PURCHASE_MANAGER),
  purchaseManagerDashboard
);
router.get(
  '/gate-staff',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.GATE_STAFF),
  gateStaffDashboard
);
router.get(
  '/warehouse-staff',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.WAREHOUSE_STAFF),
  warehouseStaffDashboard
);
router.get(
  '/production-manager',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.PRODUCTION_MANAGER),
  productionManagerDashboard
);
router.get(
  '/plant-manager',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER),
  plantManagerDashboard
);

export default router;
