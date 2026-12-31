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
  overstockOnly: z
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
    referenceNumber: z.string().trim().toUpperCase().max(60).optional(),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict();

export const createLocationSchema = z
  .object({
    locationCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(LOCATION_REGEX, 'Location code must be 2-60 valid characters.')
      .optional(),
    warehouse: z.string().trim().toUpperCase().min(1, 'Warehouse is required.').max(30),
    zone: z.string().trim().toUpperCase().max(20).optional(),
    rack: z.string().trim().toUpperCase().max(20).optional(),
    shelf: z.string().trim().toUpperCase().max(20).optional(),
    bin: z.string().trim().toUpperCase().max(20).optional(),
    description: z.string().trim().max(300).optional(),
    maxCapacity: z.coerce.number().finite().min(0).optional(),
  })
  .strict();

export const updateLocationSchema = z
  .object({
    description: z.string().trim().max(300).optional(),
    maxCapacity: z.coerce.number().finite().min(0).optional(),
    status: z.enum(['active', 'inactive']).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided.',
  });

export const listLocationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  warehouse: z.string().trim().toUpperCase().max(30).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const createTransferSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    fromLocation: z.string().trim().toUpperCase().regex(LOCATION_REGEX, 'Invalid source location.'),
    toLocation: z.string().trim().toUpperCase().regex(LOCATION_REGEX, 'Invalid destination location.'),
    quantity: z.coerce.number().finite().positive('Transfer quantity must be greater than zero.'),
    remarks: z.string().trim().min(5, 'Transfer reason is required (min 5 characters).').max(1000),
    idempotencyKey: z.string().trim().max(120).optional(),
  })
  .strict()
  .refine((d) => d.fromLocation !== d.toLocation, {
    path: ['toLocation'],
    message: 'Source and destination locations must be different.',
  });
