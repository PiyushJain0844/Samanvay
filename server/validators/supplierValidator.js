import { z } from 'zod';
import { SUPPLIER_CATEGORIES, SUPPLIER_STATUSES } from '../models/Supplier.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const SUPPLIER_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const PHONE_CHARS_REGEX = /^\+?[0-9\s()-]{7,20}$/;

const optionalTrimmed = (max) => z.string().trim().max(max).optional();

const phoneSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!PHONE_CHARS_REGEX.test(val)) return false;
      const digits = val.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15;
    },
    { message: 'Please provide a valid phone number (7-15 digits).' }
  );

const optionalPhoneSchema = z
  .union([phoneSchema, z.literal('')])
  .optional()
  .transform((val) => (val === '' ? undefined : val));

const optionalTaxIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .max(30, 'Tax identification number cannot exceed 30 characters.')
  .optional()
  .transform((val) => (val === '' ? undefined : val));

const supplierBaseFields = {
  supplierCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      SUPPLIER_CODE_REGEX,
      'Supplier code must be 2-30 characters (uppercase letters, numbers, hyphens, underscores).'
    ),
  companyName: z
    .string()
    .trim()
    .min(2, 'Company name must be at least 2 characters long.')
    .max(150, 'Company name cannot exceed 150 characters.'),
  contactPerson: z
    .string()
    .trim()
    .min(2, 'Contact person must be at least 2 characters long.')
    .max(100, 'Contact person cannot exceed 100 characters.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address.')
    .max(254, 'Email address cannot exceed 254 characters.'),
  phoneNumber: phoneSchema,
  alternatePhone: optionalPhoneSchema,
  address: optionalTrimmed(250),
  city: optionalTrimmed(80),
  state: optionalTrimmed(80),
  postalCode: optionalTrimmed(20),
  country: optionalTrimmed(80),
  taxIdentificationNumber: optionalTaxIdSchema,
  paymentTerms: optionalTrimmed(100),
  supplierCategory: z.enum(SUPPLIER_CATEGORIES, {
    errorMap: () => ({
      message: `Supplier category must be one of: ${SUPPLIER_CATEGORIES.join(', ')}.`,
    }),
  }),
  materialCategories: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  notes: optionalTrimmed(1000),
};

export const createSupplierSchema = z
  .object({
    ...supplierBaseFields,
    status: z.enum(SUPPLIER_STATUSES).optional(),
  })
  .strict();

export const updateSupplierSchema = z
  .object(supplierBaseFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const updateSupplierStatusSchema = z
  .object({
    status: z.enum(SUPPLIER_STATUSES, {
      errorMap: () => ({ message: `Status must be one of: ${SUPPLIER_STATUSES.join(', ')}.` }),
    }),
  })
  .strict();

export const supplierIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier ID format.'),
});

export const SORTABLE_SUPPLIER_FIELDS = Object.freeze([
  'companyName',
  'supplierCode',
  'supplierCategory',
  'status',
  'createdAt',
  'updatedAt',
]);

export const listSuppliersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(SUPPLIER_STATUSES).optional(),
  supplierCategory: z.enum(SUPPLIER_CATEGORIES).optional(),
  sortBy: z.enum(SORTABLE_SUPPLIER_FIELDS).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
