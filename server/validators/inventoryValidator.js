import { z } from 'zod';
import { STOCK_TRANSACTION_TYPES, STOCK_REFERENCE_TYPES } from '../models/StockTransaction.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const LOCATION_REGEX = /^[A-Z0-9][A-Z0-9/_-]{1,59}$/;

export const listInventoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  warehouseLocation: z.string().trim().toUpperCase().max(60).optional(),
  lowStockOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const inventoryIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid inventory ID format.'),
});

export const materialIdParamSchema = z.object({
  materialId: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID format.'),
});

export const listTransactionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.').optional(),
  transactionType: z.enum(STOCK_TRANSACTION_TYPES).optional(),
  referenceType: z.enum(STOCK_REFERENCE_TYPES).optional(),
  warehouseLocation: z.string().trim().toUpperCase().max(60).optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
});

export const createAdjustmentSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    warehouseLocation: z
      .string()
      .trim()
      .toUpperCase()
      .regex(LOCATION_REGEX, 'Warehouse location must be 2-60 valid characters.')
      .default('MAIN'),
    transactionType: z.enum(['adjustment_in', 'adjustment_out']),
    quantity: z.coerce
      .number()
      .finite()
      .positive('Adjustment quantity must be greater than zero.'),
    remarks: z
      .string()
      .trim()
      .min(5, 'Adjustment reason is required (minimum 5 characters).')
      .max(1000),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict();
