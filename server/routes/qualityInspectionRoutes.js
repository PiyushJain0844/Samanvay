import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createInspectionSchema,
  updateInspectionSchema,
  inspectionIdParamSchema,
  listInspectionsQuerySchema,
} from '../validators/qualityInspectionValidator.js';
import {
  createInspection,
  listInspections,
  getInspection,
  updateInspection,
} from '../controllers/qualityInspectionController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_VERIFY),
  prepareAuditContext('QUALITY_INSPECTION_CREATED', 'qualityInspections'),
  validateRequest({ body: createInspectionSchema }),
  createInspection
);

router.get(
  '/',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_READ),
  validateRequest({ query: listInspectionsQuerySchema }),
  listInspections
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_READ),
  validateRequest({ params: inspectionIdParamSchema }),
  getInspection
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_VERIFY),
  prepareAuditContext('QUALITY_INSPECTION_UPDATED', 'qualityInspections'),
  validateRequest({ params: inspectionIdParamSchema, body: updateInspectionSchema }),
  updateInspection
);

export default router;
