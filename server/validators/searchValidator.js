import { z } from 'zod';

export const SEARCH_CATEGORIES = Object.freeze([
  'all',
  'suppliers',
  'materials',
  'purchase_orders',
  'dispatches',
  'gate_arrivals',
  'goods_receipts',
  'inventory',
  'production_requirements',
  'shortages',
  'users',
]);

export const globalSearchQuerySchema = z.object({
  q: z
    .string({ required_error: 'Search query is required.' })
    .trim()
    .min(1, 'Search query must not be empty.')
    .max(100, 'Search query cannot exceed 100 characters.'),
  category: z.enum(SEARCH_CATEGORIES).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(25).default(5),
});
