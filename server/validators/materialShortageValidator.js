import { z } from 'zod';
import {
  SHORTAGE_STATUSES,
  RESOLUTION_ACTIONS,
} from '../models/MaterialShortage.js';
import { PRODUCTION_PRIORITIES } from '../models/ProductionRequirement.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const listShortagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  shortageStatus: z.enum(SHORTAGE_STATUSES).optional(),
  priority: z.enum(PRODUCTION_PRIORITIES).optional(),
  productionRequirement: z.string().regex(OBJECT_ID_REGEX, 'Invalid requirement ID.').optional(),
  material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.').optional(),
});

export const shortageIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid shortage ID format.'),
});

export const requirementParamSchema = z.object({
  requirementId: z.string().regex(OBJECT_ID_REGEX, 'Invalid requirement ID format.'),
});

export const assignShortageSchema = z
  .object({
    assignedTo: z.string().regex(OBJECT_ID_REGEX, 'Invalid assignee user ID.'),
    targetResolutionDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid target resolution date.')
      .transform((v) => new Date(v))
      .optional(),
    remarks: z.string().trim().max(500).optional(),
  })
  .strict();

export const updateShortageStatusSchema = z
  .object({
    shortageStatus: z.enum(['under_review', 'procurement_initiated', 'partially_resolved', 'closed']),
    resolutionAction: z.enum(RESOLUTION_ACTIONS).optional(),
    linkedPurchaseOrder: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order ID.').optional(),
    remarks: z.string().trim().max(500).optional(),
  })
  .strict();

export const resolveShortageSchema = z
  .object({
    resolutionAction: z.enum(RESOLUTION_ACTIONS),
    remarks: z.string().trim().min(5, 'Resolution remarks are required (min 5 characters).').max(1000),
  })
  .strict();
