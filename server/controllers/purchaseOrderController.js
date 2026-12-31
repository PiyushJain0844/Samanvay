import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { USER_ROLES } from '../config/roles.js';
import {
  createPurchaseOrder,
  listPurchaseOrders,
  getPurchaseOrderById,
  updatePurchaseOrder,
  getPurchaseOrderHistory,
  submitPurchaseOrder,
  approvePurchaseOrder,
  rejectPurchaseOrder,
  cancelPurchaseOrder,
} from '../services/purchaseOrderService.js';

const PRICING_ROLES = [USER_ROLES.ADMIN, USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER];

function canViewPricing(role) {
  return PRICING_ROLES.includes(role);
}

export const create = asyncHandler(async (req, res) => {
  const po = await createPurchaseOrder(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Purchase order created successfully',
    data: { purchaseOrder: po },
  });
});

export const list = asyncHandler(async (req, res) => {
  const includePricing = canViewPricing(req.auth.role);
  const { purchaseOrders, pagination } = await listPurchaseOrders(req.query, { includePricing });
  sendSuccess(res, {
    message: 'Purchase orders retrieved successfully',
    data: { purchaseOrders },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const includePricing = canViewPricing(req.auth.role);
  const purchaseOrder = await getPurchaseOrderById(req.params.id, { includePricing });
  sendSuccess(res, {
    message: 'Purchase order retrieved successfully',
    data: { purchaseOrder },
  });
});

export const update = asyncHandler(async (req, res) => {
  const purchaseOrder = await updatePurchaseOrder(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Purchase order updated successfully',
    data: { purchaseOrder },
  });
});

export const submit = asyncHandler(async (req, res) => {
  const purchaseOrder = await submitPurchaseOrder(req.params.id, req.user, req.body);
  sendSuccess(res, {
    message: 'Purchase order submitted for approval',
    data: { purchaseOrder },
  });
});

export const approve = asyncHandler(async (req, res) => {
  const purchaseOrder = await approvePurchaseOrder(req.params.id, req.user, req.body);
  sendSuccess(res, {
    message: 'Purchase order approved successfully',
    data: { purchaseOrder },
  });
});

export const reject = asyncHandler(async (req, res) => {
  const purchaseOrder = await rejectPurchaseOrder(req.params.id, req.user, req.body);
  sendSuccess(res, {
    message: 'Purchase order rejected',
    data: { purchaseOrder },
  });
});

export const cancel = asyncHandler(async (req, res) => {
  const purchaseOrder = await cancelPurchaseOrder(req.params.id, req.user, req.body);
  sendSuccess(res, {
    message: 'Purchase order cancelled',
    data: { purchaseOrder },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getPurchaseOrderHistory(req.params.id);
  sendSuccess(res, {
    message: 'Purchase order history retrieved successfully',
    data,
  });
});
