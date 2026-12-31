import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createMaterialSchema,
  updateMaterialSchema,
  updateMaterialStatusSchema,
  listMaterialsQuerySchema,
  materialIdParamSchema,
} from '../validators/materialValidator.js';
import {
  create,
  list,
  getById,
  update,
  updateStatus,
} from '../controllers/materialController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.MATERIALS_MANAGE),
  prepareAuditContext('MATERIAL_CREATED', 'materials'),
  validateRequest({ body: createMaterialSchema }),
  create
);

router.get(
  '/',
  requirePermission(PERMISSIONS.MATERIALS_READ),
  validateRequest({ query: listMaterialsQuerySchema }),
  list
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.MATERIALS_READ),
  validateRequest({ params: materialIdParamSchema }),
  getById
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.MATERIALS_MANAGE),
  prepareAuditContext('MATERIAL_UPDATED', 'materials'),
  validateRequest({ params: materialIdParamSchema, body: updateMaterialSchema }),
  update
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.MATERIALS_MANAGE),
  prepareAuditContext('MATERIAL_STATUS_CHANGED', 'materials'),
  validateRequest({ params: materialIdParamSchema, body: updateMaterialStatusSchema }),
  updateStatus
);

export default router;
