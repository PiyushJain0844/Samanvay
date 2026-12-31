import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createRequirement,
  listRequirements,
  getRequirementById,
  updateRequirement,
  submitRequirement,
  approveRequirement,
  getRequirementHistory,
} from '../services/productionRequirementService.js';

export const createItem = asyncHandler(async (req, res) => {
  const requirement = await createRequirement(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Production requirement created successfully',
    data: { requirement },
  });
});

export const listItems = asyncHandler(async (req, res) => {
  const { requirements, pagination } = await listRequirements(req.query);
  sendSuccess(res, {
    message: 'Production requirements retrieved successfully',
    data: { requirements },
    meta: { pagination },
  });
});

export const getItem = asyncHandler(async (req, res) => {
  const requirement = await getRequirementById(req.params.id);
  sendSuccess(res, {
    message: 'Production requirement retrieved successfully',
    data: { requirement },
  });
});

export const updateItem = asyncHandler(async (req, res) => {
  const requirement = await updateRequirement(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Production requirement updated successfully',
    data: { requirement },
  });
});

export const submitItem = asyncHandler(async (req, res) => {
  const requirement = await submitRequirement(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Production requirement submitted successfully',
    data: { requirement },
  });
});

export const approveItem = asyncHandler(async (req, res) => {
  const requirement = await approveRequirement(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Production requirement approved successfully',
    data: { requirement },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getRequirementHistory(req.params.id);
  sendSuccess(res, {
    message: 'Production requirement history retrieved successfully',
    data,
  });
});
