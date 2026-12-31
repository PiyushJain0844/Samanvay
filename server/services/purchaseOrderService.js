import { PurchaseOrder, PO_ALLOWED_TRANSITIONS } from '../models/PurchaseOrder.js';
import { assertSupplierActiveForPurchaseOrder } from './supplierService.js';
import { assertMaterialActiveForPurchaseOrder } from './materialService.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/**
 * Authoritative server-side calculation for PO line totals and header totals.
 * Never trusts client-submitted subtotal, taxAmount, or totalAmount.
 */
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
    createdBy: src.createdBy ?? null,
    updatedBy: src.updatedBy ?? null,
    approvedBy: src.approvedBy ?? null,
    approvedAt: src.approvedAt ?? null,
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
  const built = [];
  for (const raw of rawItems) {
    const material = await assertMaterialActiveForPurchaseOrder(raw.material);
    const totals = computeItemTotals({
      orderedQuantity: raw.orderedQuantity,
      unitPrice: raw.unitPrice,
      taxPercentage: raw.taxPercentage ?? 0,
    });

    built.push({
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
    });
  }
  return built;
}

/**
 * Creates a Purchase Order (draft or pending_approval).
 * Strictly NEVER modifies inventory (BR-01).
 */
export async function createPurchaseOrder(payload, actor) {
  await ensureUniquePoNumber(payload.poNumber);
  const supplier = await assertSupplierActiveForPurchaseOrder(payload.supplier);
  const items = await buildValidatedItems(payload.items);
  const totals = computeOrderTotals(items);
  const initialStatus = payload.status === 'pending_approval' ? 'pending_approval' : 'draft';

  const po = await PurchaseOrder.create({
    poNumber: payload.poNumber,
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
    history: [
      {
        action: initialStatus === 'pending_approval' ? 'PO_CREATED_AND_SUBMITTED' : 'PO_CREATED',
        fromStatus: null,
        toStatus: initialStatus,
        note: payload.notes ? 'Initial purchase order created.' : '',
        actor: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        timestamp: new Date(),
      },
    ],
  });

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
    PurchaseOrder.find(filter)
      .populate('supplier', 'supplierCode companyName status')
      .sort(sort)
      .skip(skip)
      .limit(limit),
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
  return {
    poId: String(po._id),
    poNumber: po.poNumber,
    status: po.status,
    history: [...(po.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}

/**
 * Updates draft fields OR executes a controlled lifecycle status transition.
 * Strictly blocks unrestricted edits to approved/dispatched/received/cancelled POs.
 * Never mutates inventory (BR-01).
 */
export async function updatePurchaseOrder(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const po = await PurchaseOrder.findById(id);
  if (!po) {
    throw AppError.notFound('Purchase order not found.');
  }

  const fieldKeys = Object.keys(payload).filter(
    (key) => key !== 'status' && key !== 'statusNote'
  );
  const hasFieldEdits = fieldKeys.length > 0;
  const requestedStatus = payload.status;

  if (hasFieldEdits && po.status !== 'draft') {
    throw AppError.unprocessable(
      `Only draft purchase orders can be edited. Current status is "${po.status}".`,
      [{ field: 'status', message: 'Unrestricted edits are not allowed after draft stage.' }],
      'PO_NOT_EDITABLE'
    );
  }

  if (hasFieldEdits && !hasPermission(actor.role, PERMISSIONS.PURCHASE_ORDERS_MANAGE)) {
    throw AppError.forbidden('You do not have permission to edit purchase order details.');
  }

  if (hasFieldEdits) {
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
  }

  if (requestedStatus && requestedStatus !== po.status) {
    const allowed = PO_ALLOWED_TRANSITIONS[po.status] || [];
    if (!allowed.includes(requestedStatus)) {
      throw AppError.unprocessable(
        `Invalid status transition from "${po.status}" to "${requestedStatus}".`,
        [{ field: 'status', message: `Allowed next states: ${allowed.join(', ') || 'none'}.` }],
        'INVALID_STATE_TRANSITION'
      );
    }

    if (requestedStatus === 'approved') {
      if (!hasPermission(actor.role, PERMISSIONS.PURCHASE_ORDERS_APPROVE)) {
        throw AppError.forbidden(
          'Only a Plant Manager or Admin can approve purchase orders.',
          'PO_APPROVAL_FORBIDDEN'
        );
      }
      po.approvedBy = actor.id;
      po.approvedAt = new Date();
    } else if (!hasPermission(actor.role, PERMISSIONS.PURCHASE_ORDERS_MANAGE)) {
      throw AppError.forbidden('You do not have permission to change this purchase order status.');
    }

    const fromStatus = po.status;
    po.status = requestedStatus;
    po.history.push({
      action:
        requestedStatus === 'approved'
          ? 'PO_APPROVED'
          : requestedStatus === 'pending_approval'
            ? 'PO_SUBMITTED'
            : requestedStatus === 'cancelled'
              ? 'PO_CANCELLED'
              : 'PO_RETURNED_TO_DRAFT',
      fromStatus,
      toStatus: requestedStatus,
      note: payload.statusNote ?? '',
      actor: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      timestamp: new Date(),
    });
  } else if (hasFieldEdits) {
    po.history.push({
      action: 'PO_UPDATED',
      fromStatus: po.status,
      toStatus: po.status,
      note: payload.statusNote ?? 'Draft updated.',
      actor: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      timestamp: new Date(),
    });
  }

  po.updatedBy = actor.id;
  await po.save();

  return serializePurchaseOrder(po, { includePricing: true });
}
