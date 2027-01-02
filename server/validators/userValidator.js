import { z } from 'zod';
import { USER_ROLE_VALUES, DEPARTMENT_VALUES } from '../config/roles.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const EMPLOYEE_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const PHONE_REGEX = /^\+?[0-9\s()-]{7,20}$/;

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password cannot exceed 128 characters.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.');

const optionalEmployeeIdSchema = z
  .union([
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        EMPLOYEE_ID_REGEX,
        'Employee ID must be 2-30 characters (uppercase letters, numbers, hyphens, underscores).'
      ),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((v) => (v === '' || v === null ? undefined : v));

const optionalPhoneSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(PHONE_REGEX, 'Please provide a valid phone number (7-15 digits).')
      .refine((v) => {
        const digits = v.replace(/\D/g, '');
        return digits.length >= 7 && digits.length <= 15;
      }, 'Phone number must contain 7 to 15 digits.'),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((v) => (v === '' || v === null ? undefined : v));

const optionalDepartmentSchema = z
  .union([
    z.enum(DEPARTMENT_VALUES, {
      errorMap: () => ({
        message: `Department must be one of: ${DEPARTMENT_VALUES.join(', ')}.`,
      }),
    }),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((v) => (v === '' || v === null ? undefined : v));

export const createUserSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters long.')
      .max(100, 'Full name cannot exceed 100 characters.'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address.')
      .max(254, 'Email address cannot exceed 254 characters.'),
    password: strongPasswordSchema,
    employeeId: optionalEmployeeIdSchema,
    phoneNumber: optionalPhoneSchema,
    role: z.enum(USER_ROLE_VALUES, {
      errorMap: () => ({ message: `Role must be one of: ${USER_ROLE_VALUES.join(', ')}.` }),
    }),
    department: optionalDepartmentSchema,
    isActive: z.boolean().optional(),
    mustChangePassword: z.boolean().optional(),
  })
  .strict();

export const updateUserSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters long.')
      .max(100, 'Full name cannot exceed 100 characters.')
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address.')
      .max(254, 'Email address cannot exceed 254 characters.')
      .optional(),
    employeeId: optionalEmployeeIdSchema,
    phoneNumber: optionalPhoneSchema,
    role: z
      .enum(USER_ROLE_VALUES, {
        errorMap: () => ({ message: `Role must be one of: ${USER_ROLE_VALUES.join(', ')}.` }),
      })
      .optional(),
    department: optionalDepartmentSchema,
    mustChangePassword: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable user field must be provided.',
  });

export const updateUserStatusSchema = z
  .object({
    isActive: z.boolean({ required_error: 'Account status (isActive) is required.' }),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const userIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid user ID format.'),
});

export const SORTABLE_USER_FIELDS = Object.freeze([
  'fullName',
  'email',
  'role',
  'department',
  'isActive',
  'lastLoginAt',
  'createdAt',
]);

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  role: z.enum(USER_ROLE_VALUES).optional(),
  department: z.enum(DEPARTMENT_VALUES).optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  sortBy: z.enum(SORTABLE_USER_FIELDS).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
