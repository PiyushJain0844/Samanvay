import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listAuditLogsQuerySchema,
  auditLogIdParamSchema,
} from '../validators/auditLogValidator.js';
import { list, getById } from '../controllers/auditLogController.js';

const router = Router();

// Audit history is strictly read-only and restricted to Admin & Plant Manager
router.use(authenticate);
router.use(requirePermission(PERMISSIONS.AUDIT_LOGS_READ));

router.get('/', validateRequest({ query: listAuditLogsQuerySchema }), list);
router.get('/:id', validateRequest({ params: auditLogIdParamSchema }), getById);

export default router;
