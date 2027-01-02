import mongoose from 'mongoose';
import { AppError } from './AppError.js';

/**
 * Canonical MongoDB collection names aligned with docs/DATABASE_DESIGN.md.
 * Models will be implemented in their respective development prompts.
 */
export const COLLECTION_NAMES = Object.freeze({
  USERS: 'users',
  REFRESH_TOKENS: 'refreshTokens',
  SUPPLIERS: 'suppliers',
  MATERIALS: 'materials',
  PURCHASE_ORDERS: 'purchaseOrders',
  DISPATCHES: 'dispatches',
  GATE_ARRIVALS: 'gateArrivals',
  GOODS_RECEIPTS: 'goodsReceipts',
  MATERIAL_DISCREPANCIES: 'materialDiscrepancies',
  INVENTORY_BALANCES: 'inventoryBalances',
  STOCK_TRANSACTIONS: 'stockTransactions',
  STOCK_ADJUSTMENTS: 'stockAdjustments',
  PRODUCTION_REQUIREMENTS: 'productionRequirements',
  STOCK_RESERVATIONS: 'stockReservations',
  MATERIAL_SHORTAGES: 'materialShortages',
  NOTIFICATIONS: 'notifications',
  AUDIT_LOGS: 'auditLogs',
  SETTINGS: 'settings',
  COUNTERS: 'counters',
});

/**
 * Standard Mongoose schema options applied across mutable domain models.
 * Append-only collections (stockTransactions, auditLogs) override timestamps
 * to `{ createdAt: true, updatedAt: false }` and disable `versionKey`.
 */
export const baseSchemaOptions = Object.freeze({
  timestamps: true,
  strict: true,
  versionKey: 'version',
  toJSON: {
    virtuals: true,
    transform(_doc, ret) {
      delete ret.__v;
      return ret;
    },
  },
  toObject: {
    virtuals: true,
  },
});

export function isValidObjectId(value) {
  return mongoose.isValidObjectId(value);
}

export function assertValidObjectId(value, fieldName = 'id') {
  if (!isValidObjectId(value)) {
    throw AppError.badRequest(
      `Invalid identifier for field "${fieldName}".`,
      [{ field: fieldName, message: 'Must be a valid MongoDB ObjectId.' }],
      'INVALID_ID'
    );
  }
  return value;
}

/**
 * Executes a callback inside a MongoDB multi-document ACID transaction.
 * Requires a MongoDB replica set (e.g., Atlas or local --replSet rs0).
 */
export async function withTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      }
    );
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Attaches `.lean()` to real Mongoose Query instances to skip full Document
 * hydration on read-only paths while remaining transparent to unit-test stubs.
 */
export function applyLean(query) {
  return query && typeof query.lean === 'function' ? query.lean() : query;
}

/**
 * Builds an inclusive MongoDB date-range filter object for `[field]`.
 * Date-only `toDate` values (`YYYY-MM-DD`) are normalized to end-of-day UTC
 * (`23:59:59.999Z`) so records on the selected end date are included.
 */
export function buildDateRangeFilter(field, fromDate, toDate) {
  const range = {};
  if (fromDate && !Number.isNaN(Date.parse(fromDate))) {
    range.$gte = new Date(fromDate);
  }
  if (toDate && !Number.isNaN(Date.parse(toDate))) {
    const end = new Date(toDate);
    if (typeof toDate === 'string' && toDate.trim().length <= 10) {
      end.setUTCHours(23, 59, 59, 999);
    }
    range.$lte = end;
  }
  return Object.keys(range).length > 0 ? { [field]: range } : {};
}
