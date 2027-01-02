import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

const DISPATCHABLE_PO_STATUSES = ['approved', 'partially_dispatched', 'partially_received'];
const LOCKED_DISPATCH_STATUSES = ['arrived_at_gate', 'completed', 'cancelled'];

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeDispatch(dispatch) {
  if (!dispatch) return null;
  const src = typeof dispatch.toObject === 'function' ? dispatch.toObject() : dispatch;

  return {
    id: src.id ?? String(src._id),
    dispatchNumber: src.dispatchNumber,
    purchaseOrder: src.purchaseOrder ? String(src.purchaseOrder._id ?? src.purchaseOrder) : null,
    poNumberSnapshot: src.poNumberSnapshot,
    supplier: src.supplier ? String(src.supplier._id ?? src.supplier) : null,
    supplierCodeSnapshot: src.supplierCodeSnapshot,
    supplierNameSnapshot: src.supplierNameSnapshot,
    dispatchDate: src.dispatchDate,
    expectedArrivalDate: src.expectedArrivalDate,
    transporterName: src.transporterName ?? '',
    vehicleNumber: src.vehicleNumber,
    driverName: src.driverName ?? '',
    driverPhone: src.driverPhone ?? '',
    trackingNumber: src.trackingNumber ?? '',
    invoiceNumber: src.invoiceNumber ?? '',
    invoiceDate: src.invoiceDate ?? null,
    eWayBillNumber: src.eWayBillNumber ?? '',
    items: (Array.isArray(src.items) ? src.items : []).map((item) => ({
      id: item.id ?? (item._id ? String(item._id) : undefined),
      material: item.material ? String(item.material._id ?? item.material) : null,
      materialCodeSnapshot: item.materialCodeSnapshot,
      materialNameSnapshot: item.materialNameSnapshot,
      dispatchedQuantity: item.dispatchedQuantity,
      unitOfMeasurement: item.unitOfMeasurement,
      packageCount: item.packageCount ?? 0,
      batchNumber: item.batchNumber ?? '',
    })),
    totalPackages: src.totalPackages ?? 0,
    dispatchStatus: src.dispatchStatus,
    excessDispatchAuthorized: Boolean(src.excessDispatchAuthorized),
    excessDispatchReason: src.excessDispatchReason ?? '',
    notes: src.notes ?? '',
    createdBy: src.createdBy ? String(src.createdBy) : null,
    updatedBy: src.updatedBy ? String(src.updatedBy) : null,
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

/**
 * Records a supplier dispatch against an approved/partially-dispatched PO.
 * Updates PO dispatched quantities & aggregate status atomically on PO.
 * Strictly NEVER modifies inventory (BR-02).
 */
export async function createDispatch(payload, actor) {
  const existingNumber = await SupplierDispatch.findOne({ dispatchNumber: payload.dispatchNumber });
  if (existingNumber) {
    throw AppError.conflict(
      'A dispatch with this dispatch number already exists.',
      [{ field: 'dispatchNumber', message: 'Dispatch number must be unique.' }],
      'DUPLICATE_DISPATCH_NUMBER'
    );
  }

  const po = await PurchaseOrder.findById(payload.purchaseOrder);
  if (!po) {
    throw AppError.notFound('Referenced purchase order not found.');
  }

  if (!DISPATCHABLE_PO_STATUSES.includes(po.status)) {
    throw AppError.unprocessable(
      `Dispatches can only be recorded against approved purchase orders. Current PO status is "${po.status}".`,
      [{ field: 'purchaseOrder', message: 'Purchase order is not approved for dispatch.' }],
      'PO_NOT_DISPATCHABLE'
    );
  }

  if (String(po.supplier) !== String(payload.supplier)) {
    throw AppError.unprocessable(
      'Dispatch supplier must match the purchase order supplier.',
      [{ field: 'supplier', message: 'Supplier mismatch with selected purchase order.' }],
      'SUPPLIER_MISMATCH'
    );
  }

  const poItemMap = new Map(po.items.map((item) => [String(item.material), item]));
  const builtItems = [];

  for (const rawItem of payload.items) {
    const poItem = poItemMap.get(String(rawItem.material));
    if (!poItem) {
      throw AppError.unprocessable(
        'One or more dispatched materials do not belong to the selected purchase order.',
        [{ field: 'items', message: 'Material not found in purchase order.' }],
        'MATERIAL_NOT_IN_PO'
      );
    }

    const remainingQty = Math.max(0, poItem.orderedQuantity - (poItem.dispatchedQuantity ?? 0));
    if (rawItem.dispatchedQuantity > remainingQty && !payload.excessDispatchAuthorized) {
      throw AppError.unprocessable(
        `Dispatched quantity (${rawItem.dispatchedQuantity}) for ${poItem.materialCodeSnapshot} exceeds remaining order quantity (${remainingQty}).`,
        [
          {
            field: 'items',
            message: `${poItem.materialCodeSnapshot} has only ${remainingQty} ${poItem.unitOfMeasurement} remaining to dispatch.`,
          },
        ],
        'EXCESS_DISPATCH_NOT_ALLOWED'
      );
    }

    builtItems.push({
      material: poItem.material,
      materialCodeSnapshot: poItem.materialCodeSnapshot,
      materialNameSnapshot: poItem.materialNameSnapshot,
      dispatchedQuantity: rawItem.dispatchedQuantity,
      unitOfMeasurement: poItem.unitOfMeasurement,
      packageCount: rawItem.packageCount ?? 0,
      batchNumber: rawItem.batchNumber ?? '',
    });
  }

  const computedPackages = builtItems.reduce((sum, i) => sum + (i.packageCount || 0), 0);
  const now = new Date();

  const dispatch = await SupplierDispatch.create({
    dispatchNumber: payload.dispatchNumber,
    purchaseOrder: po._id,
    poNumberSnapshot: po.poNumber,
    supplier: po.supplier,
    supplierCodeSnapshot: po.supplierCodeSnapshot,
    supplierNameSnapshot: po.supplierNameSnapshot,
    dispatchDate: payload.dispatchDate,
    expectedArrivalDate: payload.expectedArrivalDate,
    transporterName: payload.transporterName ?? '',
    vehicleNumber: payload.vehicleNumber,
    driverName: payload.driverName ?? '',
    driverPhone: payload.driverPhone ?? '',
    trackingNumber: payload.trackingNumber ?? '',
    invoiceNumber: payload.invoiceNumber ?? '',
    invoiceDate: payload.invoiceDate ?? null,
    eWayBillNumber: payload.eWayBillNumber ?? '',
    items: builtItems,
    totalPackages: payload.totalPackages ?? computedPackages,
    dispatchStatus: 'prepared',
    excessDispatchAuthorized: Boolean(payload.excessDispatchAuthorized),
    excessDispatchReason: payload.excessDispatchReason ?? '',
    notes: payload.notes ?? '',
    createdBy: actor.id,
    updatedBy: actor.id,
    history: [
      {
        action: 'DISPATCH_CREATED',
        previousStatus: null,
        newStatus: 'prepared',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.excessDispatchAuthorized
          ? `Excess dispatch exception: ${payload.excessDispatchReason}`
          : 'Supplier dispatch recorded.',
        timestamp: now,
      },
    ],
  });

  // Update PO aggregate dispatched quantities & status from actual dispatch record
  const previousPoStatus = po.status;
  for (const item of builtItems) {
    const poItem = poItemMap.get(String(item.material));
    poItem.dispatchedQuantity = Number(poItem.dispatchedQuantity ?? 0) + item.dispatchedQuantity;
  }

  const allDispatched = po.items.every(
    (item) => Number(item.dispatchedQuantity ?? 0) >= Number(item.orderedQuantity)
  );
  const nextPoStatus = allDispatched ? 'dispatched' : 'partially_dispatched';

  po.status = nextPoStatus;
  po.updatedBy = actor.id;
  po.history.push({
    action: 'PO_DISPATCH_RECORDED',
    fromStatus: previousPoStatus,
    toStatus: nextPoStatus,
    note: `Dispatch ${dispatch.dispatchNumber} recorded.`,
    actor: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    timestamp: now,
  });
  await po.save();

  await PurchaseOrderEvent.create({
    purchaseOrder: po._id,
    poNumber: po.poNumber,
    action: 'PO_DISPATCH_RECORDED',
    previousStatus: previousPoStatus,
    newStatus: nextPoStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: `Dispatch ${dispatch.dispatchNumber} recorded.`,
    timestamp: now,
  });

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [USER_ROLES.GATE_STAFF, USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.PLANT_MANAGER],
      excludeUserId: actor.id,
      title: `Dispatch Recorded: ${dispatch.dispatchNumber}`,
      message: `Dispatch ${dispatch.dispatchNumber} (Vehicle ${dispatch.vehicleNumber}) scheduled for ${dispatch.supplierNameSnapshot}.`,
      notificationType: 'dispatch_created',
      module: 'dispatches',
      referenceId: dispatch._id,
      priority: 'medium',
      eventBaseKey: `dispatch:created:${dispatch._id}`,
    })
  );

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'dispatches',
    action: 'DISPATCH_CREATED',
    actor,
    entityType: 'SupplierDispatch',
    entityId: dispatch._id,
    entityReference: dispatch.dispatchNumber,
    newValues: {
      dispatchNumber: dispatch.dispatchNumber,
      poNumber: dispatch.poNumberSnapshot,
      vehicleNumber: dispatch.vehicleNumber,
      dispatchStatus: dispatch.dispatchStatus,
      totalPackages: dispatch.totalPackages,
    },
    description: `Supplier Dispatch ${dispatch.dispatchNumber} created against ${dispatch.poNumberSnapshot}.`,
  });

  return serializeDispatch(dispatch);
}

export async function listDispatches(query = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    supplierId,
    purchaseOrderId,
    dispatchStatus,
    fromDate,
    toDate,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (supplierId) filter.supplier = supplierId;
  if (purchaseOrderId) filter.purchaseOrder = purchaseOrderId;
  if (dispatchStatus) filter.dispatchStatus = dispatchStatus;

  if (fromDate || toDate) {
    filter.dispatchDate = {};
    if (fromDate) filter.dispatchDate.$gte = new Date(fromDate);
    if (toDate) filter.dispatchDate.$lte = new Date(toDate);
  }

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { dispatchNumber: rx },
      { poNumberSnapshot: rx },
      { supplierNameSnapshot: rx },
      { vehicleNumber: rx },
      { invoiceNumber: rx },
      { trackingNumber: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

  const [items, total] = await Promise.all([
    SupplierDispatch.find(filter).sort(sort).skip(skip).limit(limit),
    SupplierDispatch.countDocuments(filter),
  ]);

  return {
    dispatches: items.map(serializeDispatch),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getDispatchById(id) {
  assertValidObjectId(id, 'id');
  const dispatch = await SupplierDispatch.findById(id);
  if (!dispatch) {
    throw AppError.notFound('Supplier dispatch not found.');
  }
  return serializeDispatch(dispatch);
}

export async function getDispatchHistory(id) {
  assertValidObjectId(id, 'id');
  const dispatch = await SupplierDispatch.findById(id).select(
    'dispatchNumber dispatchStatus history'
  );
  if (!dispatch) {
    throw AppError.notFound('Supplier dispatch not found.');
  }
  return {
    dispatchId: String(dispatch._id),
    dispatchNumber: dispatch.dispatchNumber,
    dispatchStatus: dispatch.dispatchStatus,
    history: [...(dispatch.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}

export async function updateDispatch(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const dispatch = await SupplierDispatch.findById(id);
  if (!dispatch) {
    throw AppError.notFound('Supplier dispatch not found.');
  }

  if (LOCKED_DISPATCH_STATUSES.includes(dispatch.dispatchStatus)) {
    throw AppError.unprocessable(
      `Dispatch cannot be modified when status is "${dispatch.dispatchStatus}".`,
      [{ field: 'dispatchStatus', message: 'Locked after gate arrival, completion, or cancellation.' }],
      'DISPATCH_LOCKED'
    );
  }

  if (payload.expectedArrivalDate) {
    const dispatchDay = new Date(dispatch.dispatchDate).setUTCHours(0, 0, 0, 0);
    const arrivalDay = new Date(payload.expectedArrivalDate).setUTCHours(0, 0, 0, 0);
    if (arrivalDay < dispatchDay) {
      throw AppError.badRequest(
        'Expected arrival date cannot be earlier than dispatch date.',
        [{ field: 'expectedArrivalDate', message: 'Cannot precede dispatch date.' }],
        'VALIDATION_ERROR'
      );
    }
  }

  const previousExpectedArrival = dispatch.expectedArrivalDate;
  const previousValues = Object.fromEntries(
    Object.keys(payload).map((key) => [key, dispatch[key]])
  );
  Object.assign(dispatch, payload);
  dispatch.updatedBy = actor.id;
  dispatch.history.push({
    action: 'DISPATCH_UPDATED',
    previousStatus: dispatch.dispatchStatus,
    newStatus: dispatch.dispatchStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: 'Transport/invoice details updated.',
    timestamp: new Date(),
  });
  await dispatch.save();

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'dispatches',
    action: 'DISPATCH_UPDATED',
    actor,
    entityType: 'SupplierDispatch',
    entityId: dispatch._id,
    entityReference: dispatch.dispatchNumber,
    previousValues,
    newValues: payload,
    description: `Supplier Dispatch ${dispatch.dispatchNumber} details updated.`,
  });

  const delayedEta =
    payload.expectedArrivalDate &&
    previousExpectedArrival &&
    new Date(payload.expectedArrivalDate).getTime() > new Date(previousExpectedArrival).getTime();

  if (dispatch.dispatchStatus === 'delayed' || delayedEta) {
    await safeEmitNotification(() =>
      emitNotificationsForRoles({
        roles: [
          USER_ROLES.PURCHASE_MANAGER,
          USER_ROLES.GATE_STAFF,
          USER_ROLES.PRODUCTION_MANAGER,
          USER_ROLES.PLANT_MANAGER,
        ],
        excludeUserId: actor.id,
        title: `Dispatch Delayed: ${dispatch.dispatchNumber}`,
        message: `Dispatch ${dispatch.dispatchNumber} arrival schedule was delayed or revised.`,
        notificationType: 'dispatch_delayed',
        module: 'dispatches',
        referenceId: dispatch._id,
        priority: 'high',
        eventBaseKey: `dispatch:delayed:${dispatch._id}:${new Date(dispatch.expectedArrivalDate).getTime()}`,
      })
    );
  }

  return serializeDispatch(dispatch);
}

export async function markDispatchInTransit(id, actor, { comment = '' } = {}) {
  assertValidObjectId(id, 'id');
  const existing = await SupplierDispatch.findById(id);
  if (!existing) {
    throw AppError.notFound('Supplier dispatch not found.');
  }

  if (!['prepared', 'delayed'].includes(existing.dispatchStatus)) {
    throw AppError.unprocessable(
      `Cannot mark dispatch in transit from status "${existing.dispatchStatus}".`,
      [],
      'INVALID_STATE_TRANSITION'
    );
  }

  const now = new Date();
  const previousStatus = existing.dispatchStatus;
  const updated = await SupplierDispatch.findOneAndUpdate(
    { _id: id, dispatchStatus: previousStatus },
    {
      $set: { dispatchStatus: 'in_transit', updatedBy: actor.id },
      $push: {
        history: {
          action: 'MARKED_IN_TRANSIT',
          previousStatus,
          newStatus: 'in_transit',
          performedBy: actor.id,
          actorName: actor.fullName || '',
          actorRole: actor.role || '',
          reason: comment || 'Vehicle departed supplier premises.',
          timestamp: now,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw AppError.conflict(
      'Dispatch status was changed concurrently. Please refresh and try again.',
      [],
      'DISPATCH_STATE_CONFLICT'
    );
  }

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'dispatches',
    action: 'DISPATCH_MARKED_IN_TRANSIT',
    actor,
    entityType: 'SupplierDispatch',
    entityId: updated._id,
    entityReference: updated.dispatchNumber,
    previousValues: { dispatchStatus: previousStatus },
    newValues: { dispatchStatus: 'in_transit' },
    description: `Dispatch ${updated.dispatchNumber} marked in_transit.`,
  });

  return serializeDispatch(updated);
}
