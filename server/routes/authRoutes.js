import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { loginRateLimiter, authSensitiveRateLimiter } from '../middleware/rateLimiters.js';
import {
  loginSchema,
  registerSchema,
  changePasswordSchema,
} from '../validators/authValidator.js';
import {
  login,
  register,
  me,
  getPermissions,
  logout,
  changePassword,
} from '../controllers/authController.js';

const router = Router();

router.post('/login', loginRateLimiter, validateRequest({ body: loginSchema }), login);
router.post(
  '/register',
  authSensitiveRateLimiter,
  authenticate,
  requirePermission(PERMISSIONS.USERS_MANAGE),
  prepareAuditContext('USER_CREATED', 'users'),
  validateRequest({ body: registerSchema }),
  register
);
router.get('/me', authenticate, me);
router.get('/permissions', authenticate, getPermissions);
router.post('/logout', logout);
router.patch(
  '/change-password',
  authSensitiveRateLimiter,
  authenticate,
  prepareAuditContext('PASSWORD_CHANGED', 'auth'),
  validateRequest({ body: changePasswordSchema }),
  changePassword
);

export default router;
