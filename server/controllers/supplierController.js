import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { USER_ROLES } from '../config/roles.js';
import {
  createSupplier,
  listSuppliers,
  getSupplierById,
  updateSupplier,
  updateSupplierStatus,
} from '../services/supplierService.js';

const COMMERCIAL_ROLES = [USER_ROLES.ADMIN, USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER];

function canViewCommercialFields(role) {
  return COMMERCIAL_ROLES.includes(role);
}

export const create = asyncHandler(async (req, res) => {
  const supplier = await createSupplier(req.body, req.auth.userId);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Supplier created successfully',
    data: { supplier },
  });
});

export const list = asyncHandler(async (req, res) => {
  const includeCommercial = canViewCommercialFields(req.auth.role);
  const { suppliers, pagination } = await listSuppliers(req.query, { includeCommercial });
  sendSuccess(res, {
    message: 'Suppliers retrieved successfully',
    data: { suppliers },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const includeCommercial = canViewCommercialFields(req.auth.role);
  const supplier = await getSupplierById(req.params.id, { includeCommercial });
  sendSuccess(res, {
    message: 'Supplier retrieved successfully',
    data: { supplier },
  });
});

export const update = asyncHandler(async (req, res) => {
  const supplier = await updateSupplier(req.params.id, req.body, req.auth.userId);
  sendSuccess(res, {
    message: 'Supplier updated successfully',
    data: { supplier },
  });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const supplier = await updateSupplierStatus(req.params.id, req.body.status, req.auth.userId);
  const actionWord = supplier.status === 'active' ? 'activated' : 'deactivated';
  sendSuccess(res, {
    message: `Supplier ${actionWord} successfully`,
    data: { supplier },
  });
});
