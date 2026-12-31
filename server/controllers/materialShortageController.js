import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  syncShortagesFromReadiness,
  listShortages,
  getShortageById,
  assignShortage,
  updateShortageStatus,
  resolveShortage,
  getShortageHistory,
} from '../services/materialShortageService.js';

export const syncForRequirement = asyncHandler(async (req, res) => {
  const shortages = await syncShortagesFromReadiness(req.params.requirementId, req.user);
  sendSuccess(res, {
    message: 'Material shortages synchronized from production readiness',
    data: { shortages },
  });
});

export const listItems = asyncHandler(async (req, res) => {
  const { summary, shortages, pagination } = await listShortages(req.query);
  sendSuccess(res, {
    message: 'Material shortages retrieved successfully',
    data: { summary, shortages },
    meta: { pagination },
  });
});

export const getItem = asyncHandler(async (req, res) => {
  const shortage = await getShortageById(req.params.id);
  sendSuccess(res, {
    message: 'Material shortage retrieved successfully',
    data: { shortage },
  });
});

export const assignItem = asyncHandler(async (req, res) => {
  const shortage = await assignShortage(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Material shortage assigned successfully',
    data: { shortage },
  });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const shortage = await updateShortageStatus(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Material shortage status updated successfully',
    data: { shortage },
  });
});

export const resolveItem = asyncHandler(async (req, res) => {
  const shortage = await resolveShortage(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Material shortage resolved successfully',
    data: { shortage },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getShortageHistory(req.params.id);
  sendSuccess(res, {
    message: 'Material shortage history retrieved successfully',
    data,
  });
});
