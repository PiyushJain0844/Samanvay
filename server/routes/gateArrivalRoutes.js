import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createGateArrivalSchema,
  updateGateArrivalSchema,
  createVerificationSchema,
  updateVerificationSchema,
  forwardToWarehouseSchema,
  listGateArrivalsQuerySchema,
  gateArrivalIdParamSchema,
} from '../validators/gateArrivalValidator.js';
import {
  createArrival,
  listArrivals,
  getArrival,
  updateArrival,
  getHistory,
  verify,
  getVerification,
  updateVerification,
  forwardToWarehouse,
} from '../controllers/gateArrivalController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_MANAGE),
  prepareAuditContext('GATE_ARRIVAL_LOGGED', 'gateArrivals'),
  validateRequest({ body: createGateArrivalSchema }),
  createArrival
);

router.get(
  '/',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_READ),
  validateRequest({ query: listGateArrivalsQuerySchema }),
  listArrivals
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_READ),
  validateRequest({ params: gateArrivalIdParamSchema }),
  getArrival
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_MANAGE),
  prepareAuditContext('GATE_ARRIVAL_UPDATED', 'gateArrivals'),
  validateRequest({ params: gateArrivalIdParamSchema, body: updateGateArrivalSchema }),
  updateArrival
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_READ),
  validateRequest({ params: gateArrivalIdParamSchema }),
  getHistory
);

router.post(
  '/:id/verify',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_MANAGE),
  prepareAuditContext('GATE_VERIFIED', 'gateArrivals'),
  validateRequest({ params: gateArrivalIdParamSchema, body: createVerificationSchema }),
  verify
);

router.get(
  '/:id/verification',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_READ),
  validateRequest({ params: gateArrivalIdParamSchema }),
  getVerification
);

router.patch(
  '/:id/verification',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_MANAGE),
  prepareAuditContext('GATE_VERIFICATION_UPDATED', 'gateArrivals'),
  validateRequest({ params: gateArrivalIdParamSchema, body: updateVerificationSchema }),
  updateVerification
);

router.post(
  '/:id/forward-to-warehouse',
  requirePermission(PERMISSIONS.GATE_ARRIVALS_MANAGE),
  prepareAuditContext('GATE_FORWARDED_TO_WAREHOUSE', 'gateArrivals'),
  validateRequest({ params: gateArrivalIdParamSchema, body: forwardToWarehouseSchema }),
  forwardToWarehouse
);

export default router;
