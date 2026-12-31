import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createDiscrepancy,
  listDiscrepancies,
  getDiscrepancyById,
  updateDiscrepancy,
  resolveDiscrepancy,
} from '../services/discrepancyService.js';

export const createItem = asyncHandler(async (req, res) => {
  const discrepancy = await createDiscrepancy(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Material discrepancy reported successfully',
    data: { discrepancy },
  });
});

export const listItems = asyncHandler(async (req, res) => {
  const { discrepancies, pagination } = await listDiscrepancies(req.query);
  sendSuccess(res, {
    message: 'Material discrepancies retrieved successfully',
    data: { discrepancies },
    meta: { pagination },
  });
});

export const getItem = asyncHandler(async (req, res) => {
  const discrepancy = await getDiscrepancyById(req.params.id);
  sendSuccess(res, {
    message: 'Material discrepancy retrieved successfully',
    data: { discrepancy },
  });
});

export const updateItem = asyncHandler(async (req, res) => {
  const discrepancy = await updateDiscrepancy(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Material discrepancy updated successfully',
    data: { discrepancy },
  });
});

export const resolveItem = asyncHandler(async (req, res) => {
  const discrepancy = await resolveDiscrepancy(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Material discrepancy resolved successfully',
    data: { discrepancy },
  });
});
