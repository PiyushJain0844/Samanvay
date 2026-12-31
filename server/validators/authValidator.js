import { z } from 'zod';
import { USER_ROLE_VALUES, DEPARTMENT_VALUES } from '../config/roles.js';

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(128, 'Password cannot exceed 128 characters.')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
  .regex(/[0-9]/, 'Password must include at least one number.')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.');

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Please provide a valid email address.'),
    password: z.string().min(1, 'Password is required.').max(128, 'Invalid password length.'),
  })
  .strict();

export const registerSchema = z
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
    employeeId: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z0-9][A-Z0-9_-]{1,29}$/,
        'Employee ID must be 2-30 characters (uppercase letters, numbers, hyphens, underscores).'
      )
      .optional(),
    phoneNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9\s()-]{7,20}$/, 'Please provide a valid phone number.')
      .optional(),
    role: z.enum(USER_ROLE_VALUES, {
      errorMap: () => ({ message: `Role must be one of: ${USER_ROLE_VALUES.join(', ')}.` }),
    }),
    department: z
      .enum(DEPARTMENT_VALUES, {
        errorMap: () => ({
          message: `Department must be one of: ${DEPARTMENT_VALUES.join(', ')}.`,
        }),
      })
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(128),
    newPassword: strongPasswordSchema,
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from your current password.',
  });
