import { PurchaseOrder, PO_ALLOWED_TRANSITIONS } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { assertSupplierActiveForPurchaseOrder } from './supplierService.js';
import { assertMaterialActiveForPurchaseOrder } from './materialService.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId, applyLean } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function computeItemTotals({ orderedQuantity, unitPrice, taxPercentage = 0 }) {
  const lineSubtotal = roundMoney(orderedQuantity * unitPrice);
  const lineTaxAmount = roundMoney((lineSubtotal * taxPercentage) / 100);
  const lineTotal = roundMoney(lineSubtotal + lineTaxAmount);
  return { lineSubtotal, lineTaxAmount, lineTotal };
}

export function computeOrderTotals(items) {
  const subtotal = roundMoney(items.reduce((acc, item) => acc + item.lineSubtotal, 0));
  const taxAmount = roundMoney(items.reduce((acc, item) => acc + item.lineTaxAmount, 0));
  const totalAmount = roundMoney(subtotal + taxAmount);
  return { subtotal, taxAmount, totalAmount };
}

export function serializePurchaseOrder(po, { includePricing = true } = {}) {
  if (!po) return null;
  const src = typeof po.toObject === 'function' ? po.toObject() : po;

  const serializedItems = (Array.isArray(src.items) ? src.items : []).map((item) => {
    const baseItem = {
      id: item.id ?? (item._id ? String(item._id) : undefined),
      material: item.material ? String(item.material._id ?? item.material) : null,
      materialCodeSnapshot: item.materialCodeSnapshot,
      materialNameSnapshot: item.materialNameSnapshot,
      description: item.description ?? '',
      orderedQuantity: item.orderedQuantity,
      dispatchedQuantity: item.dispatchedQuantity ?? 0,
      receivedQuantity: item.receivedQuantity ?? 0,
      acceptedQuantity: item.acceptedQuantity ?? 0,
      unitOfMeasurement: item.unitOfMeasurement,
    };

    if (includePricing) {
      baseItem.unitPrice = item.unitPrice;
      baseItem.taxPercentage = item.taxPercentage ?? 0;
      baseItem.lineSubtotal = item.lineSubtotal;
      baseItem.lineTaxAmount = item.lineTaxAmount;
      baseItem.lineTotal = item.lineTotal;
    }

    return baseItem;
  });

  const base = {
    id: src.id ?? String(src._id),
    poNumber: src.poNumber,
    revisionNumber: src.revisionNumber ?? 1,
    supplier:
      src.supplier && typeof src.supplier === 'object' && src.supplier.companyName
        ? {
            id: src.supplier.id ?? String(src.supplier._id),
            supplierCode: src.supplier.supplierCode,
            companyName: src.supplier.companyName,
            status: src.supplier.status,
          }
        : src.supplier
          ? String(src.supplier)
          : null,
    supplierCodeSnapshot: src.supplierCodeSnapshot,
    supplierNameSnapshot: src.supplierNameSnapshot,
    orderDate: src.orderDate,
    expectedDeliveryDate: src.expectedDeliveryDate,
    deliveryAddress: src.deliveryAddress ?? '',
    items: serializedItems,
    notes: src.notes ?? '',
    termsAndConditions: src.termsAndConditions ?? '',
    status: src.status,
    createdBy: src.createdBy ? String(src.createdBy) : null,
    updatedBy: src.updatedBy ? String(src.updatedBy) : null,
    submittedAt: src.submittedAt ?? null,
    submittedBy: src.submittedBy ? String(src.submittedBy) : null,
    approvedAt: src.approvedAt ?? null,
    approvedBy: src.approvedBy ? String(src.approvedBy) : null,
    rejectedAt: src.rejectedAt ?? null,
    rejectedBy: src.rejectedBy ? String(src.rejectedBy) : null,
    rejectionReason: src.rejectionReason ?? '',
    cancelledAt: src.cancelledAt ?? null,
    cancelledBy: src.cancelledBy ? String(src.cancelledBy) : null,
    cancellationReason: src.cancellationReason ?? '',
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };

  if (includePricing) {
    base.subtotal = src.subtotal;
    base.taxAmount = src.taxAmount;
    base.totalAmount = src.totalAmount;
  }

  return base;
}

async function recordWorkflowEvent({
  po,
  action,
  previousStatus,
  newStatus,
  actor,
  reason = '',
  timestamp = new Date(),
}) {
  await PurchaseOrderEvent.create({
    purchaseOrder: po._id,
    poNumber: po.poNumber,
    action,
    previousStatus,
    newStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason,
    timestamp,
  });
}

async function ensureUniquePoNumber(poNumber) {
  const existing = await PurchaseOrder.findOne({ poNumber });
  if (existing) {
    throw AppError.conflict(
      'A purchase order with this PO number already exists.',
      [{ field: 'poNumber', message: 'PO number must be unique.' }],
      'DUPLICATE_PO_NUMBER'
    );
  }
}

async function buildValidatedItems(rawItems) {
  const materials = await Promise.all(
    rawItems.map((raw) => assertMaterialActiveForPurchaseOrder(raw.material))
  );

  return rawItems.map((raw, idx) => {
    const material = materials[idx];
    const totals = computeItemTotals({
      orderedQuantity: raw.orderedQuantity,
      unitPrice: raw.unitPrice,
      taxPercentage: raw.taxPercentage ?? 0,
    });

    return {
      material: material._id,
      materialCodeSnapshot: material.materialCode,
      materialNameSnapshot: material.materialName,
      description: raw.description ?? '',
      orderedQuantity: raw.orderedQuantity,
      dispatchedQuantity: 0,
      receivedQuantity: 0,
      acceptedQuantity: 0,
      unitOfMeasurement: material.unitOfMeasurement,
      unitPrice: raw.unitPrice,
      taxPercentage: raw.taxPercentage ?? 0,
      ...totals,
    };
  });
}

function assertTransitionAllowed(currentStatus, targetStatus) {
  const allowed = PO_ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw AppError.unprocessable(
      `Invalid status transition from "${currentStatus}" to "${targetStatus}".`,
      [{ field: 'status', message: `Allowed next states: ${allowed.join(', ') || 'none'}.` }],
      'INVALID_STATE_TRANSITION'
    );
  }
}

/**
 * Creates a Purchase Order (draft or submitted immediately as pending_approval).
 * Strictly NEVER modifies inventory (BR-01).
 */
export async function createPurchaseOrder(payload, actor) {
  await ensureUniquePoNumber(payload.poNumber);
  const supplier = await assertSupplierActiveForPurchaseOrder(payload.supplier);
  const items = await buildValidatedItems(payload.items);
  const totals = computeOrderTotals(items);
  const initialStatus = payload.status === 'pending_approval' ? 'pending_approval' : 'draft';
  const now = new Date();

  const po = await PurchaseOrder.create({
    poNumber: payload.poNumber,
    revisionNumber: 1,
    supplier: supplier._id,
    supplierCodeSnapshot: supplier.supplierCode,
    supplierNameSnapshot: supplier.companyName,
    orderDate: payload.orderDate,
    expectedDeliveryDate: payload.expectedDeliveryDate,
    deliveryAddress: payload.deliveryAddress ?? '',
    items,
    ...totals,
    notes: payload.notes ?? '',
    termsAndConditions: payload.termsAndConditions ?? '',
    status: initialStatus,
    createdBy: actor.id,
    updatedBy: actor.id,
    submittedAt: initialStatus === 'pending_approval' ? now : null,
    submittedBy: initialStatus === 'pending_approval' ? actor.id : null,
    history: [
      {
        action: initialStatus === 'pending_approval' ? 'PO_CREATED_AND_SUBMITTED' : 'PO_CREATED',
        fromStatus: null,
        toStatus: initialStatus,
        note: 'Initial purchase order created.',
        actor: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        timestamp: now,
      },
    ],
  });

  await recordWorkflowEvent({
    po,
    action: initialStatus === 'pending_approval' ? 'PO_CREATED_AND_SUBMITTED' : 'PO_CREATED',
    previousStatus: null,
    newStatus: initialStatus,
    actor,
    reason: 'Initial purchase order created.',
    timestamp: now,
  });

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'purchase_orders',
    action: initialStatus === 'pending_approval' ? 'PO_CREATED_AND_SUBMITTED' : 'PO_CREATED',
    actor,
    entityType: 'PurchaseOrder',
    entityId: po._id,
    entityReference: po.poNumber,
    newValues: {
      poNumber: po.poNumber,
      supplierCode: po.supplierCodeSnapshot,
      status: po.status,
      totalAmount: po.totalAmount,
      itemCount: po.items?.length || 0,
    },
    description: `Purchase Order ${po.poNumber} created in status "${po.status}".`,
  });

  if (initialStatus === 'pending_approval') {
    await safeEmitNotification(() =>
      emitNotificationsForRoles({
        roles: [USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER],
        excludeUserId: actor.id,
        title: `Approval Required: ${po.poNumber}`,
        message: `Purchase Order ${po.poNumber} for ${po.supplierNameSnapshot} was submitted for approval.`,
        notificationType: 'purchase_order_approval_required',
        module: 'purchase_orders',
        referenceId: po._id,
        priority: 'high',
        eventBaseKey: `po:approval-req:${po._id}:${now.getTime()}`,
      })
    );
  } else {
    await safeEmitNotification(() =>
      emitNotificationsForRoles({
        roles: [USER_ROLES.ADMIN, USER_ROLES.PURCHASE_MANAGER],
        excludeUserId: actor.id,
        title: `Purchase Order Created: ${po.poNumber}`,
        message: `Draft Purchase Order ${po.poNumber} created for ${po.supplierNameSnapshot}.`,
        notificationType: 'purchase_order_created',
        module: 'purchase_orders',
        referenceId: po._id,
        priority: 'low',
        eventBaseKey: `po:created:${po._id}`,
      })
    );
  }

  return serializePurchaseOrder(po, { includePricing: true });
}

export async function listPurchaseOrders(query = {}, { includePricing = true } = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    status,
    supplierId,
    fromDate,
    toDate,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (status) filter.status = status;
  if (supplierId) filter.supplier = supplierId;

  if (fromDate || toDate) {
    filter.orderDate = {};
    if (fromDate) filter.orderDate.$gte = new Date(fromDate);
    if (toDate) filter.orderDate.$lte = new Date(toDate);
  }

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { poNumber: rx },
      { supplierCodeSnapshot: rx },
      { supplierNameSnapshot: rx },
      { 'items.materialCodeSnapshot': rx },
      { 'items.materialNameSnapshot': rx },
    ];
  }

  const skip = (page - 1) * limit;
  const safeSortBy = !includePricing && sortBy === 'totalAmount' ? 'createdAt' : sortBy;
  const sort = { [safeSortBy]: sortOrder === 'asc' ? 1 : -1 };

  const [items, total] = await Promise.all([
    applyLean(
      PurchaseOrder.find(filter)
        .populate('supplier', 'supplierCode companyName status')
        .sort(sort)
        .skip(skip)
        .limit(limit)
    ),
    PurchaseOrder.countDocuments(filter),
  ]);

  return {
    purchaseOrders: items.map((po) => serializePurchaseOrder(po, { includePricing })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getPurchaseOrderById(id, { includePricing = true } = {}) {
  assertValidObjectId(id, 'id');
  const po = await PurchaseOrder.findById(id).populate(
    'supplier',
    'supplierCode companyName status'
  );
  if (!po) {
    throw AppError.notFound('Purchase order not found.');
  }
  return serializePurchaseOrder(po, { includePricing });
}

export async function getPurchaseOrderHistory(id) {
  assertValidObjectId(id, 'id');
  const po = await PurchaseOrder.findById(id).select('poNumber status history');
  if (!po) {
    throw AppError.notFound('Purchase order not found.');
  }

  const persistentEvents = await PurchaseOrderEvent.find({ purchaseOrder: po._id }).sort({
    timestamp: -1,
  });

  const history =
    persistentEvents.length > 0
      ? persistentEvents.map((ev) => ({
          id: String(ev._id),
          action: ev.action,
          previousStatus: ev.previousStatus ?? null,
          newStatus: ev.newStatus,
          performedBy: ev.performedBy ? String(ev.performedBy) : null,
          actorName: ev.actorName || '',
          actorRole: ev.actorRole || '',
          reason: ev.reason || '',
          timestamp: ev.timestamp,
        }))
      : [...(po.history || [])]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .map((ev) => ({
            action: ev.action,
            previousStatus: ev.fromStatus ?? null,
            newStatus: ev.toStatus,
            performedBy: ev.actor ? String(ev.actor) : null,
            actorName: ev.actorName || '',
            actorRole: ev.actorRole || '',
            reason: ev.note || '',
            timestamp: ev.timestamp,
          }));

  return {
    poId: String(po._id),
    poNumber: po.poNumber,
    status: po.status,
    history,
  };
}

/**
 * Edits editable fields ONLY while PO is in `draft` or `rejected` state.
 * Status changes are strictly rejected here and must use dedicated workflow endpoints.
 */
export async function updatePurchaseOrder(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const po = await PurchaseOrder.findById(id);
  if (!po) {
    throw AppError.notFound('Purchase order not found.');
  }

  if (!['draft', 'rejected'].includes(po.status)) {
    throw AppError.unprocessable(
      `Only draft or rejected purchase orders can be edited. Current status is "${po.status}".`,
      [{ field: 'status', message: 'Use controlled revision/amendment after approval.' }],
      'PO_NOT_EDITABLE'
    );
  }

  if (payload.supplier && String(payload.supplier) !== String(po.supplier)) {
    const supplier = await assertSupplierActiveForPurchaseOrder(payload.supplier);
    po.supplier = supplier._id;
    po.supplierCodeSnapshot = supplier.supplierCode;
    po.supplierNameSnapshot = supplier.companyName;
  }

  const nextOrderDate = payload.orderDate ?? po.orderDate;
  const nextExpectedDate = payload.expectedDeliveryDate ?? po.expectedDeliveryDate;
  if (
    new Date(nextExpectedDate).setUTCHours(0, 0, 0, 0) <
    new Date(nextOrderDate).setUTCHours(0, 0, 0, 0)
  ) {
    throw AppError.badRequest(
      'Expected delivery date cannot be earlier than order date.',
      [{ field: 'expectedDeliveryDate', message: 'Cannot precede order date.' }],
      'VALIDATION_ERROR'
    );
  }
  po.orderDate = nextOrderDate;
  po.expectedDeliveryDate = nextExpectedDate;

  if (payload.deliveryAddress !== undefined) po.deliveryAddress = payload.deliveryAddress;
  if (payload.notes !== undefined) po.notes = payload.notes;
  if (payload.termsAndConditions !== undefined) {
    po.termsAndConditions = payload.termsAndConditions;
  }

  if (payload.items) {
    const items = await buildValidatedItems(payload.items);
    const totals = computeOrderTotals(items);
    po.items = items;
    po.subtotal = totals.subtotal;
    po.taxAmount = totals.taxAmount;
    po.totalAmount = totals.totalAmount;
  }

  const now = new Date();
  po.updatedBy = actor.id;
  po.history.push({
    action: 'PO_UPDATED',
    fromStatus: po.status,
    toStatus: po.status,
    note: 'Purchase order details updated.',
    actor: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
  });

  await po.save();
  await recordWorkflowEvent({
    po,
    action: 'PO_UPDATED',
    previousStatus: po.status,
    newStatus: po.status,
    actor,
    reason: 'Purchase order details updated.',
    timestamp: now,
  });

  return serializePurchaseOrder(po, { includePricing: true });
}

/**
 * Atomic conditional state update protecting against concurrent conflicting actions.
 * Falls back safely to single-document atomic findOneAndUpdate on standalone MongoDB.
 */
async function atomicStatusUpdate({ id, expectedStatus, updateFields, historyEntry }) {
  return PurchaseOrder.findOneAndUpdate(
    { _id: id, status: expectedStatus },
    {
      $set: updateFields,
      $push: { history: historyEntry },
    },
    { new: true }
  );
}

export async function submitPurchaseOrder(id, actor, { comment = '' } = {}) {
  assertValidObjectId(id, 'id');
  const existing = await PurchaseOrder.findById(id);
  if (!existing) throw AppError.notFound('Purchase order not found.');

  assertTransitionAllowed(existing.status, 'pending_approval');

  const now = new Date();
  const previousStatus = existing.status;
  const nextRevision =
    previousStatus === 'rejected'
      ? Number(existing.revisionNumber ?? 1) + 1
      : Number(existing.revisionNumber ?? 1);

  const historyEntry = {
    action: previousStatus === 'rejected' ? 'PO_RESUBMITTED' : 'PO_SUBMITTED',
    fromStatus: previousStatus,
    toStatus: 'pending_approval',
    note: comment,
    actor: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
  };

  const updated = await atomicStatusUpdate({
    id,
    expectedStatus: previousStatus,
    updateFields: {
      status: 'pending_approval',
      revisionNumber: nextRevision,
      submittedAt: now,
      submittedBy: actor.id,
      updatedBy: actor.id,
    },
    historyEntry,
  });

  if (!updated) {
    throw AppError.conflict(
      'This purchase order status was changed concurrently. Please refresh and try again.',
      [],
      'PO_STATE_CONFLICT'
    );
  }

  await recordWorkflowEvent({
    po: updated,
    action: historyEntry.action,
    previousStatus,
    newStatus: 'pending_approval',
    actor,
    reason: comment,
    timestamp: now,
  });

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'purchase_orders',
    action: 'PO_SUBMITTED',
    actor,
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    entityReference: updated.poNumber,
    previousValues: { status: previousStatus },
    newValues: { status: 'pending_approval', comment },
    description: `Purchase Order ${updated.poNumber} submitted for approval.`,
  });

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER],
      excludeUserId: actor.id,
      title: `Approval Required: ${updated.poNumber}`,
      message: `Purchase Order ${updated.poNumber} requires management approval.`,
      notificationType: 'purchase_order_approval_required',
      module: 'purchase_orders',
      referenceId: updated._id,
      priority: 'high',
      eventBaseKey: `po:approval-req:${updated._id}:${updated.submittedAt?.getTime?.() || now.getTime()}`,
    })
  );

  return serializePurchaseOrder(updated, { includePricing: true });
}

export async function approvePurchaseOrder(id, actor, { comment = '' } = {}) {
  assertValidObjectId(id, 'id');
  const existing = await PurchaseOrder.findById(id);
  if (!existing) throw AppError.notFound('Purchase order not found.');

  assertTransitionAllowed(existing.status, 'approved');

  // Separation of duties: creator or submitter cannot self-approve
  const isCreator = String(existing.createdBy) === String(actor.id);
  const isSubmitter = existing.submittedBy && String(existing.submittedBy) === String(actor.id);
  if (isCreator || isSubmitter) {
    throw AppError.forbidden(
      'Separation of duties: you cannot approve a purchase order you created or submitted.',
      'SELF_APPROVAL_FORBIDDEN'
    );
  }

  const now = new Date();
  const historyEntry = {
    action: 'PO_APPROVED',
    fromStatus: 'pending_approval',
    toStatus: 'approved',
    note: comment,
    actor: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
  };

  const updated = await atomicStatusUpdate({
    id,
    expectedStatus: 'pending_approval',
    updateFields: {
      status: 'approved',
      approvedAt: now,
      approvedBy: actor.id,
      updatedBy: actor.id,
    },
    historyEntry,
  });

  if (!updated) {
    throw AppError.conflict(
      'This purchase order has already been processed by another user.',
      [],
      'PO_STATE_CONFLICT'
    );
  }

  await recordWorkflowEvent({
    po: updated,
    action: 'PO_APPROVED',
    previousStatus: 'pending_approval',
    newStatus: 'approved',
    actor,
    reason: comment,
    timestamp: now,
  });

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'purchase_orders',
    action: 'PO_APPROVED',
    actor,
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    entityReference: updated.poNumber,
    previousValues: { status: 'pending_approval' },
    newValues: { status: 'approved', approvedAt: updated.approvedAt },
    description: `Purchase Order ${updated.poNumber} approved.`,
  });

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER],
      extraUserIds: [updated.createdBy, updated.submittedBy],
      excludeUserId: actor.id,
      title: `Purchase Order Approved: ${updated.poNumber}`,
      message: `Purchase Order ${updated.poNumber} (${updated.supplierNameSnapshot}) has been approved.`,
      notificationType: 'purchase_order_approved',
      module: 'purchase_orders',
      referenceId: updated._id,
      priority: 'medium',
      eventBaseKey: `po:approved:${updated._id}`,
    })
  );

  return serializePurchaseOrder(updated, { includePricing: true });
}

export async function rejectPurchaseOrder(id, actor, { reason }) {
  assertValidObjectId(id, 'id');
  const existing = await PurchaseOrder.findById(id);
  if (!existing) throw AppError.notFound('Purchase order not found.');

  assertTransitionAllowed(existing.status, 'rejected');

  const now = new Date();
  const historyEntry = {
    action: 'PO_REJECTED',
    fromStatus: 'pending_approval',
    toStatus: 'rejected',
    note: reason,
    actor: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
  };

  const updated = await atomicStatusUpdate({
    id,
    expectedStatus: 'pending_approval',
    updateFields: {
      status: 'rejected',
      rejectedAt: now,
      rejectedBy: actor.id,
      rejectionReason: reason,
      updatedBy: actor.id,
    },
    historyEntry,
  });

  if (!updated) {
    throw AppError.conflict(
      'This purchase order has already been processed by another user.',
      [],
      'PO_STATE_CONFLICT'
    );
  }

  await recordWorkflowEvent({
    po: updated,
    action: 'PO_REJECTED',
    previousStatus: 'pending_approval',
    newStatus: 'rejected',
    actor,
    reason,
    timestamp: now,
  });

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'purchase_orders',
    action: 'PO_REJECTED',
    actor,
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    entityReference: updated.poNumber,
    previousValues: { status: 'pending_approval' },
    newValues: { status: 'rejected', rejectionReason: reason },
    description: `Purchase Order ${updated.poNumber} rejected: ${reason}`,
  });

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER],
      extraUserIds: [updated.createdBy, updated.submittedBy],
      excludeUserId: actor.id,
      title: `Purchase Order Rejected: ${updated.poNumber}`,
      message: `Purchase Order ${updated.poNumber} was rejected: ${reason}`,
      notificationType: 'purchase_order_rejected',
      module: 'purchase_orders',
      referenceId: updated._id,
      priority: 'high',
      eventBaseKey: `po:rejected:${updated._id}:${updated.rejectedAt?.getTime?.() || now.getTime()}`,
    })
  );

  return serializePurchaseOrder(updated, { includePricing: true });
}

export async function cancelPurchaseOrder(id, actor, { reason }) {
  assertValidObjectId(id, 'id');
  const existing = await PurchaseOrder.findById(id);
  if (!existing) throw AppError.notFound('Purchase order not found.');

  assertTransitionAllowed(existing.status, 'cancelled');

  const hasActivity = (existing.items || []).some(
    (item) => (item.dispatchedQuantity ?? 0) > 0 || (item.receivedQuantity ?? 0) > 0
  );
  if (hasActivity) {
    throw AppError.unprocessable(
      'Cannot cancel a purchase order with dispatched or received quantities.',
      [],
      'PO_HAS_FULFILLMENT_ACTIVITY'
    );
  }

  const now = new Date();
  const previousStatus = existing.status;
  const historyEntry = {
    action: 'PO_CANCELLED',
    fromStatus: previousStatus,
    toStatus: 'cancelled',
    note: reason,
    actor: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    timestamp: now,
  };

  const updated = await atomicStatusUpdate({
    id,
    expectedStatus: previousStatus,
    updateFields: {
      status: 'cancelled',
      cancelledAt: now,
      cancelledBy: actor.id,
      cancellationReason: reason,
      updatedBy: actor.id,
    },
    historyEntry,
  });

  if (!updated) {
    throw AppError.conflict(
      'This purchase order status was changed concurrently. Please refresh and try again.',
      [],
      'PO_STATE_CONFLICT'
    );
  }

  await recordWorkflowEvent({
    po: updated,
    action: 'PO_CANCELLED',
    previousStatus,
    newStatus: 'cancelled',
    actor,
    reason,
    timestamp: now,
  });

  await safeRecordAuditLog({
    eventType: 'procurement',
    module: 'purchase_orders',
    action: 'PO_CANCELLED',
    actor,
    entityType: 'PurchaseOrder',
    entityId: updated._id,
    entityReference: updated.poNumber,
    previousValues: { status: previousStatus },
    newValues: { status: 'cancelled', cancellationReason: reason },
    description: `Purchase Order ${updated.poNumber} cancelled: ${reason}`,
  });

  return serializePurchaseOrder(updated, { includePricing: true });
}
