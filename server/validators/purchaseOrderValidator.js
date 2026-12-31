import { z } from 'zod';
import { PO_STATUSES } from '../models/PurchaseOrder.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const PO_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const dateStringSchema = z
  .string()
  .min(1, 'Date is required.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Please provide a valid date.',
  })
  .transform((val) => new Date(val));

const poItemInputSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material reference ID.'),
    description: z.string().trim().max(500).optional(),
    orderedQuantity: z.coerce
      .number()
      .finite()
      .gt(0, 'Ordered quantity must be greater than zero.'),
    unitPrice: z.coerce.number().finite().min(0, 'Unit price cannot be negative.'),
    taxPercentage: z.coerce
      .number()
      .finite()
      .min(0, 'Tax percentage cannot be negative.')
      .max(100, 'Tax percentage cannot exceed 100.')
      .default(0),
  })
  .strict();

function validatePoDatesAndItems(data, ctx) {
  if (data.orderDate && data.expectedDeliveryDate) {
    const orderDay = new Date(data.orderDate).setUTCHours(0, 0, 0, 0);
    const expectedDay = new Date(data.expectedDeliveryDate).setUTCHours(0, 0, 0, 0);
    if (expectedDay < orderDay) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedDeliveryDate'],
        message: 'Expected delivery date cannot be earlier than order date.',
      });
    }
  }

  if (Array.isArray(data.items)) {
    const seen = new Set();
    data.items.forEach((item, index) => {
      if (seen.has(item.material)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'material'],
          message: 'Duplicate material lines are not allowed in the same purchase order.',
        });
      }
      seen.add(item.material);
    });
  }
}

export const createPurchaseOrderSchema = z
  .object({
    poNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        PO_NUMBER_REGEX,
        'PO number must be 3-40 characters (uppercase letters, numbers, -, _, /).'
      ),
    supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier reference ID.'),
    orderDate: dateStringSchema,
    expectedDeliveryDate: dateStringSchema,
    deliveryAddress: z.string().trim().max(300).optional(),
    items: z
      .array(poItemInputSchema)
      .min(1, 'At least one line item is required.')
      .max(100, 'Purchase order cannot exceed 100 line items.'),
    notes: z.string().trim().max(1000).optional(),
    termsAndConditions: z.string().trim().max(2000).optional(),
    status: z.enum(['draft', 'pending_approval']).optional(),
  })
  .strict()
  .superRefine(validatePoDatesAndItems);

/**
 * General update endpoint intentionally DISALLOWS `status` to prevent bypassing
 * the controlled approval workflow endpoints (/submit, /approve, /reject, /cancel).
 */
export const updatePurchaseOrderSchema = z
  .object({
    supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier reference ID.').optional(),
    orderDate: dateStringSchema.optional(),
    expectedDeliveryDate: dateStringSchema.optional(),
    deliveryAddress: z.string().trim().max(300).optional(),
    items: z.array(poItemInputSchema).min(1).max(100).optional(),
    notes: z.string().trim().max(1000).optional(),
    termsAndConditions: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable field must be provided.',
  })
  .superRefine(validatePoDatesAndItems);

export const workflowCommentSchema = z
  .object({
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const workflowReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'Please provide a clear reason (at least 5 characters).')
      .max(500, 'Reason cannot exceed 500 characters.'),
  })
  .strict();

export const poIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order ID format.'),
});

export const SORTABLE_PO_FIELDS = Object.freeze([
  'poNumber',
  'orderDate',
  'expectedDeliveryDate',
  'totalAmount',
  'status',
  'createdAt',
  'updatedAt',
]);

export const listPurchaseOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(PO_STATUSES).optional(),
  supplierId: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier filter ID.').optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
  sortBy: z.enum(SORTABLE_PO_FIELDS).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
