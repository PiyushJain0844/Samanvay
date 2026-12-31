import { z } from 'zod';
import { DISPATCH_STATUSES } from '../models/SupplierDispatch.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const DISPATCH_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const dateSchema = z
  .string()
  .min(1, 'Date is required.')
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Please provide a valid date.')
  .transform((val) => new Date(val));

const optionalDateSchema = z
  .union([dateSchema, z.null(), z.literal('')])
  .optional()
  .transform((val) => (val === '' ? null : val));

const dispatchItemInputSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material reference ID.'),
    dispatchedQuantity: z.coerce
      .number()
      .finite()
      .gt(0, 'Dispatched quantity must be greater than zero.'),
    packageCount: z.coerce.number().int().min(0).optional(),
    batchNumber: z.string().trim().max(60).optional(),
  })
  .strict();

export const createDispatchSchema = z
  .object({
    dispatchNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        DISPATCH_NUMBER_REGEX,
        'Dispatch number must be 3-40 characters (uppercase letters, numbers, -, _, /).'
      ),
    purchaseOrder: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order reference ID.'),
    supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier reference ID.'),
    dispatchDate: dateSchema,
    expectedArrivalDate: dateSchema,
    transporterName: z.string().trim().max(120).optional(),
    vehicleNumber: z.string().trim().toUpperCase().min(2, 'Vehicle number is required.').max(30),
    driverName: z.string().trim().max(100).optional(),
    driverPhone: z.string().trim().max(25).optional(),
    trackingNumber: z.string().trim().max(80).optional(),
    invoiceNumber: z.string().trim().max(60).optional(),
    invoiceDate: optionalDateSchema,
    eWayBillNumber: z.string().trim().max(60).optional(),
    items: z
      .array(dispatchItemInputSchema)
      .min(1, 'At least one dispatched item is required.')
      .max(100),
    totalPackages: z.coerce.number().int().min(0).optional(),
    excessDispatchAuthorized: z.boolean().optional(),
    excessDispatchReason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const dispatchDay = new Date(data.dispatchDate).setUTCHours(0, 0, 0, 0);
    const arrivalDay = new Date(data.expectedArrivalDate).setUTCHours(0, 0, 0, 0);
    if (arrivalDay < dispatchDay) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expectedArrivalDate'],
        message: 'Expected arrival date cannot be earlier than dispatch date.',
      });
    }

    const seen = new Set();
    data.items.forEach((item, index) => {
      if (seen.has(item.material)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'material'],
          message: 'Duplicate material lines are not allowed in the same dispatch.',
        });
      }
      seen.add(item.material);
    });

    if (data.excessDispatchAuthorized && (!data.excessDispatchReason || data.excessDispatchReason.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['excessDispatchReason'],
        message: 'Excess dispatch exception requires a clear reason (min 5 characters).',
      });
    }
  });

export const updateDispatchSchema = z
  .object({
    expectedArrivalDate: dateSchema.optional(),
    transporterName: z.string().trim().max(120).optional(),
    vehicleNumber: z.string().trim().toUpperCase().min(2).max(30).optional(),
    driverName: z.string().trim().max(100).optional(),
    driverPhone: z.string().trim().max(25).optional(),
    trackingNumber: z.string().trim().max(80).optional(),
    invoiceNumber: z.string().trim().max(60).optional(),
    invoiceDate: optionalDateSchema,
    eWayBillNumber: z.string().trim().max(60).optional(),
    totalPackages: z.coerce.number().int().min(0).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable dispatch field must be provided.',
  });

export const markInTransitSchema = z
  .object({
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const dispatchIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid dispatch ID format.'),
});

export const SORTABLE_DISPATCH_FIELDS = Object.freeze([
  'dispatchNumber',
  'dispatchDate',
  'expectedArrivalDate',
  'dispatchStatus',
  'createdAt',
  'updatedAt',
]);

export const listDispatchesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  supplierId: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier filter ID.').optional(),
  purchaseOrderId: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order filter ID.').optional(),
  dispatchStatus: z.enum(DISPATCH_STATUSES).optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
  sortBy: z.enum(SORTABLE_DISPATCH_FIELDS).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
