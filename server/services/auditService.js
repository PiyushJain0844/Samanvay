import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { getRequestAuditMeta } from '../middleware/auditMiddleware.js';

const SENSITIVE_KEY_PATTERN =
  /password|passhash|token|jwt|secret|cookie|authorization|creditcard|cvv|otp|pin/i;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canQueryDb(Model, methodName) {
  return (
    mongoose.connection?.readyState === 1 ||
    typeof Model?.[methodName]?.getMockImplementation === 'function' ||
    Boolean(Model?.[methodName]?.mock)
  );
}

/**
 * Recursively strips authentication secrets, passwords, tokens, and excessive nesting
 * before persisting or returning previous/new value snapshots.
 */
export function sanitizeAuditValue(value, depth = 0) {
  if (value === undefined || value === null) return null;
  if (depth > 4) return '[TRUNCATED]';

  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return String(value);

  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1));
  }

  const raw = typeof value.toObject === 'function' ? value.toObject() : value;
  const cleaned = {};

  for (const [key, val] of Object.entries(raw)) {
    if (key === '__v' || key === 'passwordHash') continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    if (typeof val === 'function') continue;

    if (key === '_id' && !cleaned.id) {
      cleaned.id = String(val);
      continue;
    }

    cleaned[key] = sanitizeAuditValue(val, depth + 1);
  }

  return cleaned;
}

export function serializeAuditLog(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: src.id ?? String(src._id),
    eventType: src.eventType,
    module: src.module,
    action: src.action,
    performedBy: src.performedBy ? String(src.performedBy._id ?? src.performedBy) : null,
    userRole: src.userRole || 'anonymous',
    actorName: src.actorName || '',
    actorEmail: src.actorEmail || '',
    entityType: src.entityType,
    entityId: src.entityId ? String(src.entityId) : null,
    entityReference: src.entityReference || '',
    previousValues: sanitizeAuditValue(src.previousValues),
    newValues: sanitizeAuditValue(src.newValues),
    description: src.description,
    ipAddress: src.ipAddress ?? null,
    userAgent: src.userAgent ?? null,
    requestId: src.requestId ?? null,
    timestamp: src.timestamp ?? src.createdAt ?? null,
    createdAt: src.createdAt ?? null,
  };
}

/**
 * Records a persistent, sanitized AuditLog document.
 * When `session` is provided (ACID transactions), executes inside the transaction.
 */
export async function recordAuditLog(
  {
    eventType,
    module,
    action,
    actor = null,
    entityType,
    entityId = null,
    entityReference = '',
    previousValues = null,
    newValues = null,
    description,
    ipAddress,
    userAgent,
    requestId,
    timestamp = new Date(),
  },
  options = {}
) {
  if (!canQueryDb(AuditLog, 'create')) return null;

  const reqMeta = getRequestAuditMeta();
  const payload = {
    eventType,
    module,
    action: String(action || '').toUpperCase(),
    performedBy: actor?.id ?? actor?._id ?? actor?.userId ?? null,
    userRole: actor?.role || reqMeta.actorRole || 'anonymous',
    actorName: actor?.fullName || '',
    actorEmail: actor?.email || '',
    entityType,
    entityId: entityId ? String(entityId) : null,
    entityReference: entityReference ? String(entityReference) : '',
    previousValues: sanitizeAuditValue(previousValues),
    newValues: sanitizeAuditValue(newValues),
    description,
    ipAddress: ipAddress !== undefined ? ipAddress : (reqMeta.ipAddress ?? null),
    userAgent: userAgent !== undefined ? userAgent : (reqMeta.userAgent ?? null),
    requestId: requestId !== undefined ? requestId : (reqMeta.requestId ?? null),
    timestamp,
  };

  if (options.session) {
    const res = await AuditLog.create([payload], { session: options.session });
    const created = Array.isArray(res) ? res[0] : res;
    return serializeAuditLog(created);
  }

  const created = await AuditLog.create(payload);
  return serializeAuditLog(created);
}

/**
 * Non-blocking audit recorder for non-transactional operational writes so audit failures
 * never leave completed domain updates in an inconsistent error state.
 */
export async function safeRecordAuditLog(entry, options = {}) {
  try {
    return await recordAuditLog(entry, options);
  } catch (err) {
    // Log sanitized operational notice without blocking caller or leaking payload secrets
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[AUDIT_RECORD_ERROR] action=${entry?.action} module=${entry?.module}: ${err?.message}`);
    }
    return null;
  }
}

export async function listAuditLogs(query = {}) {
  const {
    page = 1,
    limit = 25,
    module,
    eventType,
    action,
    performedBy,
    entityType,
    search,
    fromDate,
    toDate,
    sortBy = 'timestamp',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (module) filter.module = module;
  if (eventType) filter.eventType = eventType;
  if (action) filter.action = action.toUpperCase();
  if (performedBy) filter.performedBy = performedBy;
  if (entityType) filter.entityType = entityType;

  if (fromDate || toDate) {
    filter.timestamp = {};
    if (fromDate) filter.timestamp.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      if (toDate.length <= 10) end.setUTCHours(23, 59, 59, 999);
      filter.timestamp.$lte = end;
    }
  }

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { entityReference: rx },
      { description: rx },
      { action: rx },
      { actorName: rx },
      { actorEmail: rx },
      { entityId: rx },
    ];
  }

  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort(sort).skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    auditLogs: (items || []).map(serializeAuditLog),
    pagination: {
      page,
      limit,
      total: total || 0,
      totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
    },
  };
}

export async function getAuditLogById(id) {
  assertValidObjectId(id, 'id');
  const log = await AuditLog.findById(id);
  if (!log) {
    throw AppError.notFound('Audit log record not found.');
  }
  return serializeAuditLog(log);
}
