import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate } from '../middleware/authMiddleware.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  createGoodsReceiptSchema,
  updateGoodsReceiptSchema,
  postGoodsReceiptSchema,
  listGoodsReceiptsQuerySchema,
  goodsReceiptIdParamSchema,
} from '../validators/goodsReceiptValidator.js';
import {
  createReceipt,
  listReceipts,
  getReceipt,
  updateReceipt,
  postReceipt,
  getHistory,
} from '../controllers/goodsReceiptController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_VERIFY),
  prepareAuditContext('GRN_CREATED', 'goodsReceipts'),
  validateRequest({ body: createGoodsReceiptSchema }),
  createReceipt
);

router.get(
  '/',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_READ),
  validateRequest({ query: listGoodsReceiptsQuerySchema }),
  listReceipts
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_READ),
  validateRequest({ params: goodsReceiptIdParamSchema }),
  getReceipt
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_VERIFY),
  prepareAuditContext('GRN_UPDATED', 'goodsReceipts'),
  validateRequest({ params: goodsReceiptIdParamSchema, body: updateGoodsReceiptSchema }),
  updateReceipt
);

router.post(
  '/:id/post',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_POST),
  prepareAuditContext('GRN_POSTED', 'goodsReceipts'),
  validateRequest({ params: goodsReceiptIdParamSchema, body: postGoodsReceiptSchema }),
  postReceipt
);

router.get(
  '/:id/history',
  requirePermission(PERMISSIONS.GOODS_RECEIPTS_READ),
  validateRequest({ params: goodsReceiptIdParamSchema }),
  getHistory
);

export default router;
