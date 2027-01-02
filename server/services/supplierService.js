import { Supplier } from '../models/Supplier.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId, applyLean } from '../utils/dbHelpers.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeSupplier(supplier, { includeCommercial = true } = {}) {
  if (!supplier) return null;
  const src = typeof supplier.toObject === 'function' ? supplier.toObject() : supplier;

  const base = {
    id: src.id ?? String(src._id),
    supplierCode: src.supplierCode,
    companyName: src.companyName,
    contactPerson: src.contactPerson,
    email: src.email,
    phoneNumber: src.phoneNumber,
    alternatePhone: src.alternatePhone ?? '',
    address: src.address ?? '',
    city: src.city ?? '',
    state: src.state ?? '',
    postalCode: src.postalCode ?? '',
    country: src.country ?? 'India',
    supplierCategory: src.supplierCategory,
    materialCategories: Array.isArray(src.materialCategories) ? src.materialCategories : [],
    status: src.status,
    notes: src.notes ?? '',
    createdBy: src.createdBy ?? null,
    updatedBy: src.updatedBy ?? null,
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };

  if (includeCommercial) {
    base.taxIdentificationNumber = src.taxIdentificationNumber ?? '';
    base.paymentTerms = src.paymentTerms ?? '';
  }

  return base;
}

async function ensureUniqueFields({ supplierCode, taxIdentificationNumber, excludeId } = {}) {
  if (supplierCode) {
    const query = { supplierCode };
    if (excludeId) query._id = { $ne: excludeId };
    const existing = await Supplier.findOne(query);
    if (existing) {
      throw AppError.conflict(
        'A supplier with this supplier code already exists.',
        [{ field: 'supplierCode', message: 'Supplier code must be unique.' }],
        'DUPLICATE_SUPPLIER_CODE'
      );
    }
  }

  if (taxIdentificationNumber) {
    const query = { taxIdentificationNumber };
    if (excludeId) query._id = { $ne: excludeId };
    const existingTax = await Supplier.findOne(query);
    if (existingTax) {
      throw AppError.conflict(
        'A supplier with this tax identification number already exists.',
        [{ field: 'taxIdentificationNumber', message: 'Tax ID must be unique.' }],
        'DUPLICATE_TAX_ID'
      );
    }
  }
}

export async function createSupplier(payload, actorId) {
  await ensureUniqueFields({
    supplierCode: payload.supplierCode,
    taxIdentificationNumber: payload.taxIdentificationNumber,
  });

  const supplier = await Supplier.create({
    ...payload,
    status: payload.status ?? 'active',
    createdBy: actorId,
    updatedBy: actorId,
  });

  const serialized = serializeSupplier(supplier, { includeCommercial: true });
  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'suppliers',
    action: 'SUPPLIER_CREATED',
    actor: { id: actorId },
    entityType: 'Supplier',
    entityId: supplier._id,
    entityReference: supplier.supplierCode,
    newValues: serialized,
    description: `Supplier ${supplier.supplierCode} (${supplier.companyName}) created.`,
  });

  return serialized;
}

export async function listSuppliers(query = {}, { includeCommercial = true } = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    status,
    supplierCategory,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (status) filter.status = status;
  if (supplierCategory) filter.supplierCategory = supplierCategory;

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { companyName: rx },
      { supplierCode: rx },
      { contactPerson: rx },
      { email: rx },
      { phoneNumber: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

  const [items, total] = await Promise.all([
    applyLean(Supplier.find(filter).sort(sort).skip(skip).limit(limit)),
    Supplier.countDocuments(filter),
  ]);

  return {
    suppliers: items.map((item) => serializeSupplier(item, { includeCommercial })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getSupplierById(id, { includeCommercial = true } = {}) {
  assertValidObjectId(id, 'id');
  const supplier = await Supplier.findById(id);
  if (!supplier) {
    throw AppError.notFound('Supplier not found.');
  }
  return serializeSupplier(supplier, { includeCommercial });
}

export async function updateSupplier(id, payload, actorId) {
  assertValidObjectId(id, 'id');

  const supplier = await Supplier.findById(id);
  if (!supplier) {
    throw AppError.notFound('Supplier not found.');
  }

  await ensureUniqueFields({
    supplierCode:
      payload.supplierCode && payload.supplierCode !== supplier.supplierCode
        ? payload.supplierCode
        : undefined,
    taxIdentificationNumber:
      payload.taxIdentificationNumber &&
      payload.taxIdentificationNumber !== supplier.taxIdentificationNumber
        ? payload.taxIdentificationNumber
        : undefined,
    excludeId: supplier._id,
  });

  const previousValues = Object.fromEntries(
    Object.keys(payload).map((key) => [key, supplier[key]])
  );
  Object.assign(supplier, payload);
  supplier.updatedBy = actorId;
  await supplier.save();

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'suppliers',
    action: 'SUPPLIER_UPDATED',
    actor: { id: actorId },
    entityType: 'Supplier',
    entityId: supplier._id,
    entityReference: supplier.supplierCode,
    previousValues,
    newValues: payload,
    description: `Supplier ${supplier.supplierCode} (${supplier.companyName}) profile updated.`,
  });

  return serializeSupplier(supplier, { includeCommercial: true });
}

export async function updateSupplierStatus(id, status, actorId) {
  assertValidObjectId(id, 'id');

  const supplier = await Supplier.findById(id);
  if (!supplier) {
    throw AppError.notFound('Supplier not found.');
  }

  const prevStatus = supplier.status;
  supplier.status = status;
  supplier.updatedBy = actorId;
  await supplier.save();

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'suppliers',
    action: 'SUPPLIER_STATUS_CHANGED',
    actor: { id: actorId },
    entityType: 'Supplier',
    entityId: supplier._id,
    entityReference: supplier.supplierCode,
    previousValues: { status: prevStatus },
    newValues: { status },
    description: `Supplier ${supplier.supplierCode} status changed from "${prevStatus}" to "${status}".`,
  });

  return serializeSupplier(supplier, { includeCommercial: true });
}

/**
 * Reusable guard for Purchase Order creation (Business Rule 3).
 * Ensures inactive suppliers cannot be selected for new purchase orders.
 */
export async function assertSupplierActiveForPurchaseOrder(supplierId) {
  assertValidObjectId(supplierId, 'supplierId');
  const supplier = await Supplier.findById(supplierId);
  if (!supplier) {
    throw AppError.notFound('Selected supplier does not exist.');
  }
  if (supplier.status !== 'active') {
    throw AppError.unprocessable(
      'Inactive suppliers cannot be selected for new purchase orders.',
      [{ field: 'supplierId', message: 'Supplier is currently inactive.' }],
      'SUPPLIER_INACTIVE'
    );
  }
  return supplier;
}
