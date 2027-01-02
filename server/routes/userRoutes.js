import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
  userIdParamSchema,
} from '../validators/userValidator.js';
import { list, getById, create, update, changeStatus } from '../controllers/userController.js';

const router = Router();

// Strictly Admin-only User Administration & Account Lifecycle endpoints
router.use(authenticate);
router.use(requirePermission(PERMISSIONS.USERS_MANAGE));

router.get('/', validateRequest({ query: listUsersQuerySchema }), list);

router.post(
  '/',
  prepareAuditContext('USER_CREATED', 'users'),
  validateRequest({ body: createUserSchema }),
  create
);

router.get('/:id', validateRequest({ params: userIdParamSchema }), getById);

router.patch(
  '/:id',
  prepareAuditContext('USER_UPDATED', 'users'),
  validateRequest({ params: userIdParamSchema, body: updateUserSchema }),
  update
);

router.patch(
  '/:id/status',
  prepareAuditContext('USER_STATUS_CHANGED', 'users'),
  validateRequest({ params: userIdParamSchema, body: updateUserStatusSchema }),
  changeStatus
);

export default router;
