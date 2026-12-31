import { z } from 'zod';
import {
  INSPECTION_TYPES,
  INSPECTION_RESULTS,
} from '../models/QualityInspection.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const DOC_NUM_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const defectDetailSchema = z
  .object({
    defectType: z.string().trim().min(2).max(80),
    description: z.string().trim().min(5, 'Defect description must be at least 5 characters.').max(500),
    severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
    quantity: z.coerce.number().finite().min(0).default(0),
  })
  .strict();

export const createInspectionSchema = z
  .object({
    inspectionNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(DOC_NUM_REGEX, 'Inspection number must be 3-40 valid characters.'),
    goodsReceipt: z.string().regex(OBJECT_ID_REGEX, 'Invalid goods receipt ID.'),
    material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.'),
    inspectedQuantity: z.coerce.number().finite().positive('Inspected quantity must be greater than zero.'),
    acceptedQuantity: z.coerce.number().finite().min(0, 'Accepted quantity cannot be negative.'),
    rejectedQuantity: z.coerce.number().finite().min(0, 'Rejected quantity cannot be negative.').default(0),
    damagedQuantity: z.coerce.number().finite().min(0, 'Damaged quantity cannot be negative.').default(0),
    inspectionType: z.enum(INSPECTION_TYPES).default('incoming'),
    inspectionCriteria: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
    inspectionResult: z.enum(INSPECTION_RESULTS),
    inspectionDate: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid inspection date.')
      .transform((v) => new Date(v))
      .optional(),
    remarks: z.string().trim().max(1000).optional(),
    defectDetails: z.array(defectDetailSchema).max(30).optional(),
    evidenceReferences: z.array(z.string().trim().max(300)).max(20).optional(),
  })
  .strict();

export const updateInspectionSchema = z
  .object({
    inspectedQuantity: z.coerce.number().finite().positive().optional(),
    acceptedQuantity: z.coerce.number().finite().min(0).optional(),
    rejectedQuantity: z.coerce.number().finite().min(0).optional(),
    damagedQuantity: z.coerce.number().finite().min(0).optional(),
    inspectionType: z.enum(INSPECTION_TYPES).optional(),
    inspectionCriteria: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
    inspectionResult: z.enum(INSPECTION_RESULTS).optional(),
    remarks: z.string().trim().max(1000).optional(),
    defectDetails: z.array(defectDetailSchema).max(30).optional(),
    evidenceReferences: z.array(z.string().trim().max(300)).max(20).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update inspection.',
  });

export const inspectionIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid inspection ID format.'),
});

export const listInspectionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  inspectionResult: z.enum(INSPECTION_RESULTS).optional(),
  goodsReceipt: z.string().regex(OBJECT_ID_REGEX, 'Invalid goods receipt ID.').optional(),
  material: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID.').optional(),
});
