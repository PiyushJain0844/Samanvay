import { z } from 'zod';
import { GOODS_RECEIPT_STATUSES } from '../models/GoodsReceipt.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const GRN_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const grnItemInputSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    currentReceivedQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Physically received quantity cannot be negative.'),
    acceptedQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Accepted quantity cannot be negative.'),
    rejectedQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Rejected quantity cannot be negative.')
      .default(0),
    damagedQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Damaged quantity cannot be negative.')
      .default(0),
    shortQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Short quantity cannot be negative.')
      .optional(),
    excessQuantity: z.coerce
      .number()
      .finite()
      .min(0, 'Excess quantity cannot be negative.')
      .optional(),
    remarks: z.string().trim().max(500).optional(),
  })
  .strict();

export const createGoodsReceiptSchema = z
  .object({
    grnNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(GRN_NUMBER_REGEX, 'GRN number must be 3-40 valid alphanumeric/dash/slash characters.'),
    gateArrival: z.string().regex(OBJECT_ID_REGEX, 'Invalid gate arrival ID.'),
    receivedDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid received date.')
      .transform((v) => new Date(v))
      .optional(),
    items: z
      .array(grnItemInputSchema)
      .min(1, 'Goods receipt must contain at least one item.')
      .max(200),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set();
    data.items.forEach((item, idx) => {
      if (seen.has(item.material)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', idx, 'material'],
          message: 'Duplicate material entry in the same goods receipt.',
        });
      }
      seen.add(item.material);
    });
  });

/**
 * Intentionally DISALLOWS setting receiptStatus to 'posted' directly via PATCH.
 * Posting must go through POST /api/goods-receipts/:id/post for idempotent checks.
 */
export const updateGoodsReceiptSchema = z
  .object({
    receivedDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid received date.')
      .transform((v) => new Date(v))
      .optional(),
    items: z.array(grnItemInputSchema).min(1).max(200).optional(),
    receiptStatus: z.enum(['draft', 'under_verification', 'cancelled']).optional(),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable field must be provided.',
  })
  .superRefine((data, ctx) => {
    if (data.items) {
      const seen = new Set();
      data.items.forEach((item, idx) => {
        if (seen.has(item.material)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', idx, 'material'],
            message: 'Duplicate material entry in the same goods receipt.',
          });
        }
        seen.add(item.material);
      });
    }
  });

export const postGoodsReceiptSchema = z
  .object({
    warehouseLocation: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9/_-]{1,59}$/, 'Warehouse location must be 2-60 valid characters.')
      .optional(),
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const goodsReceiptIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid goods receipt ID format.'),
});

export const listGoodsReceiptsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  receiptStatus: z.enum(GOODS_RECEIPT_STATUSES).optional(),
  purchaseOrder: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order ID.').optional(),
  gateArrival: z.string().regex(OBJECT_ID_REGEX, 'Invalid gate arrival ID.').optional(),
  supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier ID.').optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
});
