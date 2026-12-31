import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import {
  getReadinessDashboard,
  getReadinessByRequirement,
  recalculateReadiness,
} from '../controllers/productionReadinessController.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.READINESS_READ), getReadinessDashboard);

router.get(
  '/:requirementId',
  requirePermission(PERMISSIONS.READINESS_READ),
  getReadinessByRequirement
);

router.post(
  '/:requirementId/recalculate',
  requirePermission(PERMISSIONS.READINESS_EVALUATE),
  prepareAuditContext('READINESS_RECALCULATED', 'productionRequirements'),
  recalculateReadiness
);

export default router;
