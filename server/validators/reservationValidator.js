import { z } from 'zod';
import { RESERVATION_STATUSES } from '../models/StockReservation.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const RES_NUM_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;
const LOCATION_REGEX = /^[A-Z0-9][A-Z0-9/_-]{1,59}$/;

export const createReservationSchema = z
  .object({
    reservationNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(RES_NUM_REGEX, 'Reservation number must be 3-40 valid characters.'),
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    productionRequirement: z
      .string()
      .regex(OBJECT_ID_REGEX, 'Invalid production requirement ID.'),
    requirementNumberSnapshot: z.string().trim().toUpperCase().max(60).optional(),
    reservedQuantity: z.coerce
      .number()
      .finite()
      .positive('Reserved quantity must be greater than zero.'),
    warehouseLocation: z
      .string()
      .trim()
      .toUpperCase()
      .regex(LOCATION_REGEX, 'Warehouse location must be 2-60 valid characters.')
      .default('MAIN'),
    remarks: z.string().trim().max(1000).optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict();

export const reservationActionSchema = z
  .object({
    quantity: z.coerce
      .number()
      .finite()
      .positive('Quantity must be greater than zero.'),
    remarks: z.string().trim().max(500).optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict();

export const reservationIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid reservation ID format.'),
});

export const listReservationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.').optional(),
  productionRequirement: z.string().regex(OBJECT_ID_REGEX, 'Invalid requirement ID.').optional(),
  reservationStatus: z.enum(RESERVATION_STATUSES).optional(),
  warehouseLocation: z.string().trim().toUpperCase().max(60).optional(),
});
