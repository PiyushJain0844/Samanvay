import { z } from 'zod';
import { UNIT_CODES } from '../config/units.js';
import { MATERIAL_CATEGORIES, MATERIAL_STATUSES } from '../models/Material.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const MATERIAL_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

const specificationSchema = z
  .object({
    key: z.string().trim().min(1, 'Specification key is required.').max(60),
    value: z.string().trim().min(1, 'Specification value is required.').max(200),
  })
  .strict();

const optionalObjectId = z
  .union([
    z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier ID format.'),
    z.null(),
    z.literal(''),
  ])
  .optional()
  .transform((val) => (val === '' ? null : val));

const materialBaseFields = {
  materialCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      MATERIAL_CODE_REGEX,
      'Material code must be 2-30 characters (uppercase letters, numbers, hyphens, underscores).'
    ),
  materialName: z
    .string()
    .trim()
    .min(2, 'Material name must be at least 2 characters long.')
    .max(150, 'Material name cannot exceed 150 characters.'),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(MATERIAL_CATEGORIES, {
    errorMap: () => ({
      message: `Category must be one of: ${MATERIAL_CATEGORIES.join(', ')}.`,
    }),
  }),
  subCategory: z.string().trim().max(80).optional(),
  unitOfMeasurement: z
    .string()
    .trim()
    .toUpperCase()
    .refine((val) => UNIT_CODES.includes(val), {
      message: `Unit of measurement must be one of: ${UNIT_CODES.join(', ')}.`,
    }),
  specifications: z.array(specificationSchema).max(30).optional(),
  minimumStockLevel: z.coerce
    .number()
    .finite()
    .min(0, 'Minimum stock level cannot be negative.')
    .optional(),
  reorderLevel: z.coerce
    .number()
    .finite()
    .min(0, 'Reorder level cannot be negative.')
    .optional(),
  standardUnitPrice: z
    .union([
      z.coerce.number().finite().min(0, 'Standard unit price cannot be negative.'),
      z.null(),
      z.literal(''),
    ])
    .optional()
    .transform((val) => (val === '' || val === null ? undefined : val)),
  preferredSupplier: optionalObjectId,
  alternativeSuppliers: z
    .array(z.string().regex(OBJECT_ID_REGEX, 'Invalid alternative supplier ID format.'))
    .max(20)
    .optional(),
};

function validateThresholds(data, ctx) {
  if (
    data.reorderLevel !== undefined &&
    data.minimumStockLevel !== undefined &&
    data.reorderLevel > 0 &&
    data.minimumStockLevel > data.reorderLevel
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reorderLevel'],
      message: 'Reorder level must be greater than or equal to minimum stock level.',
    });
  }
}

export const createMaterialSchema = z
  .object({
    ...materialBaseFields,
    status: z.enum(MATERIAL_STATUSES).optional(),
  })
  .strict()
  .superRefine(validateThresholds);

export const updateMaterialSchema = z
  .object(materialBaseFields)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  })
  .superRefine(validateThresholds);

export const updateMaterialStatusSchema = z
  .object({
    status: z.enum(MATERIAL_STATUSES, {
      errorMap: () => ({ message: `Status must be one of: ${MATERIAL_STATUSES.join(', ')}.` }),
    }),
  })
  .strict();

export const materialIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid material ID format.'),
});

export const SORTABLE_MATERIAL_FIELDS = Object.freeze([
  'materialName',
  'materialCode',
  'category',
  'unitOfMeasurement',
  'status',
  'createdAt',
  'updatedAt',
]);

export const listMaterialsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  category: z.enum(MATERIAL_CATEGORIES).optional(),
  status: z.enum(MATERIAL_STATUSES).optional(),
  supplierId: z.string().regex(OBJECT_ID_REGEX, 'Invalid supplier filter ID.').optional(),
  sortBy: z.enum(SORTABLE_MATERIAL_FIELDS).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
