import { Material } from '../models/Material.js';
import { Supplier } from '../models/Supplier.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeSupplierRef(ref) {
  if (!ref) return null;
  if (typeof ref === 'object' && ref.companyName) {
    return {
      id: ref.id ?? String(ref._id),
      supplierCode: ref.supplierCode,
      companyName: ref.companyName,
      status: ref.status,
    };
  }
  return { id: String(ref) };
}

export function serializeMaterial(material, { includePricing = true } = {}) {
  if (!material) return null;
  const src = typeof material.toObject === 'function' ? material.toObject() : material;

  const base = {
    id: src.id ?? String(src._id),
    materialCode: src.materialCode,
    materialName: src.materialName,
    description: src.description ?? '',
    category: src.category,
    subCategory: src.subCategory ?? '',
    unitOfMeasurement: src.unitOfMeasurement,
    specifications: Array.isArray(src.specifications) ? src.specifications : [],
    minimumStockLevel: src.minimumStockLevel ?? 0,
    reorderLevel: src.reorderLevel ?? 0,
    preferredSupplier: serializeSupplierRef(src.preferredSupplier),
    alternativeSuppliers: Array.isArray(src.alternativeSuppliers)
      ? src.alternativeSuppliers.map(serializeSupplierRef).filter(Boolean)
      : [],
    status: src.status,
    createdBy: src.createdBy ?? null,
    updatedBy: src.updatedBy ?? null,
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };

  if (includePricing && src.standardUnitPrice !== undefined && src.standardUnitPrice !== null) {
    base.standardUnitPrice = src.standardUnitPrice;
  } else if (includePricing) {
    base.standardUnitPrice = null;
  }

  return base;
}

async function validateSupplierReferences({ preferredSupplier, alternativeSuppliers }) {
  const uniqueAltIds = Array.isArray(alternativeSuppliers)
    ? [...new Set(alternativeSuppliers.map(String))]
    : [];

  const filteredAltIds = preferredSupplier
    ? uniqueAltIds.filter((id) => id !== String(preferredSupplier))
    : uniqueAltIds;

  const allIds = [
    ...(preferredSupplier ? [String(preferredSupplier)] : []),
    ...filteredAltIds,
  ];

  if (allIds.length > 0) {
    const existingCount = await Supplier.countDocuments({ _id: { $in: allIds } });
    if (existingCount !== allIds.length) {
      throw AppError.badRequest(
        'One or more referenced suppliers do not exist.',
        [{ field: 'preferredSupplier', message: 'Supplier reference must point to an existing supplier.' }],
        'INVALID_SUPPLIER_REFERENCE'
      );
    }
  }

  return {
    preferredSupplier: preferredSupplier || null,
    alternativeSuppliers: filteredAltIds,
  };
}

async function ensureUniqueMaterialCode(materialCode, excludeId) {
  if (!materialCode) return;
  const query = { materialCode };
  if (excludeId) query._id = { $ne: excludeId };
  const existing = await Material.findOne(query);
  if (existing) {
    throw AppError.conflict(
      'A material with this material code already exists.',
      [{ field: 'materialCode', message: 'Material code must be unique.' }],
      'DUPLICATE_MATERIAL_CODE'
    );
  }
}

export async function createMaterial(payload, actorId) {
  await ensureUniqueMaterialCode(payload.materialCode);
  const refs = await validateSupplierReferences({
    preferredSupplier: payload.preferredSupplier,
    alternativeSuppliers: payload.alternativeSuppliers,
  });

  const material = await Material.create({
    ...payload,
    preferredSupplier: refs.preferredSupplier,
    alternativeSuppliers: refs.alternativeSuppliers,
    minimumStockLevel: payload.minimumStockLevel ?? 0,
    reorderLevel: payload.reorderLevel ?? 0,
    status: payload.status ?? 'active',
    createdBy: actorId,
    updatedBy: actorId,
  });

  const serialized = serializeMaterial(material, { includePricing: true });
  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'materials',
    action: 'MATERIAL_CREATED',
    actor: { id: actorId },
    entityType: 'Material',
    entityId: material._id,
    entityReference: material.materialCode,
    newValues: serialized,
    description: `Material ${material.materialCode} (${material.materialName}) created.`,
  });

  return serialized;
}

export async function listMaterials(query = {}, { includePricing = true } = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    category,
    status,
    supplierId,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (category) filter.category = category;
  if (status) filter.status = status;

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ materialCode: rx }, { materialName: rx }, { subCategory: rx }];
  }

  if (supplierId) {
    const supplierCond = [
      { preferredSupplier: supplierId },
      { alternativeSuppliers: supplierId },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: supplierCond }];
      delete filter.$or;
    } else {
      filter.$or = supplierCond;
    }
  }

  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

  const [items, total] = await Promise.all([
    Material.find(filter)
      .populate('preferredSupplier', 'supplierCode companyName status')
      .populate('alternativeSuppliers', 'supplierCode companyName status')
      .sort(sort)
      .skip(skip)
      .limit(limit),
    Material.countDocuments(filter),
  ]);

  return {
    materials: items.map((item) => serializeMaterial(item, { includePricing })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getMaterialById(id, { includePricing = true } = {}) {
  assertValidObjectId(id, 'id');
  const material = await Material.findById(id)
    .populate('preferredSupplier', 'supplierCode companyName status')
    .populate('alternativeSuppliers', 'supplierCode companyName status');

  if (!material) {
    throw AppError.notFound('Material not found.');
  }

  return serializeMaterial(material, { includePricing });
}

export async function updateMaterial(id, payload, actorId) {
  assertValidObjectId(id, 'id');
  const material = await Material.findById(id);
  if (!material) {
    throw AppError.notFound('Material not found.');
  }

  if (payload.materialCode && payload.materialCode !== material.materialCode) {
    await ensureUniqueMaterialCode(payload.materialCode, material._id);
  }

  const nextMin = payload.minimumStockLevel ?? material.minimumStockLevel ?? 0;
  const nextReorder = payload.reorderLevel ?? material.reorderLevel ?? 0;
  if (nextReorder > 0 && nextMin > nextReorder) {
    throw AppError.badRequest(
      'Reorder level must be greater than or equal to minimum stock level.',
      [{ field: 'reorderLevel', message: 'Reorder level must be >= minimum stock level.' }],
      'VALIDATION_ERROR'
    );
  }

  const updateData = { ...payload };
  if ('preferredSupplier' in payload || 'alternativeSuppliers' in payload) {
    const refs = await validateSupplierReferences({
      preferredSupplier:
        'preferredSupplier' in payload ? payload.preferredSupplier : material.preferredSupplier,
      alternativeSuppliers:
        'alternativeSuppliers' in payload
          ? payload.alternativeSuppliers
          : material.alternativeSuppliers,
    });
    updateData.preferredSupplier = refs.preferredSupplier;
    updateData.alternativeSuppliers = refs.alternativeSuppliers;
  }

  const previousValues = Object.fromEntries(
    Object.keys(updateData).map((key) => [key, material[key]])
  );
  Object.assign(material, updateData);
  material.updatedBy = actorId;
  await material.save();

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'materials',
    action: 'MATERIAL_UPDATED',
    actor: { id: actorId },
    entityType: 'Material',
    entityId: material._id,
    entityReference: material.materialCode,
    previousValues,
    newValues: updateData,
    description: `Material ${material.materialCode} (${material.materialName}) updated.`,
  });

  return serializeMaterial(material, { includePricing: true });
}

export async function updateMaterialStatus(id, status, actorId) {
  assertValidObjectId(id, 'id');
  const material = await Material.findById(id);
  if (!material) {
    throw AppError.notFound('Material not found.');
  }

  const prevStatus = material.status;
  material.status = status;
  material.updatedBy = actorId;
  await material.save();

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'materials',
    action: 'MATERIAL_STATUS_CHANGED',
    actor: { id: actorId },
    entityType: 'Material',
    entityId: material._id,
    entityReference: material.materialCode,
    previousValues: { status: prevStatus },
    newValues: { status },
    description: `Material ${material.materialCode} status changed from "${prevStatus}" to "${status}".`,
  });

  return serializeMaterial(material, { includePricing: true });
}

/**
 * Reusable guard for Purchase Order creation (Business Rule 2).
 */
export async function assertMaterialActiveForPurchaseOrder(materialId) {
  assertValidObjectId(materialId, 'materialId');
  const material = await Material.findById(materialId);
  if (!material) {
    throw AppError.notFound('Selected material does not exist.');
  }
  if (material.status !== 'active') {
    throw AppError.unprocessable(
      'Inactive materials cannot be added to new purchase orders.',
      [{ field: 'materialId', message: 'Material is currently inactive.' }],
      'MATERIAL_INACTIVE'
    );
  }
  return material;
}
