import { z } from 'zod';
import {
  PRODUCTION_STATUSES,
  PRODUCTION_PRIORITIES,
} from '../models/ProductionRequirement.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const DOC_NUM_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const materialItemSchema = z
  .object({
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    requiredQuantity: z.coerce
      .number()
      .finite()
      .positive('Required quantity must be greater than zero.'),
    remarks: z.string().trim().max(500).optional(),
  })
  .strict();

function checkUniqueMaterials(items, ctx) {
  if (!items) return;
  const seen = new Set();
  items.forEach((item, idx) => {
    if (seen.has(item.material)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['materialRequirements', idx, 'material'],
        message: 'Duplicate material in production requirement.',
      });
    }
    seen.add(item.material);
  });
}

export const createRequirementSchema = z
  .object({
    requirementNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(DOC_NUM_REGEX, 'Requirement number must be 3-40 valid characters.'),
    productionOrderNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(DOC_NUM_REGEX, 'Production order number must be 3-40 valid characters.'),
    productName: z.string().trim().min(2, 'Product name is required.').max(150),
    productionLine: z.string().trim().max(80).optional(),
    plannedStartDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid planned start date.')
      .transform((v) => new Date(v)),
    plannedEndDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid planned end date.')
      .transform((v) => new Date(v)),
    plannedProductionQuantity: z.coerce
      .number()
      .finite()
      .positive('Planned production quantity must be greater than zero.'),
    priority: z.enum(PRODUCTION_PRIORITIES).default('medium'),
    assignedManager: z.string().regex(OBJECT_ID_REGEX, 'Invalid manager user ID.').optional(),
    materialRequirements: z
      .array(materialItemSchema)
      .min(1, 'At least one material requirement is required.')
      .max(200),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.plannedEndDate < data.plannedStartDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['plannedEndDate'],
        message: 'Planned end date cannot be earlier than planned start date.',
      });
    }
    checkUniqueMaterials(data.materialRequirements, ctx);
  });

/**
 * Intentionally DISALLOWS status overrides via PATCH.
 * Status transitions must go through /submit and /approve endpoints.
 */
export const updateRequirementSchema = z
  .object({
    productName: z.string().trim().min(2).max(150).optional(),
    productionLine: z.string().trim().max(80).optional(),
    plannedStartDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid planned start date.')
      .transform((v) => new Date(v))
      .optional(),
    plannedEndDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid planned end date.')
      .transform((v) => new Date(v))
      .optional(),
    plannedProductionQuantity: z.coerce.number().finite().positive().optional(),
    priority: z.enum(PRODUCTION_PRIORITIES).optional(),
    assignedManager: z.string().regex(OBJECT_ID_REGEX, 'Invalid manager user ID.').optional(),
    materialRequirements: z.array(materialItemSchema).min(1).max(200).optional(),
    notes: z.string().trim().max(1000).optional(),
    comment: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable field must be provided.',
  })
  .superRefine((data, ctx) => {
    checkUniqueMaterials(data.materialRequirements, ctx);
  });

export const workflowCommentSchema = z
  .object({
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const requirementIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid requirement ID format.'),
});

export const listRequirementsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(PRODUCTION_STATUSES).optional(),
  priority: z.enum(PRODUCTION_PRIORITIES).optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
});
