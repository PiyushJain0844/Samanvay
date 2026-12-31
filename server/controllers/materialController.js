import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { USER_ROLES } from '../config/roles.js';
import {
  createMaterial,
  listMaterials,
  getMaterialById,
  updateMaterial,
  updateMaterialStatus,
} from '../services/materialService.js';

const PRICING_ROLES = [USER_ROLES.ADMIN, USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER];

function canViewPricing(role) {
  return PRICING_ROLES.includes(role);
}

export const create = asyncHandler(async (req, res) => {
  const material = await createMaterial(req.body, req.auth.userId);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Material created successfully',
    data: { material },
  });
});

export const list = asyncHandler(async (req, res) => {
  const includePricing = canViewPricing(req.auth.role);
  const { materials, pagination } = await listMaterials(req.query, { includePricing });
  sendSuccess(res, {
    message: 'Materials retrieved successfully',
    data: { materials },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const includePricing = canViewPricing(req.auth.role);
  const material = await getMaterialById(req.params.id, { includePricing });
  sendSuccess(res, {
    message: 'Material retrieved successfully',
    data: { material },
  });
});

export const update = asyncHandler(async (req, res) => {
  const material = await updateMaterial(req.params.id, req.body, req.auth.userId);
  sendSuccess(res, {
    message: 'Material updated successfully',
    data: { material },
  });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const material = await updateMaterialStatus(req.params.id, req.body.status, req.auth.userId);
  const actionWord = material.status === 'active' ? 'activated' : 'deactivated';
  sendSuccess(res, {
    message: `Material ${actionWord} successfully`,
    data: { material },
  });
});
