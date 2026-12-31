import { Router } from 'express';
import { USER_ROLES } from '../config/roles.js';
import { authenticate, requireRoles } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { loginRateLimiter } from '../middleware/rateLimiters.js';
import {
  loginSchema,
  registerSchema,
  changePasswordSchema,
} from '../validators/authValidator.js';
import { login, register, me, logout, changePassword } from '../controllers/authController.js';

const router = Router();

router.post('/login', loginRateLimiter, validateRequest({ body: loginSchema }), login);
router.post(
  '/register',
  authenticate,
  requireRoles(USER_ROLES.ADMIN),
  validateRequest({ body: registerSchema }),
  register
);
router.get('/me', authenticate, me);
router.post('/logout', logout);
router.patch(
  '/change-password',
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  changePassword
);

export default router;
