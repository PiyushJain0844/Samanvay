import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { updateSettingsSchema } from '../validators/settingValidator.js';
import { getGlobalSettings, patchGlobalSettings } from '../controllers/settingController.js';

const router = Router();

router.use(authenticate);

// Plant Manager & Admin can inspect settings; ONLY Admin (settings:manage) can modify them
router.get('/', requirePermission(PERMISSIONS.SETTINGS_READ), getGlobalSettings);

router.patch(
  '/',
  requirePermission(PERMISSIONS.SETTINGS_MANAGE),
  prepareAuditContext('SETTINGS_UPDATED', 'settings'),
  validateRequest({ body: updateSettingsSchema }),
  patchGlobalSettings
);

export default router;
