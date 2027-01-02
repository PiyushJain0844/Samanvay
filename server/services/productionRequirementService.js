import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { Material } from '../models/Material.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeRequirement(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: src.id ?? String(src._id),
    requirementNumber: src.requirementNumber,
    productionOrderNumber: src.productionOrderNumber,
    productName: src.productName,
    productionLine: src.productionLine || '',
    plannedStartDate: src.plannedStartDate,
    plannedEndDate: src.plannedEndDate,
    plannedProductionQuantity: src.plannedProductionQuantity,
    status: src.status,
    priority: src.priority,
    createdBy: src.createdBy ? String(src.createdBy) : null,
    assignedManager: src.assignedManager ? String(src.assignedManager) : null,
    submittedAt: src.submittedAt ?? null,
    approvedAt: src.approvedAt ?? null,
    materialRequirements: (src.materialRequirements || []).map((item) => ({
      id: item._id ? String(item._id) : undefined,
      material: item.material ? String(item.material._id ?? item.material) : null,
      materialCodeSnapshot: item.materialCodeSnapshot,
      materialNameSnapshot: item.materialNameSnapshot,
      requiredQuantity: item.requiredQuantity,
      unitOfMeasurement: item.unitOfMeasurement,
      reservedQuantity: item.reservedQuantity ?? 0,
      consumedQuantity: item.consumedQuantity ?? 0,
      shortageQuantity: item.shortageQuantity ?? 0,
      remarks: item.remarks || '',
    })),
    notes: src.notes || '',
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

async function resolveMaterialSnapshots(inputItems) {
  const materialIds = inputItems.map((i) => i.material);
  const materials = await Material.find({ _id: { $in: materialIds } });
  const matMap = new Map(materials.map((m) => [String(m._id), m]));

  return inputItems.map((item, idx) => {
    const mat = matMap.get(String(item.material));
    if (!mat) {
      throw AppError.unprocessable(
        `Material at row #${idx + 1} was not found.`,
        [{ field: `materialRequirements.${idx}.material`, message: 'Invalid material reference.' }],
        'INVALID_MATERIAL'
      );
    }
    if (mat.status !== 'active') {
      throw AppError.unprocessable(
        `Material ${mat.materialCode} is inactive and cannot be added to a production requirement.`,
        [{ field: `materialRequirements.${idx}.material`, message: 'Material must be active.' }],
        'INACTIVE_MATERIAL'
      );
    }
    return {
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      requiredQuantity: item.requiredQuantity,
      unitOfMeasurement: mat.unitOfMeasurement,
      reservedQuantity: 0,
      consumedQuantity: 0,
      shortageQuantity: 0,
      remarks: item.remarks || '',
    };
  });
}

export async function createRequirement(payload, actor) {
  const existing = await ProductionRequirement.findOne({
    requirementNumber: payload.requirementNumber,
  });
  if (existing) {
    throw AppError.conflict(
      'A production requirement with this number already exists.',
      [{ field: 'requirementNumber', message: 'Requirement number must be unique.' }],
      'DUPLICATE_REQUIREMENT_NUMBER'
    );
  }

  const resolvedItems = await resolveMaterialSnapshots(payload.materialRequirements);
  const now = new Date();

  const created = await ProductionRequirement.create({
    requirementNumber: payload.requirementNumber,
    productionOrderNumber: payload.productionOrderNumber,
    productName: payload.productName,
    productionLine: payload.productionLine ?? '',
    plannedStartDate: payload.plannedStartDate,
    plannedEndDate: payload.plannedEndDate,
    plannedProductionQuantity: payload.plannedProductionQuantity,
    status: 'draft',
    priority: payload.priority ?? 'medium',
    createdBy: actor.id,
    updatedBy: actor.id,
    assignedManager: payload.assignedManager ?? actor.id,
    materialRequirements: resolvedItems,
    notes: payload.notes ?? '',
    history: [
      {
        action: 'REQUIREMENT_CREATED',
        previousStatus: null,
        newStatus: 'draft',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.notes || 'Production requirement drafted.',
        timestamp: now,
      },
    ],
  });

  await safeRecordAuditLog({
    eventType: 'production',
    module: 'production',
    action: 'PRODUCTION_REQUIREMENT_CREATED',
    actor,
    entityType: 'ProductionRequirement',
    entityId: created._id,
    entityReference: created.requirementNumber,
    newValues: {
      requirementNumber: created.requirementNumber,
      productName: created.productName,
      plannedProductionQuantity: created.plannedProductionQuantity,
      priority: created.priority,
      status: created.status,
    },
    description: `Production requirement ${created.requirementNumber} (${created.productName}) created.`,
  });

  return serializeRequirement(created);
}

export async function listRequirements(query = {}) {
  const { page = 1, limit = 20, search, status, priority, fromDate, toDate } = query;
  const filter = {};
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (fromDate || toDate) {
    filter.plannedStartDate = {};
    if (fromDate) filter.plannedStartDate.$gte = new Date(fromDate);
    if (toDate) filter.plannedStartDate.$lte = new Date(toDate);
  }
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { requirementNumber: rx },
      { productionOrderNumber: rx },
      { productName: rx },
      { productionLine: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ProductionRequirement.find(filter).sort({ plannedStartDate: -1 }).skip(skip).limit(limit),
    ProductionRequirement.countDocuments(filter),
  ]);

  return {
    requirements: items.map(serializeRequirement),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getRequirementById(id) {
  assertValidObjectId(id, 'id');
  const doc = await ProductionRequirement.findById(id);
  if (!doc) throw AppError.notFound('Production requirement not found.');
  return serializeRequirement(doc);
}

export async function updateRequirement(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const doc = await ProductionRequirement.findById(id);
  if (!doc) throw AppError.notFound('Production requirement not found.');

  if (['completed', 'cancelled'].includes(doc.status)) {
    throw AppError.unprocessable(
      `Production requirement in status "${doc.status}" cannot be modified.`,
      [],
      'REQUIREMENT_LOCKED'
    );
  }

  // After approval, material list and planned qty are locked to keep readiness & reservations auditable
  const isApprovedOrLater = doc.status !== 'draft';
  if (
    isApprovedOrLater &&
    (payload.materialRequirements !== undefined ||
      payload.plannedProductionQuantity !== undefined ||
      payload.productName !== undefined)
  ) {
    throw AppError.unprocessable(
      `Materials, product, and planned quantity cannot be edited when requirement is in status "${doc.status}".`,
      [],
      'REQUIREMENT_LOCKED'
    );
  }

  if (payload.materialRequirements) {
    doc.materialRequirements = await resolveMaterialSnapshots(payload.materialRequirements);
  }
  if (payload.productName !== undefined) doc.productName = payload.productName;
  if (payload.productionLine !== undefined) doc.productionLine = payload.productionLine;
  if (payload.plannedStartDate !== undefined) doc.plannedStartDate = payload.plannedStartDate;
  if (payload.plannedEndDate !== undefined) doc.plannedEndDate = payload.plannedEndDate;
  if (doc.plannedEndDate < doc.plannedStartDate) {
    throw AppError.unprocessable(
      'Planned end date cannot be earlier than planned start date.',
      [],
      'INVALID_DATE_RANGE'
    );
  }
  if (payload.plannedProductionQuantity !== undefined) {
    doc.plannedProductionQuantity = payload.plannedProductionQuantity;
  }
  if (payload.priority !== undefined) doc.priority = payload.priority;
  if (payload.assignedManager !== undefined) doc.assignedManager = payload.assignedManager;
  if (payload.notes !== undefined) doc.notes = payload.notes;

  const now = new Date();
  doc.updatedBy = actor.id;
  if (!Array.isArray(doc.history)) doc.history = [];
  doc.history.push({
    action: 'REQUIREMENT_UPDATED',
    previousStatus: doc.status,
    newStatus: doc.status,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.comment || payload.notes || 'Production requirement updated.',
    timestamp: now,
  });

  await doc.save();
  return serializeRequirement(doc);
}

export async function submitRequirement(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const existing = await ProductionRequirement.findById(id);
  if (!existing) throw AppError.notFound('Production requirement not found.');

  if (existing.status !== 'draft') {
    throw AppError.unprocessable(
      `Only draft requirements can be submitted (current: "${existing.status}").`,
      [],
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const updated = await ProductionRequirement.findOneAndUpdate(
    { _id: id, status: 'draft' },
    {
      $set: {
        status: 'submitted',
        submittedAt: now,
        submittedBy: actor.id,
        updatedBy: actor.id,
      },
      $push: {
        history: {
          action: 'REQUIREMENT_SUBMITTED',
          previousStatus: 'draft',
          newStatus: 'submitted',
          performedBy: actor.id,
          actorName: actor.fullName || '',
          actorRole: actor.role || '',
          reason: payload?.comment || 'Submitted for plant manager approval.',
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw AppError.conflict('Requirement was modified concurrently.', [], 'CONCURRENT_UPDATE');
  }

  await safeRecordAuditLog({
    eventType: 'production',
    module: 'production',
    action: 'PRODUCTION_REQUIREMENT_SUBMITTED',
    actor,
    entityType: 'ProductionRequirement',
    entityId: updated._id,
    entityReference: updated.requirementNumber,
    previousValues: { status: 'draft' },
    newValues: { status: 'submitted', submittedAt: now },
    description: `Production requirement ${updated.requirementNumber} submitted for approval.`,
  });

  return serializeRequirement(updated);
}

export async function approveRequirement(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const existing = await ProductionRequirement.findById(id);
  if (!existing) throw AppError.notFound('Production requirement not found.');

  if (existing.status !== 'submitted') {
    throw AppError.unprocessable(
      `Only submitted requirements can be approved (current: "${existing.status}").`,
      [],
      'INVALID_STATUS_TRANSITION'
    );
  }

  const now = new Date();
  const updated = await ProductionRequirement.findOneAndUpdate(
    { _id: id, status: 'submitted' },
    {
      $set: {
        status: 'approved',
        approvedAt: now,
        approvedBy: actor.id,
        updatedBy: actor.id,
      },
      $push: {
        history: {
          action: 'REQUIREMENT_APPROVED',
          previousStatus: 'submitted',
          newStatus: 'approved',
          performedBy: actor.id,
          actorName: actor.fullName || '',
          actorRole: actor.role || '',
          reason: payload?.comment || 'Approved for production readiness evaluation.',
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw AppError.conflict('Requirement was modified concurrently.', [], 'CONCURRENT_UPDATE');
  }

  await safeRecordAuditLog({
    eventType: 'production',
    module: 'production',
    action: 'PRODUCTION_REQUIREMENT_APPROVED',
    actor,
    entityType: 'ProductionRequirement',
    entityId: updated._id,
    entityReference: updated.requirementNumber,
    previousValues: { status: 'submitted' },
    newValues: { status: 'approved', approvedAt: now },
    description: `Production requirement ${updated.requirementNumber} approved.`,
  });

  return serializeRequirement(updated);
}

export async function getRequirementHistory(id) {
  assertValidObjectId(id, 'id');
  const doc = await ProductionRequirement.findById(id).select(
    'requirementNumber status history'
  );
  if (!doc) throw AppError.notFound('Production requirement not found.');

  return {
    requirementId: String(doc._id),
    requirementNumber: doc.requirementNumber,
    status: doc.status,
    history: [...(doc.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}
