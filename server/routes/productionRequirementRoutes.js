import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { USER_ROLES } from '../config/roles.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission, requireRoles } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createRequirementSchema,
  updateRequirementSchema,
  workflowCommentSchema,
  requirementIdParamSchema,
  listRequirementsQuerySchema,
} from '../validators/productionRequirementValidator.js';
import {
  createItem,
  listItems,
  getItem,
  updateItem,
  submitItem,
  approveItem,
  getHistory,
} from '../controllers/productionRequirementController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.PRODUCTION_MANAGE),
  prepareAuditContext('PRODUCTION_REQ_CREATED', 'productionRequirements'),
  validateRequest({ body: createRequirementSchema }),
  createItem
);

router.get(
  '/',
  requirePermission(PERMISSIONS.PRODUCTION_READ),
  validateRequest({ query: listRequirementsQuerySchema }),
  listItems
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.PRODUCTION_READ),
  validateRequest({ params: requirementIdParamSchema }),
  getItem
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.PRODUCTION_MANAGE),
  prepareAuditContext('PRODUCTION_REQ_UPDATED', 'productionRequirements'),
  validateRequest({ params: requirementIdParamSchema, body: updateRequirementSchema }),
  updateItem
);

router.post(
  '/:id/submit',
  requirePermission(PERMISSIONS.PRODUCTION_MANAGE),
  prepareAuditContext('PRODUCTION_REQ_SUBMITTED', 'productionRequirements'),
  validateRequest({ params: requirementIdParamSchema, body: workflowCommentSchema }),
  submitItem
);

router.post(
  '/:id/approve',
  requireRoles(USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER),
  prepareAuditContext('PRODUCTION_REQ_APPROVED', 'productionRequirements'),
  validateRequest({ params: requirementIdParamSchema, body: workflowCommentSchema }),
  approveItem
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.PRODUCTION_READ),
  validateRequest({ params: requirementIdParamSchema }),
  getHistory
);

export default router;
