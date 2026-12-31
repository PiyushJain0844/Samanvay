import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createQualityInspection,
  listQualityInspections,
  getQualityInspectionById,
  updateQualityInspection,
} from '../services/qualityInspectionService.js';

export const createInspection = asyncHandler(async (req, res) => {
  const inspection = await createQualityInspection(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Quality inspection created successfully',
    data: { inspection },
  });
});

export const listInspections = asyncHandler(async (req, res) => {
  const { inspections, pagination } = await listQualityInspections(req.query);
  sendSuccess(res, {
    message: 'Quality inspections retrieved successfully',
    data: { inspections },
    meta: { pagination },
  });
});

export const getInspection = asyncHandler(async (req, res) => {
  const inspection = await getQualityInspectionById(req.params.id);
  sendSuccess(res, {
    message: 'Quality inspection retrieved successfully',
    data: { inspection },
  });
});

export const updateInspection = asyncHandler(async (req, res) => {
  const inspection = await updateQualityInspection(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Quality inspection updated successfully',
    data: { inspection },
  });
});
