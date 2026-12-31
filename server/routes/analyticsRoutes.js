import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import {
  procurement,
  suppliers,
  gate,
  warehouse,
  inventory,
  production,
  shortages,
} from '../controllers/analyticsController.js';

const router = Router();

router.use(authenticate);

router.get('/procurement', requirePermission(PERMISSIONS.REPORTS_PROCUREMENT), procurement);
router.get('/suppliers', requirePermission(PERMISSIONS.REPORTS_PROCUREMENT), suppliers);
router.get('/gate', requirePermission(PERMISSIONS.REPORTS_GATE), gate);
router.get('/warehouse', requirePermission(PERMISSIONS.REPORTS_INVENTORY), warehouse);
router.get('/inventory', requirePermission(PERMISSIONS.REPORTS_INVENTORY), inventory);
router.get('/production', requirePermission(PERMISSIONS.REPORTS_PRODUCTION), production);
router.get('/shortages', requirePermission(PERMISSIONS.REPORTS_PRODUCTION), shortages);

export default router;
