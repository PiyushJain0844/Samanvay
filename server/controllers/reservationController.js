import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  createReservation,
  listReservations,
  getReservationById,
  releaseReservation,
  consumeReservation,
  getReservationHistory,
} from '../services/reservationService.js';

export const createItem = asyncHandler(async (req, res) => {
  const result = await createReservation(req.body, req.user);
  sendSuccess(res, {
    statusCode: 201,
    message: 'Stock reservation created successfully',
    data: result,
  });
});

export const listItems = asyncHandler(async (req, res) => {
  const { reservations, pagination } = await listReservations(req.query);
  sendSuccess(res, {
    message: 'Stock reservations retrieved successfully',
    data: { reservations },
    meta: { pagination },
  });
});

export const getItem = asyncHandler(async (req, res) => {
  const reservation = await getReservationById(req.params.id);
  sendSuccess(res, {
    message: 'Stock reservation retrieved successfully',
    data: { reservation },
  });
});

export const releaseItem = asyncHandler(async (req, res) => {
  const result = await releaseReservation(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Reserved stock released successfully',
    data: result,
  });
});

export const consumeItem = asyncHandler(async (req, res) => {
  const result = await consumeReservation(req.params.id, req.body, req.user);
  sendSuccess(res, {
    message: 'Reserved stock consumed successfully',
    data: result,
  });
});

export const getHistory = asyncHandler(async (req, res) => {
  const data = await getReservationHistory(req.params.id);
  sendSuccess(res, {
    message: 'Reservation history retrieved successfully',
    data,
  });
});
