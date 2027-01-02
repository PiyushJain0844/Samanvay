import { z } from 'zod';
import { UNIT_CODES } from '../config/units.js';
import { NOTIFICATION_TYPES } from '../models/Notification.js';
import {
  DATE_FORMATS,
  TIME_ZONES,
  NUMBER_SEPARATORS,
  PAGINATION_SIZES,
} from '../models/Setting.js';

const numberingRuleSchema = z
  .object({
    prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{2,12}$/, 'Prefix must be 2-12 uppercase letters, numbers, or hyphens.'),
    separator: z.enum(NUMBER_SEPARATORS),
    includeYear: z.boolean(),
    sequenceDigits: z.coerce.number().int().min(3).max(8),
  })
  .strict();

const organisationUpdateSchema = z
  .object({
    organisationName: z
      .string()
      .trim()
      .min(2, 'Organisation name must be at least 2 characters.')
      .max(120, 'Organisation name cannot exceed 120 characters.')
      .optional(),
    plantName: z
      .string()
      .trim()
      .min(2, 'Plant name must be at least 2 characters.')
      .max(120, 'Plant name cannot exceed 120 characters.')
      .optional(),
    address: z.string().trim().max(300, 'Address cannot exceed 300 characters.').optional(),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid organisation contact email.')
      .max(254)
      .optional(),
    contactPhone: z
      .string()
      .trim()
      .max(25, 'Contact phone cannot exceed 25 characters.')
      .refine(
        (v) => v === '' || (v.replace(/\D/g, '').length >= 7 && v.replace(/\D/g, '').length <= 15),
        'Please provide a valid contact phone number (7-15 digits).'
      )
      .optional(),
  })
  .strict();

const operationalUpdateSchema = z
  .object({
    defaultWarehouse: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Default warehouse code is required.')
      .max(30)
      .optional(),
    supportedMaterialUnits: z
      .array(z.enum(UNIT_CODES))
      .min(1, 'At least one supported material unit must be enabled.')
      .transform((arr) => [...new Set(arr)])
      .optional(),
    purchaseOrderNumbering: numberingRuleSchema.optional(),
    goodsReceiptNumbering: numberingRuleSchema.optional(),
    requireDualControlForPoApproval: z.boolean().optional(),
    autoRecalculateReadinessOnStockChange: z.boolean().optional(),
  })
  .strict();

const notificationsUpdateSchema = z
  .object({
    inAppEnabled: z.boolean().optional(),
    enabledCategories: z
      .array(z.enum(NOTIFICATION_TYPES))
      .transform((arr) => [...new Set(arr)])
      .optional(),
    pollingIntervalSeconds: z.coerce.number().int().min(10).max(300).optional(),
    lowStockAlertThresholdPercent: z.coerce.number().min(1).max(100).optional(),
  })
  .strict();

const applicationUpdateSchema = z
  .object({
    dateFormat: z.enum(DATE_FORMATS).optional(),
    timeZone: z.enum(TIME_ZONES).optional(),
    defaultPaginationSize: z.coerce
      .number()
      .int()
      .refine((v) => PAGINATION_SIZES.includes(v), {
        message: `Default pagination size must be one of: ${PAGINATION_SIZES.join(', ')}.`,
      })
      .optional(),
  })
  .strict();

export const updateSettingsSchema = z
  .object({
    organisation: organisationUpdateSchema.optional(),
    operational: operationalUpdateSchema.optional(),
    notifications: notificationsUpdateSchema.optional(),
    application: applicationUpdateSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      (data.organisation && Object.keys(data.organisation).length > 0) ||
      (data.operational && Object.keys(data.operational).length > 0) ||
      (data.notifications && Object.keys(data.notifications).length > 0) ||
      (data.application && Object.keys(data.application).length > 0),
    {
      message: 'At least one settings section must contain valid changes.',
    }
  );
