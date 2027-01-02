import {
  MaterialDiscrepancy,
  DISCREPANCY_ALLOWED_TRANSITIONS,
} from '../models/MaterialDiscrepancy.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeDiscrepancy(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: src.id ?? String(src._id),
    discrepancyNumber: src.discrepancyNumber,
    goodsReceipt: src.goodsReceipt ? String(src.goodsReceipt._id ?? src.goodsReceipt) : null,
    grnNumberSnapshot: src.grnNumberSnapshot || '',
    purchaseOrder: src.purchaseOrder ? String(src.purchaseOrder._id ?? src.purchaseOrder) : null,
    poNumberSnapshot: src.poNumberSnapshot,
    supplier: src.supplier ? String(src.supplier._id ?? src.supplier) : null,
    supplierCodeSnapshot: src.supplierCodeSnapshot,
    supplierNameSnapshot: src.supplierNameSnapshot,
    material: src.material ? String(src.material._id ?? src.material) : null,
    materialCodeSnapshot: src.materialCodeSnapshot,
    materialNameSnapshot: src.materialNameSnapshot,
    unitOfMeasurement: src.unitOfMeasurement,
    discrepancyType: src.discrepancyType,
    expectedQuantity: src.expectedQuantity,
    actualQuantity: src.actualQuantity,
    affectedQuantity: src.affectedQuantity,
    severity: src.severity,
    description: src.description,
    reportedBy: src.reportedBy ? String(src.reportedBy) : null,
    assignedTo: src.assignedTo ? String(src.assignedTo) : null,
    resolutionStatus: src.resolutionStatus,
    resolutionRemarks: src.resolutionRemarks || '',
    resolvedAt: src.resolvedAt ?? null,
    resolvedBy: src.resolvedBy ? String(src.resolvedBy) : null,
    history: [...(src.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

export async function createDiscrepancy(payload, actor) {
  const existing = await MaterialDiscrepancy.findOne({
    discrepancyNumber: payload.discrepancyNumber,
  });
  if (existing) {
    throw AppError.conflict(
      'A discrepancy with this number already exists.',
      [{ field: 'discrepancyNumber', message: 'Discrepancy number must be unique.' }],
      'DUPLICATE_DISCREPANCY_NUMBER'
    );
  }

  const grn = await GoodsReceipt.findById(payload.goodsReceipt);
  if (!grn) {
    throw AppError.notFound('Referenced goods receipt not found.');
  }

  const grnItem = (grn.items || []).find((i) => String(i.material) === String(payload.material));
  if (!grnItem) {
    throw AppError.unprocessable(
      'Referenced material does not belong to the specified goods receipt.',
      [{ field: 'material', message: 'Material not found on GRN.' }],
      'MATERIAL_GRN_MISMATCH'
    );
  }

  const now = new Date();
  const discrepancy = await MaterialDiscrepancy.create({
    discrepancyNumber: payload.discrepancyNumber,
    goodsReceipt: grn._id,
    grnNumberSnapshot: grn.grnNumber,
    purchaseOrder: grn.purchaseOrder,
    poNumberSnapshot: grn.poNumberSnapshot,
    supplier: grn.supplier,
    supplierCodeSnapshot: grn.supplierCodeSnapshot,
    supplierNameSnapshot: grn.supplierNameSnapshot,
    material: grnItem.material,
    materialCodeSnapshot: grnItem.materialCodeSnapshot,
    materialNameSnapshot: grnItem.materialNameSnapshot,
    unitOfMeasurement: grnItem.unitOfMeasurement,
    discrepancyType: payload.discrepancyType,
    expectedQuantity: payload.expectedQuantity,
    actualQuantity: payload.actualQuantity,
    affectedQuantity: payload.affectedQuantity,
    severity: payload.severity ?? 'medium',
    description: payload.description,
    reportedBy: actor.id,
    assignedTo: payload.assignedTo ?? null,
    resolutionStatus: 'open',
    history: [
      {
        action: 'DISCREPANCY_REPORTED',
        previousStatus: null,
        newStatus: 'open',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.description,
        timestamp: now,
      },
    ],
  });

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [
        USER_ROLES.PURCHASE_MANAGER,
        USER_ROLES.WAREHOUSE_STAFF,
        USER_ROLES.PLANT_MANAGER,
        USER_ROLES.ADMIN,
      ],
      extraUserIds: discrepancy.assignedTo ? [discrepancy.assignedTo] : [],
      excludeUserId: actor.id,
      title: `Quality Discrepancy: ${discrepancy.discrepancyNumber}`,
      message: `${discrepancy.materialNameSnapshot} (${discrepancy.discrepancyType.replace(/_/g, ' ')}) on ${discrepancy.grnNumberSnapshot || discrepancy.poNumberSnapshot}.`,
      notificationType: 'quality_discrepancy',
      module: 'discrepancies',
      referenceId: discrepancy._id,
      priority:
        discrepancy.severity === 'critical'
          ? 'urgent'
          : discrepancy.severity === 'high'
            ? 'high'
            : 'medium',
      eventBaseKey: `discrepancy:created:${discrepancy._id}`,
    })
  );

  await safeRecordAuditLog({
    eventType: 'warehouse',
    module: 'discrepancies',
    action: 'DISCREPANCY_CREATED',
    actor,
    entityType: 'MaterialDiscrepancy',
    entityId: discrepancy._id,
    entityReference: discrepancy.discrepancyNumber,
    newValues: {
      discrepancyNumber: discrepancy.discrepancyNumber,
      discrepancyType: discrepancy.discrepancyType,
      affectedQuantity: discrepancy.affectedQuantity,
      severity: discrepancy.severity,
      resolutionStatus: 'open',
    },
    description: `Material discrepancy ${discrepancy.discrepancyNumber} reported on ${discrepancy.grnNumberSnapshot}.`,
  });

  return serializeDiscrepancy(discrepancy);
}

export async function listDiscrepancies(query = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    resolutionStatus,
    discrepancyType,
    severity,
    supplier,
    purchaseOrder,
    goodsReceipt,
  } = query;

  const filter = {};
  if (resolutionStatus) filter.resolutionStatus = resolutionStatus;
  if (discrepancyType) filter.discrepancyType = discrepancyType;
  if (severity) filter.severity = severity;
  if (supplier) filter.supplier = supplier;
  if (purchaseOrder) filter.purchaseOrder = purchaseOrder;
  if (goodsReceipt) filter.goodsReceipt = goodsReceipt;
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { discrepancyNumber: rx },
      { grnNumberSnapshot: rx },
      { poNumberSnapshot: rx },
      { supplierNameSnapshot: rx },
      { materialCodeSnapshot: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    MaterialDiscrepancy.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    MaterialDiscrepancy.countDocuments(filter),
  ]);

  return {
    discrepancies: items.map(serializeDiscrepancy),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getDiscrepancyById(id) {
  assertValidObjectId(id, 'id');
  const discrepancy = await MaterialDiscrepancy.findById(id);
  if (!discrepancy) throw AppError.notFound('Material discrepancy not found.');
  return serializeDiscrepancy(discrepancy);
}

export async function updateDiscrepancy(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const discrepancy = await MaterialDiscrepancy.findById(id);
  if (!discrepancy) throw AppError.notFound('Material discrepancy not found.');

  if (discrepancy.resolutionStatus === 'closed') {
    throw AppError.unprocessable(
      'Closed discrepancies cannot be modified.',
      [],
      'DISCREPANCY_LOCKED'
    );
  }

  const previousStatus = discrepancy.resolutionStatus;
  if (payload.resolutionStatus && payload.resolutionStatus !== previousStatus) {
    const allowed = DISCREPANCY_ALLOWED_TRANSITIONS[previousStatus] || [];
    if (!allowed.includes(payload.resolutionStatus)) {
      throw AppError.unprocessable(
        `Invalid status transition from "${previousStatus}" to "${payload.resolutionStatus}".`,
        [],
        'INVALID_DISCREPANCY_TRANSITION'
      );
    }
    discrepancy.resolutionStatus = payload.resolutionStatus;
  }

  if (payload.severity !== undefined) discrepancy.severity = payload.severity;
  if (payload.assignedTo !== undefined) discrepancy.assignedTo = payload.assignedTo;

  const now = new Date();
  if (!Array.isArray(discrepancy.history)) discrepancy.history = [];
  discrepancy.history.push({
    action: 'DISCREPANCY_UPDATED',
    previousStatus,
    newStatus: discrepancy.resolutionStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.comment || 'Discrepancy status/metadata updated.',
    timestamp: now,
  });

  await discrepancy.save();
  return serializeDiscrepancy(discrepancy);
}

export async function resolveDiscrepancy(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const discrepancy = await MaterialDiscrepancy.findById(id);
  if (!discrepancy) throw AppError.notFound('Material discrepancy not found.');

  if (discrepancy.resolutionStatus === 'resolved' || discrepancy.resolutionStatus === 'closed') {
    throw AppError.conflict(
      'This discrepancy has already been resolved or closed.',
      [],
      'DISCREPANCY_ALREADY_RESOLVED'
    );
  }

  const previousStatus = discrepancy.resolutionStatus;
  const now = new Date();
  // Original expectedQuantity, actualQuantity, affectedQuantity, description remain untouched!
  discrepancy.resolutionStatus = 'resolved';
  discrepancy.resolutionRemarks = payload.resolutionRemarks;
  discrepancy.resolvedAt = now;
  discrepancy.resolvedBy = actor.id;

  if (!Array.isArray(discrepancy.history)) discrepancy.history = [];
  discrepancy.history.push({
    action: 'DISCREPANCY_RESOLVED',
    previousStatus,
    newStatus: 'resolved',
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.resolutionRemarks,
    timestamp: now,
  });

  await discrepancy.save();

  await safeRecordAuditLog({
    eventType: 'warehouse',
    module: 'discrepancies',
    action: 'DISCREPANCY_RESOLVED',
    actor,
    entityType: 'MaterialDiscrepancy',
    entityId: discrepancy._id,
    entityReference: discrepancy.discrepancyNumber,
    previousValues: { resolutionStatus: previousStatus },
    newValues: {
      resolutionStatus: 'resolved',
      resolutionRemarks: payload.resolutionRemarks,
      resolvedAt: now,
    },
    description: `Material discrepancy ${discrepancy.discrepancyNumber} resolved.`,
  });

  return serializeDiscrepancy(discrepancy);
}
