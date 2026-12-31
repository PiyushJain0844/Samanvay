import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createGateArrival,
  listGateArrivals,
  getGateArrivalById,
  updateGateArrival,
  getGateArrivalHistory,
  verifyGateArrival,
  getGateVerification,
  updateGateVerification,
  forwardArrivalToWarehouse,
} from '../services/gateVerificationService.js';

export const createArrival = asyncHandler(async (req, res) => {
  const gateArrival = await createGateArrival(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Gate arrival logged successfully',
    data: { gateArrival },
  });
});

export const listArrivals = asyncHandler(async (req, res) => {
  const { gateArrivals, pagination } = await listGateArrivals(req.query);
  sendSuccess(res, {
    message: 'Gate arrivals retrieved successfully',
    data: { gateArrivals },
    meta: { pagination },
  });
});

export const getArrival = asyncHandler(async (req, res) => {
  const gateArrival = await getGateArrivalById(req.params.id);
  sendSuccess(res, {
    message: 'Gate arrival retrieved successfully',
    data: { gateArrival },
  });
});

export const updateArrival = asyncHandler(async (req, res) => {
  const gateArrival = await updateGateArrival(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Gate arrival updated successfully',
    data: { gateArrival },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getGateArrivalHistory(req.params.id);
  sendSuccess(res, {
    message: 'Gate arrival history retrieved successfully',
    data,
  });
});

export const verify = asyncHandler(async (req, res) => {
  const result = await verifyGateArrival(req.params.id, req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Gate verification recorded successfully',
    data: result,
  });
});

export const getVerification = asyncHandler(async (req, res) => {
  const result = await getGateVerification(req.params.id);
  sendSuccess(res, {
    message: 'Gate verification retrieved successfully',
    data: result,
  });
});

export const updateVerification = asyncHandler(async (req, res) => {
  const result = await updateGateVerification(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Gate verification updated successfully',
    data: result,
  });
});

export const forwardToWarehouse = asyncHandler(async (req, res) => {
  const gateArrival = await forwardArrivalToWarehouse(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Verified arrival forwarded to warehouse',
    data: { gateArrival },
  });
});
