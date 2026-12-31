import { z } from 'zod';
import {
  DISCREPANCY_TYPES,
  DISCREPANCY_SEVERITIES,
  DISCREPANCY_RESOLUTION_STATUSES,
} from '../models/MaterialDiscrepancy.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const DOC_NUM_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

export const createDiscrepancySchema = z
  .object({
    discrepancyNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(DOC_NUM_REGEX, 'Discrepancy number must be 3-40 valid characters.'),
    goodsReceipt: z.string().regex(OBJECT_ID_REGEX, 'Invalid goods receipt ID.'),
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    discrepancyType: z.enum(DISCREPANCY_TYPES),
    expectedQuantity: z.coerce.number().finite().min(0),
    actualQuantity: z.coerce.number().finite().min(0),
    affectedQuantity: z.coerce.number().finite().min(0),
    severity: z.enum(DISCREPANCY_SEVERITIES).default('medium'),
    description: z
      .string()
      .trim()
      .min(5, 'Clear discrepancy reason is required (min 5 characters).')
      .max(1000),
    assignedTo: z.string().regex(OBJECT_ID_REGEX, 'Invalid assignee user ID.').optional(),
  })
  .strict();

export const updateDiscrepancySchema = z
  .object({
    resolutionStatus: z.enum(['under_review', 'awaiting_supplier_response', 'closed']).optional(),
    severity: z.enum(DISCREPANCY_SEVERITIES).optional(),
    assignedTo: z.string().regex(OBJECT_ID_REGEX, 'Invalid assignee user ID.').optional(),
    comment: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided.',
  });

export const resolveDiscrepancySchema = z
  .object({
    resolutionRemarks: z
      .string()
      .trim()
      .min(5, 'Resolution remarks are required (minimum 5 characters).')
      .max(1000),
  })
  .strict();

export const discrepancyIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid discrepancy ID format.'),
});

export const listDiscrepanciesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  resolutionStatus: z.enum(DISCREPANCY_RESOLUTION_STATUSES).optional(),
  discrepancyType: z.enum(DISCREPANCY_TYPES).optional(),
  severity: z.enum(DISCREPANCY_SEVERITIES).optional(),
  supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier ID.').optional(),
  purchaseOrder: z.string().regex(OBJECT_ID_REGEX, 'Invalid purchase order ID.').optional(),
  goodsReceipt: z.string().regex(OBJECT_ID_REGEX, 'Invalid goods receipt ID.').optional(),
});
