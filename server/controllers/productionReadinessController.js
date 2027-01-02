import mongoose from 'mongoose';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  evaluateAllReadiness,
  evaluateRequirementReadiness,
  recalculateRequirementReadiness,
} from '../services/productionReadinessService.js';
import { syncShortagesFromReadiness } from '../services/materialShortageService.js';

export const getReadinessDashboard = asyncHandler(async (req, res) => {
  const data = await evaluateAllReadiness(req.query);
  sendSuccess(res, {
    message: 'Production readiness calculated successfully',
    data,
  });
});

export const getReadinessByRequirement = asyncHandler(async (req, res) => {
  const readiness = await evaluateRequirementReadiness(req.params.requirementId);
  sendSuccess(res, {
    message: 'Production requirement readiness calculated successfully',
    data: { readiness },
  });
});

export const recalculateReadiness = asyncHandler(async (req, res) => {
  const readiness = await recalculateRequirementReadiness(req.params.requirementId, req.user);
  if (mongoose.connection?.readyState === 1) {
    await syncShortagesFromReadiness(req.params.requirementId, req.user);
  }
  sendSuccess(res, {
    message: 'Production readiness recalculated successfully',
    data: { readiness },
  });
});
