import { z } from 'zod';
import { AUDIT_EVENT_TYPES, AUDIT_MODULES } from '../models/AuditLog.js';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const SORTABLE_AUDIT_FIELDS = Object.freeze([
  'timestamp',
  'module',
  'action',
  'eventType',
  'entityReference',
]);

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  module: z.enum(AUDIT_MODULES).optional(),
  eventType: z.enum(AUDIT_EVENT_TYPES).optional(),
  action: z.string().trim().toUpperCase().max(80).optional(),
  performedBy: z.string().regex(OBJECT_ID_REGEX, 'Invalid user filter ID.').optional(),
  entityType: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
  fromDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid fromDate.')
    .optional(),
  toDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid toDate.')
    .optional(),
  sortBy: z.enum(SORTABLE_AUDIT_FIELDS).default('timestamp'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const auditLogIdParamSchema = z.object({
  id: z.string().regex(OBJECT_ID_REGEX, 'Invalid audit log ID format.'),
});
