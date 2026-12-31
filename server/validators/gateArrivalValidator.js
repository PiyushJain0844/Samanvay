import { z } from 'zod';
import {
  GATE_ARRIVAL_STATUSES,
  GATE_VERIFICATION_STATUSES,
  ARRIVAL_WORKFLOW_STATUSES,
} from '../models/GateArrival.js';
import {
  GATE_DISCREPANCY_TYPES,
  GATE_DISCREPANCY_SEVERITIES,
} from '../models/GateVerification.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const ENTRY_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9/_-]{2,39}$/;

const discrepancySchema = z
  .object({
    type: z.enum(GATE_DISCREPANCY_TYPES),
    description: z
      .string()
      .trim()
      .min(5, 'Discrepancy remarks must be at least 5 characters.')
      .max(500),
    severity: z.enum(GATE_DISCREPANCY_SEVERITIES).default('medium'),
  })
  .strict();

const documentsSchema = z
  .object({
    invoiceAvailable: z.boolean(),
    challanAvailable: z.boolean(),
    eWayBillApplicable: z.boolean().default(false),
    eWayBillAvailable: z.boolean().default(false),
  })
  .strict();

const documentReferencesSchema = z
  .object({
    invoiceNumber: z.string().trim().max(60).optional(),
    challanNumber: z.string().trim().max(60).optional(),
    eWayBillNumber: z.string().trim().max(60).optional(),
    lrNumber: z.string().trim().max(60).optional(),
  })
  .strict();

export const createGateArrivalSchema = z
  .object({
    gateEntryNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(ENTRY_NUMBER_REGEX, 'Gate entry number must be 3-40 valid characters.'),
    dispatch: z.string().regex(OBJECT_ID_REGEX, 'Invalid dispatch ID.'),
    supplier: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier ID.').optional(),
    vehicleNumber: z.string().trim().toUpperCase().min(2).max(30).optional(),
    driverName: z.string().trim().max(100).optional(),
    driverPhone: z.string().trim().max(25).optional(),
    arrivalDateTime: z
      .string()
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid arrival date/time.')
      .transform((v) => new Date(v))
      .optional(),
    dockAssigned: z.string().trim().max(40).optional(),
    securityRemarks: z.string().trim().max(1000).optional(),
    vehicleCondition: z.string().trim().max(300).optional(),
    documentReferences: documentReferencesSchema.optional(),
    isPartialDelivery: z.boolean().optional(),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict();

/**
 * Intentionally DISALLOWS status, arrivalStatus, verificationStatus, or
 * warehouse-verified fields so gate staff cannot bypass verification or
 * mark arrivals as warehouse-verified from the gate module.
 */
export const updateGateArrivalSchema = z
  .object({
    vehicleNumber: z.string().trim().toUpperCase().min(2).max(30).optional(),
    driverName: z.string().trim().max(100).optional(),
    driverPhone: z.string().trim().max(25).optional(),
    dockAssigned: z.string().trim().max(40).optional(),
    securityRemarks: z.string().trim().max(1000).optional(),
    vehicleCondition: z.string().trim().max(300).optional(),
    documentReferences: documentReferencesSchema.optional(),
    remarks: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one editable field must be provided.',
  });

function validateVerificationRules(data, ctx) {
  if (
    data.verificationStatus === 'rejected' &&
    (!data.rejectionReason || data.rejectionReason.trim().length < 5)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['rejectionReason'],
      message: 'Rejection reason is required (minimum 5 characters).',
    });
  }

  if (data.verificationStatus === 'discrepancy_found') {
    const hasDocsMissing =
      data.documentsVerified &&
      (!data.documentsVerified.invoiceAvailable ||
        !data.documentsVerified.challanAvailable ||
        (data.documentsVerified.eWayBillApplicable && !data.documentsVerified.eWayBillAvailable));
    const hasExplicitDiscrepancy =
      Array.isArray(data.discrepancies) && data.discrepancies.length > 0;
    if (!hasDocsMissing && !hasExplicitDiscrepancy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discrepancies'],
        message: 'Record at least one discrepancy remark when status is discrepancy_found.',
      });
    }
  }
}

export const createVerificationSchema = z
  .object({
    vehicleNumberVerified: z.boolean(),
    supplierVerified: z.boolean(),
    dispatchRefVerified: z.boolean().default(true),
    purchaseOrderRefVerified: z.boolean().default(true),
    driverDetailsVerified: z.boolean().default(true),
    arrivalDateTimeVerified: z.boolean().default(true),
    documentsVerified: documentsSchema,
    packageCount: z.coerce.number().int().min(0, 'Package count cannot be negative.'),
    conditionRemarks: z.string().trim().max(1000).optional(),
    discrepancies: z.array(discrepancySchema).max(30).optional(),
    verificationStatus: z.enum(['verified', 'discrepancy_found', 'rejected']),
    rejectionReason: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine(validateVerificationRules);

export const updateVerificationSchema = z
  .object({
    vehicleNumberVerified: z.boolean().optional(),
    supplierVerified: z.boolean().optional(),
    dispatchRefVerified: z.boolean().optional(),
    purchaseOrderRefVerified: z.boolean().optional(),
    driverDetailsVerified: z.boolean().optional(),
    arrivalDateTimeVerified: z.boolean().optional(),
    documentsVerified: documentsSchema.optional(),
    packageCount: z.coerce.number().int().min(0).optional(),
    conditionRemarks: z.string().trim().max(1000).optional(),
    discrepancies: z.array(discrepancySchema).max(30).optional(),
    verificationStatus: z.enum(['verified', 'discrepancy_found', 'rejected']).optional(),
    rejectionReason: z.string().trim().max(500).optional(),
    comment: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update verification.',
  })
  .superRefine(validateVerificationRules);

export const forwardToWarehouseSchema = z
  .object({
    dockAssigned: z.string().trim().max(40).optional(),
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const gateArrivalIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid gate arrival ID format.'),
});

export const listGateArrivalsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(GATE_ARRIVAL_STATUSES).optional(),
  arrivalStatus: z.enum(ARRIVAL_WORKFLOW_STATUSES).optional(),
  verificationStatus: z.enum(GATE_VERIFICATION_STATUSES).optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
});
