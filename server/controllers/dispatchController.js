import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createDispatch,
  listDispatches,
  getDispatchById,
  updateDispatch,
  markDispatchInTransit,
  getDispatchHistory,
} from '../services/dispatchService.js';

export const create = asyncHandler(async (req, res) => {
  const dispatch = await createDispatch(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Supplier dispatch recorded successfully',
    data: { dispatch },
  });
});

export const list = asyncHandler(async (req, res) => {
  const { dispatches, pagination } = await listDispatches(req.query);
  sendSuccess(res, {
    message: 'Dispatches retrieved successfully',
    data: { dispatches },
    meta: { pagination },
  });
});

export const getById = asyncHandler(async (req, res) => {
  const dispatch = await getDispatchById(req.params.id);
  sendSuccess(res, {
    message: 'Dispatch retrieved successfully',
    data: { dispatch },
  });
});

export const update = asyncHandler(async (req, res) => {
  const dispatch = await updateDispatch(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Dispatch updated successfully',
    data: { dispatch },
  });
});

export const markInTransit = asyncHandler(async (req, res) => {
  const dispatch = await markDispatchInTransit(req.params.id, req.user, req.body);
  sendSuccess(res, {
    message: 'Dispatch marked as in transit',
    data: { dispatch },
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getDispatchHistory(req.params.id);
  sendSuccess(res, {
    message: 'Dispatch history retrieved successfully',
    data,
  });
});
