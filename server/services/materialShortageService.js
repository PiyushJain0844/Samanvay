import crypto from 'node:crypto';
import {
  MaterialShortage,
  ACTIVE_SHORTAGE_STATUSES,
  SHORTAGE_ALLOWED_TRANSITIONS,
} from '../models/MaterialShortage.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { User } from '../models/User.js';
import { evaluateRequirementReadiness } from './productionReadinessService.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

const EPSILON = 0.0001;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateShortageNumber() {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(2, 10);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SHG-${stamp}-${rand}`;
}

function computePriority(basePriority, plannedStartDate) {
  if (basePriority === 'urgent') return 'urgent';
  if (plannedStartDate) {
    const daysAway = (new Date(plannedStartDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysAway <= 3) return 'urgent';
    if (daysAway <= 7 && basePriority === 'medium') return 'high';
  }
  return basePriority || 'medium';
}

export function serializeShortage(doc, pipelineInfo = null) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const base = {
    id: src.id ?? String(src._id),
    shortageNumber: src.shortageNumber,
    productionRequirement: src.productionRequirement
      ? String(src.productionRequirement._id ?? src.productionRequirement)
      : null,
    requirementNumberSnapshot: src.requirementNumberSnapshot,
    material: src.material ? String(src.material._id ?? src.material) : null,
    materialCodeSnapshot: src.materialCodeSnapshot,
    materialNameSnapshot: src.materialNameSnapshot,
    unitOfMeasurement: src.unitOfMeasurement,
    requiredQuantity: src.requiredQuantity,
    availableQuantity: src.availableQuantity,
    shortageQuantity: src.shortageQuantity,
    priority: src.priority,
    shortageStatus: src.shortageStatus,
    assignedTo: src.assignedTo ? String(src.assignedTo) : null,
    targetResolutionDate: src.targetResolutionDate ?? null,
    resolutionAction: src.resolutionAction || '',
    linkedPurchaseOrder: src.linkedPurchaseOrder
      ? String(src.linkedPurchaseOrder._id ?? src.linkedPurchaseOrder)
      : null,
    linkedPoNumberSnapshot: src.linkedPoNumberSnapshot || '',
    remarks: src.remarks || '',
    resolvedAt: src.resolvedAt ?? null,
    resolvedBy: src.resolvedBy ? String(src.resolvedBy) : null,
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
  if (pipelineInfo) base.pipeline = pipelineInfo;
  return base;
}

/**
 * Synchronizes MaterialShortage records from live Production Readiness evaluation.
 * - Never creates duplicate active shortages for the same (requirement, material).
 * - Never reduces shortage quantities using POs, dispatches, or unposted GRNs.
 * - Auto-resolves strictly when actual available inventory covers required quantity.
 */
export async function syncShortagesFromReadiness(requirementId, actor) {
  const evaluation = await evaluateRequirementReadiness(requirementId);
  const now = new Date();
  const results = [];

  for (const mat of evaluation.materials || []) {
    const existingActive = await MaterialShortage.findOne({
      productionRequirement: evaluation.requirementId,
      material: mat.material,
      shortageStatus: { $in: [...ACTIVE_SHORTAGE_STATUSES] },
    });

    if (mat.shortageQuantity > EPSILON) {
      const nextPriority = computePriority(evaluation.priority, evaluation.plannedStartDate);
      if (existingActive) {
        const prevStatus = existingActive.shortageStatus;
        const shrank = mat.shortageQuantity < existingActive.shortageQuantity - EPSILON;
        existingActive.requiredQuantity = mat.remainingRequiredQuantity;
        existingActive.availableQuantity = mat.effectiveAvailableQuantity;
        existingActive.shortageQuantity = mat.shortageQuantity;
        existingActive.priority = nextPriority;
        if (shrank && prevStatus !== 'partially_resolved') {
          existingActive.shortageStatus = 'partially_resolved';
        }
        if (!Array.isArray(existingActive.history)) existingActive.history = [];
        existingActive.history.push({
          action: 'SHORTAGE_RECALCULATED',
          previousStatus: prevStatus,
          newStatus: existingActive.shortageStatus,
          performedBy: actor.id,
          actorName: actor.fullName || '',
          actorRole: actor.role || '',
          reason: `Live inventory updated shortage to ${mat.shortageQuantity} ${mat.unitOfMeasurement}.`,
          timestamp: now,
        });
        await existingActive.save();
        results.push(serializeShortage(existingActive));
      } else {
        const created = await MaterialShortage.create({
          shortageNumber: generateShortageNumber(),
          productionRequirement: evaluation.requirementId,
          requirementNumberSnapshot: evaluation.requirementNumber,
          material: mat.material,
          materialCodeSnapshot: mat.materialCodeSnapshot,
          materialNameSnapshot: mat.materialNameSnapshot,
          unitOfMeasurement: mat.unitOfMeasurement,
          requiredQuantity: mat.remainingRequiredQuantity,
          availableQuantity: mat.effectiveAvailableQuantity,
          shortageQuantity: mat.shortageQuantity,
          priority: nextPriority,
          shortageStatus: 'open',
          history: [
            {
              action: 'SHORTAGE_CREATED',
              previousStatus: null,
              newStatus: 'open',
              performedBy: actor.id,
              actorName: actor.fullName || '',
              actorRole: actor.role || '',
              reason: `Detected shortage of ${mat.shortageQuantity} ${mat.unitOfMeasurement} from readiness evaluation.`,
              timestamp: now,
            },
          ],
        });
        await safeEmitNotification(() =>
          emitNotificationsForRoles({
            roles: [
              USER_ROLES.PURCHASE_MANAGER,
              USER_ROLES.PRODUCTION_MANAGER,
              USER_ROLES.PLANT_MANAGER,
            ],
            excludeUserId: actor?.id,
            title: `Material Shortage: ${mat.materialCodeSnapshot}`,
            message: `${mat.materialNameSnapshot} is short by ${mat.shortageQuantity} ${mat.unitOfMeasurement} for ${evaluation.requirementNumber}.`,
            notificationType: 'material_shortage',
            module: 'shortages',
            referenceId: created._id,
            priority:
              nextPriority === 'urgent' ? 'urgent' : nextPriority === 'high' ? 'high' : 'medium',
            eventBaseKey: `shortage:${evaluation.requirementId}:${mat.material}:${now.toISOString().slice(0, 10)}`,
          })
        );
        await safeRecordAuditLog({
          eventType: 'production',
          module: 'shortages',
          action: 'SHORTAGE_CREATED',
          actor,
          entityType: 'MaterialShortage',
          entityId: created._id,
          entityReference: created.shortageNumber,
          newValues: {
            shortageNumber: created.shortageNumber,
            requirementNumber: evaluation.requirementNumber,
            materialCode: mat.materialCodeSnapshot,
            shortageQuantity: mat.shortageQuantity,
            priority: nextPriority,
          },
          description: `Material shortage ${created.shortageNumber} (${mat.shortageQuantity} ${mat.unitOfMeasurement}) logged for ${evaluation.requirementNumber}.`,
        });
        results.push(serializeShortage(created));
      }
    } else if (existingActive) {
      // Actual available inventory now fully covers required quantity!
      const prevStatus = existingActive.shortageStatus;
      existingActive.availableQuantity = mat.effectiveAvailableQuantity;
      existingActive.shortageQuantity = 0;
      existingActive.shortageStatus = 'resolved';
      existingActive.resolvedAt = now;
      existingActive.resolvedBy = actor.id;
      if (!Array.isArray(existingActive.history)) existingActive.history = [];
      existingActive.history.push({
        action: 'SHORTAGE_AUTO_RESOLVED',
        previousStatus: prevStatus,
        newStatus: 'resolved',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: 'Actual available inventory now meets required quantity.',
        timestamp: now,
      });
      await existingActive.save();
      results.push(serializeShortage(existingActive));
    }
  }

  return results;
}

export async function listShortages(query = {}) {
  const { page = 1, limit = 20, search, shortageStatus, priority, productionRequirement, material } = query;
  const filter = {};
  if (shortageStatus) filter.shortageStatus = shortageStatus;
  if (priority) filter.priority = priority;
  if (productionRequirement) filter.productionRequirement = productionRequirement;
  if (material) filter.material = material;
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { shortageNumber: rx },
      { requirementNumberSnapshot: rx },
      { materialCodeSnapshot: rx },
      { materialNameSnapshot: rx },
      { linkedPoNumberSnapshot: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total, allDocs] = await Promise.all([
    MaterialShortage.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    MaterialShortage.countDocuments(filter),
    MaterialShortage.find({}).select('shortageStatus priority'),
  ]);

  const summary = {
    totalOpen: (allDocs || []).filter((d) => d.shortageStatus === 'open').length,
    criticalCount: (allDocs || []).filter(
      (d) => d.priority === 'urgent' && ACTIVE_SHORTAGE_STATUSES.includes(d.shortageStatus)
    ).length,
    procurementCount: (allDocs || []).filter((d) => d.shortageStatus === 'procurement_initiated').length,
    partiallyResolvedCount: (allDocs || []).filter((d) => d.shortageStatus === 'partially_resolved').length,
    resolvedCount: (allDocs || []).filter((d) => ['resolved', 'closed'].includes(d.shortageStatus)).length,
  };

  return {
    summary,
    shortages: items.map((i) => serializeShortage(i)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getShortageById(id) {
  assertValidObjectId(id, 'id');
  const doc = await MaterialShortage.findById(id);
  if (!doc) throw AppError.notFound('Material shortage not found.');

  let pipelineInfo = null;
  if (doc.linkedPurchaseOrder) {
    const [po, dispatches] = await Promise.all([
      PurchaseOrder.findById(doc.linkedPurchaseOrder).select('poNumber status expectedDeliveryDate'),
      SupplierDispatch.find({ purchaseOrder: doc.linkedPurchaseOrder }).select(
        'dispatchNumber dispatchStatus expectedArrivalDate'
      ),
    ]);
    pipelineInfo = {
      note: 'Pipeline tracking only — POs and dispatches do NOT reduce shortages until accepted GRN stock is posted.',
      purchaseOrder: po
        ? { poNumber: po.poNumber, status: po.status, expectedDeliveryDate: po.expectedDeliveryDate }
        : null,
      dispatches: (dispatches || []).map((d) => ({
        dispatchNumber: d.dispatchNumber,
        dispatchStatus: d.dispatchStatus,
        expectedArrivalDate: d.expectedArrivalDate,
      })),
    };
  }

  return serializeShortage(doc, pipelineInfo);
}

export async function assignShortage(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const doc = await MaterialShortage.findById(id);
  if (!doc) throw AppError.notFound('Material shortage not found.');

  const assignee = await User.findById(payload.assignedTo).select('fullName isActive');
  if (!assignee || !assignee.isActive) {
    throw AppError.unprocessable('Assignee must be an active user account.', [], 'INVALID_ASSIGNEE');
  }

  doc.assignedTo = assignee._id;
  if (payload.targetResolutionDate !== undefined) {
    doc.targetResolutionDate = payload.targetResolutionDate;
  }
  if (!Array.isArray(doc.history)) doc.history = [];
  doc.history.push({
    action: 'SHORTAGE_ASSIGNED',
    previousStatus: doc.shortageStatus,
    newStatus: doc.shortageStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.remarks || `Assigned to ${assignee.fullName}.`,
    timestamp: new Date(),
  });
  await doc.save();

  return serializeShortage(doc);
}

export async function updateShortageStatus(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const doc = await MaterialShortage.findById(id);
  if (!doc) throw AppError.notFound('Material shortage not found.');

  const prevStatus = doc.shortageStatus;
  const allowed = SHORTAGE_ALLOWED_TRANSITIONS[prevStatus] || [];
  if (payload.shortageStatus !== prevStatus && !allowed.includes(payload.shortageStatus)) {
    throw AppError.unprocessable(
      `Invalid shortage transition from "${prevStatus}" to "${payload.shortageStatus}".`,
      [],
      'INVALID_SHORTAGE_TRANSITION'
    );
  }

  if (payload.shortageStatus === 'procurement_initiated' && !payload.linkedPurchaseOrder && !doc.linkedPurchaseOrder) {
    throw AppError.unprocessable(
      'A real linked Purchase Order is required to mark procurement initiated.',
      [{ field: 'linkedPurchaseOrder', message: 'Link an existing PO.' }],
      'PO_REQUIRED'
    );
  }

  if (payload.linkedPurchaseOrder) {
    const po = await PurchaseOrder.findById(payload.linkedPurchaseOrder).select('poNumber');
    if (!po) {
      throw AppError.notFound('Referenced purchase order not found.');
    }
    doc.linkedPurchaseOrder = po._id;
    doc.linkedPoNumberSnapshot = po.poNumber;
  }

  doc.shortageStatus = payload.shortageStatus;
  if (payload.resolutionAction) doc.resolutionAction = payload.resolutionAction;
  if (payload.remarks !== undefined) doc.remarks = payload.remarks;

  if (!Array.isArray(doc.history)) doc.history = [];
  doc.history.push({
    action: 'SHORTAGE_STATUS_UPDATED',
    previousStatus: prevStatus,
    newStatus: doc.shortageStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.remarks || `Status updated to ${doc.shortageStatus}.`,
    timestamp: new Date(),
  });
  await doc.save();

  return serializeShortage(doc);
}

export async function resolveShortage(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const doc = await MaterialShortage.findById(id);
  if (!doc) throw AppError.notFound('Material shortage not found.');

  if (['resolved', 'closed'].includes(doc.shortageStatus)) {
    throw AppError.conflict('This shortage is already resolved or closed.', [], 'SHORTAGE_ALREADY_RESOLVED');
  }

  // Re-evaluate live inventory — only real available stock resolves quantity shortages
  const evalResult = await evaluateRequirementReadiness(String(doc.productionRequirement));
  const matEval = evalResult.materials.find((m) => m.material === String(doc.material));
  const liveShortage = matEval ? matEval.shortageQuantity : doc.shortageQuantity;
  const liveAvailable = matEval ? matEval.effectiveAvailableQuantity : doc.availableQuantity;

  if (payload.resolutionAction !== 'manual_resolution' && payload.resolutionAction !== 'update_production_planning' && liveShortage > EPSILON) {
    throw AppError.unprocessable(
      `Cannot resolve shortage: live available inventory still leaves a shortage of ${liveShortage} ${doc.unitOfMeasurement}. Supplier dispatches and unposted GRNs do not resolve shortages.`,
      [],
      'SHORTAGE_STILL_EXISTS'
    );
  }

  const prevStatus = doc.shortageStatus;
  const now = new Date();
  doc.availableQuantity = liveAvailable;
  doc.shortageQuantity = liveShortage;
  doc.shortageStatus = 'resolved';
  doc.resolutionAction = payload.resolutionAction;
  doc.remarks = payload.remarks;
  doc.resolvedAt = now;
  doc.resolvedBy = actor.id;

  if (!Array.isArray(doc.history)) doc.history = [];
  doc.history.push({
    action: 'SHORTAGE_RESOLVED',
    previousStatus: prevStatus,
    newStatus: 'resolved',
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.remarks,
    timestamp: now,
  });
  await doc.save();

  await safeRecordAuditLog({
    eventType: 'production',
    module: 'shortages',
    action: 'SHORTAGE_RESOLVED',
    actor,
    entityType: 'MaterialShortage',
    entityId: doc._id,
    entityReference: doc.shortageNumber,
    previousValues: { shortageStatus: prevStatus, shortageQuantity: doc.shortageQuantity },
    newValues: {
      shortageStatus: 'resolved',
      resolutionAction: payload.resolutionAction,
      remarks: payload.remarks,
      resolvedAt: now,
    },
    description: `Material shortage ${doc.shortageNumber} resolved via ${payload.resolutionAction}.`,
  });

  return serializeShortage(doc);
}

export async function getShortageHistory(id) {
  assertValidObjectId(id, 'id');
  const doc = await MaterialShortage.findById(id).select('shortageNumber shortageStatus history');
  if (!doc) throw AppError.notFound('Material shortage not found.');

  return {
    shortageId: String(doc._id),
    shortageNumber: doc.shortageNumber,
    shortageStatus: doc.shortageStatus,
    history: [...(doc.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}
