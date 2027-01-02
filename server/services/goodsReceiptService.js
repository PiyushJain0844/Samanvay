import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { GateArrival } from '../models/GateArrival.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { postAcceptedGrnToInventory, executeSafely } from './inventoryService.js';
import { syncImpactedReadinessForMaterials } from './workflowSyncService.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { recordAuditLog, safeRecordAuditLog } from './auditService.js';

const EPSILON = 0.0001;

function roundQty(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeGoodsReceipt(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const items = (src.items || []).map((item) => ({
    id: item._id ? String(item._id) : undefined,
    material: item.material ? String(item.material._id ?? item.material) : null,
    materialCodeSnapshot: item.materialCodeSnapshot,
    materialNameSnapshot: item.materialNameSnapshot,
    orderedQuantity: item.orderedQuantity,
    dispatchedQuantity: item.dispatchedQuantity,
    previouslyReceivedQuantity: item.previouslyReceivedQuantity ?? 0,
    currentReceivedQuantity: item.currentReceivedQuantity,
    acceptedQuantity: item.acceptedQuantity,
    rejectedQuantity: item.rejectedQuantity ?? 0,
    damagedQuantity: item.damagedQuantity ?? 0,
    shortQuantity: item.shortQuantity ?? 0,
    excessQuantity: item.excessQuantity ?? 0,
    unitOfMeasurement: item.unitOfMeasurement,
    remarks: item.remarks || '',
  }));

  const totals = items.reduce(
    (acc, item) => ({
      orderedQuantity: roundQty(acc.orderedQuantity + item.orderedQuantity),
      dispatchedQuantity: roundQty(acc.dispatchedQuantity + item.dispatchedQuantity),
      previouslyReceivedQuantity: roundQty(
        acc.previouslyReceivedQuantity + item.previouslyReceivedQuantity
      ),
      currentReceivedQuantity: roundQty(acc.currentReceivedQuantity + item.currentReceivedQuantity),
      acceptedQuantity: roundQty(acc.acceptedQuantity + item.acceptedQuantity),
      rejectedQuantity: roundQty(acc.rejectedQuantity + item.rejectedQuantity),
      damagedQuantity: roundQty(acc.damagedQuantity + item.damagedQuantity),
      shortQuantity: roundQty(acc.shortQuantity + item.shortQuantity),
      excessQuantity: roundQty(acc.excessQuantity + item.excessQuantity),
    }),
    {
      orderedQuantity: 0,
      dispatchedQuantity: 0,
      previouslyReceivedQuantity: 0,
      currentReceivedQuantity: 0,
      acceptedQuantity: 0,
      rejectedQuantity: 0,
      damagedQuantity: 0,
      shortQuantity: 0,
      excessQuantity: 0,
    }
  );

  return {
    id: src.id ?? String(src._id),
    grnNumber: src.grnNumber,
    gateArrival: src.gateArrival ? String(src.gateArrival._id ?? src.gateArrival) : null,
    gateEntryNumberSnapshot: src.gateEntryNumberSnapshot,
    dispatch: src.dispatch ? String(src.dispatch._id ?? src.dispatch) : null,
    dispatchNumberSnapshot: src.dispatchNumberSnapshot,
    purchaseOrder: src.purchaseOrder ? String(src.purchaseOrder._id ?? src.purchaseOrder) : null,
    poNumberSnapshot: src.poNumberSnapshot,
    supplier: src.supplier ? String(src.supplier._id ?? src.supplier) : null,
    supplierCodeSnapshot: src.supplierCodeSnapshot,
    supplierNameSnapshot: src.supplierNameSnapshot,
    receivedDate: src.receivedDate,
    warehouseStaff: src.warehouseStaff ? String(src.warehouseStaff) : null,
    items,
    totals,
    receiptStatus: src.receiptStatus,
    remarks: src.remarks || '',
    postedAt: src.postedAt ?? null,
    postedBy: src.postedBy ? String(src.postedBy) : null,
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

/**
 * Computes previously posted received quantities per material for a PO and for a dispatch.
 */
async function getPreviouslyReceivedMaps(purchaseOrderId, dispatchId, excludeGrnId = null) {
  const query = {
    purchaseOrder: purchaseOrderId,
    receiptStatus: 'posted',
  };
  if (excludeGrnId) {
    query._id = { $ne: excludeGrnId };
  }

  const postedGrns = await GoodsReceipt.find(query);
  const byPoMaterial = new Map();
  const byDispatchMaterial = new Map();

  for (const grn of postedGrns || []) {
    const isSameDispatch = String(grn.dispatch) === String(dispatchId);
    for (const item of grn.items || []) {
      const key = String(item.material);
      byPoMaterial.set(key, roundQty((byPoMaterial.get(key) || 0) + (item.currentReceivedQuantity || 0)));
      if (isSameDispatch) {
        byDispatchMaterial.set(
          key,
          roundQty((byDispatchMaterial.get(key) || 0) + (item.currentReceivedQuantity || 0))
        );
      }
    }
  }

  return { byPoMaterial, byDispatchMaterial };
}

/**
 * Strictly reconciles GRN line items against PO and Dispatch items.
 * Never assumes dispatched quantity was physically received.
 */
function buildAndValidateReceiptItems(inputItems, po, dispatch, prevMaps) {
  const poItemMap = new Map((po.items || []).map((i) => [String(i.material), i]));
  const dispatchItemMap = new Map((dispatch.items || []).map((i) => [String(i.material), i]));

  return inputItems.map((input, idx) => {
    const materialId = String(input.material);
    const poItem = poItemMap.get(materialId);
    const dispatchItem = dispatchItemMap.get(materialId);

    if (!poItem) {
      throw AppError.unprocessable(
        `Item #${idx + 1} does not belong to purchase order ${po.poNumber}.`,
        [{ field: `items.${idx}.material`, message: 'Material not found on purchase order.' }],
        'MATERIAL_PO_MISMATCH'
      );
    }

    if (!dispatchItem) {
      throw AppError.unprocessable(
        `Item #${idx + 1} (${poItem.materialCodeSnapshot}) is not part of dispatch ${dispatch.dispatchNumber}.`,
        [{ field: `items.${idx}.material`, message: 'Material not found on supplier dispatch.' }],
        'MATERIAL_DISPATCH_MISMATCH'
      );
    }

    const currentReceived = roundQty(input.currentReceivedQuantity);
    const accepted = roundQty(input.acceptedQuantity);
    const rejected = roundQty(input.rejectedQuantity ?? 0);
    const damaged = roundQty(input.damagedQuantity ?? 0);
    const breakdownSum = roundQty(accepted + rejected + damaged);

    if (Math.abs(breakdownSum - currentReceived) > EPSILON) {
      throw AppError.unprocessable(
        `Quantity mismatch for ${poItem.materialCodeSnapshot}: accepted (${accepted}) + rejected (${rejected}) + damaged (${damaged}) = ${breakdownSum} must equal physically received (${currentReceived}).`,
        [
          {
            field: `items.${idx}.currentReceivedQuantity`,
            message: 'Accepted + rejected + damaged must equal current physically received quantity.',
          },
        ],
        'QUANTITY_RECONCILIATION_ERROR'
      );
    }

    const previouslyReceivedForPo = roundQty(prevMaps.byPoMaterial.get(materialId) || 0);
    const previouslyReceivedForDispatch = roundQty(prevMaps.byDispatchMaterial.get(materialId) || 0);
    const remainingExpectedForDispatch = Math.max(
      0,
      roundQty(dispatchItem.dispatchedQuantity - previouslyReceivedForDispatch)
    );

    const computedShort = Math.max(0, roundQty(remainingExpectedForDispatch - currentReceived));
    const computedExcess = Math.max(0, roundQty(currentReceived - remainingExpectedForDispatch));

    const shortQuantity =
      input.shortQuantity !== undefined ? roundQty(input.shortQuantity) : computedShort;
    const excessQuantity =
      input.excessQuantity !== undefined ? roundQty(input.excessQuantity) : computedExcess;

    if (shortQuantity > 0 && excessQuantity > 0) {
      throw AppError.unprocessable(
        `Item ${poItem.materialCodeSnapshot} cannot have both short and excess quantities simultaneously.`,
        [{ field: `items.${idx}.shortQuantity`, message: 'Short and excess are mutually exclusive.' }],
        'QUANTITY_RECONCILIATION_ERROR'
      );
    }

    if (
      Math.abs(shortQuantity - computedShort) > EPSILON ||
      Math.abs(excessQuantity - computedExcess) > EPSILON
    ) {
      throw AppError.unprocessable(
        `Short/excess mismatch for ${poItem.materialCodeSnapshot}: expected remaining ${remainingExpectedForDispatch}, received ${currentReceived} (expected short=${computedShort}, excess=${computedExcess}).`,
        [
          {
            field: `items.${idx}.shortQuantity`,
            message: `Reconcile against remaining expected dispatch quantity (${remainingExpectedForDispatch}).`,
          },
        ],
        'QUANTITY_RECONCILIATION_ERROR'
      );
    }

    return {
      material: poItem.material,
      materialCodeSnapshot: poItem.materialCodeSnapshot,
      materialNameSnapshot: poItem.materialNameSnapshot,
      orderedQuantity: poItem.orderedQuantity,
      dispatchedQuantity: dispatchItem.dispatchedQuantity,
      previouslyReceivedQuantity: previouslyReceivedForPo,
      currentReceivedQuantity: currentReceived,
      acceptedQuantity: accepted,
      rejectedQuantity: rejected,
      damagedQuantity: damaged,
      shortQuantity,
      excessQuantity,
      unitOfMeasurement: poItem.unitOfMeasurement,
      remarks: input.remarks || '',
    };
  });
}

/**
 * Prepares a draft Goods Receipt linked to a verified Gate Arrival.
 * IMPORTANT (BR-04 / BR-09): Creating a GRN NEVER increases inventory.
 */
export async function createGoodsReceipt(payload, actor) {
  const existingGrn = await GoodsReceipt.findOne({ grnNumber: payload.grnNumber });
  if (existingGrn) {
    throw AppError.conflict(
      'A goods receipt with this GRN number already exists.',
      [{ field: 'grnNumber', message: 'GRN number must be unique.' }],
      'DUPLICATE_GRN_NUMBER'
    );
  }

  const gateArrival = await GateArrival.findById(payload.gateArrival);
  if (!gateArrival) {
    throw AppError.notFound('Referenced gate arrival record not found.');
  }

  if (gateArrival.verificationStatus !== 'verified') {
    throw AppError.unprocessable(
      'Goods receipt can only be created for a gate-verified arrival.',
      [
        {
          field: 'gateArrival',
          message: `Current gate verification status is "${gateArrival.verificationStatus}".`,
        },
      ],
      'GATE_NOT_VERIFIED'
    );
  }

  const [dispatch, po] = await Promise.all([
    SupplierDispatch.findById(gateArrival.dispatch),
    PurchaseOrder.findById(gateArrival.purchaseOrder),
  ]);

  if (!dispatch) {
    throw AppError.notFound('Linked supplier dispatch not found.');
  }
  if (!po) {
    throw AppError.notFound('Linked purchase order not found.');
  }

  const prevMaps = await getPreviouslyReceivedMaps(po._id, dispatch._id);
  const validatedItems = buildAndValidateReceiptItems(payload.items, po, dispatch, prevMaps);
  const now = new Date();

  const grn = await GoodsReceipt.create({
    grnNumber: payload.grnNumber,
    gateArrival: gateArrival._id,
    gateEntryNumberSnapshot: gateArrival.gateEntryNumber,
    dispatch: dispatch._id,
    dispatchNumberSnapshot: dispatch.dispatchNumber,
    purchaseOrder: po._id,
    poNumberSnapshot: po.poNumber,
    supplier: po.supplier,
    supplierCodeSnapshot: po.supplierCodeSnapshot,
    supplierNameSnapshot: po.supplierNameSnapshot,
    receivedDate: payload.receivedDate || now,
    warehouseStaff: actor.id,
    items: validatedItems,
    receiptStatus: 'draft',
    remarks: payload.remarks || '',
    createdBy: actor.id,
    updatedBy: actor.id,
    history: [
      {
        action: 'GRN_CREATED',
        previousStatus: null,
        newStatus: 'draft',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.remarks || 'Draft goods receipt prepared from verified gate arrival.',
        timestamp: now,
      },
    ],
  });

  await safeRecordAuditLog({
    eventType: 'warehouse',
    module: 'goods_receipts',
    action: 'GRN_CREATED',
    actor,
    entityType: 'GoodsReceipt',
    entityId: grn._id,
    entityReference: grn.grnNumber,
    newValues: {
      grnNumber: grn.grnNumber,
      poNumber: grn.poNumberSnapshot,
      receiptStatus: grn.receiptStatus,
      itemCount: grn.items?.length || 0,
    },
    description: `Draft Goods Receipt ${grn.grnNumber} prepared for ${grn.poNumberSnapshot}.`,
  });

  return serializeGoodsReceipt(grn);
}

export async function listGoodsReceipts(query = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    receiptStatus,
    purchaseOrder,
    gateArrival,
    supplier,
    fromDate,
    toDate,
  } = query;

  const filter = {};
  if (receiptStatus) filter.receiptStatus = receiptStatus;
  if (purchaseOrder) filter.purchaseOrder = purchaseOrder;
  if (gateArrival) filter.gateArrival = gateArrival;
  if (supplier) filter.supplier = supplier;
  if (fromDate || toDate) {
    filter.receivedDate = {};
    if (fromDate) filter.receivedDate.$gte = new Date(fromDate);
    if (toDate) filter.receivedDate.$lte = new Date(toDate);
  }
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { grnNumber: rx },
      { gateEntryNumberSnapshot: rx },
      { dispatchNumberSnapshot: rx },
      { poNumberSnapshot: rx },
      { supplierNameSnapshot: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    GoodsReceipt.find(filter).sort({ receivedDate: -1 }).skip(skip).limit(limit),
    GoodsReceipt.countDocuments(filter),
  ]);

  return {
    goodsReceipts: items.map(serializeGoodsReceipt),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getGoodsReceiptById(id) {
  assertValidObjectId(id, 'id');
  const grn = await GoodsReceipt.findById(id);
  if (!grn) {
    throw AppError.notFound('Goods receipt not found.');
  }
  return serializeGoodsReceipt(grn);
}

export async function updateGoodsReceipt(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const grn = await GoodsReceipt.findById(id);
  if (!grn) {
    throw AppError.notFound('Goods receipt not found.');
  }

  if (grn.receiptStatus === 'posted' || grn.receiptStatus === 'cancelled') {
    throw AppError.unprocessable(
      `Goods receipt in status "${grn.receiptStatus}" cannot be modified.`,
      [],
      'GRN_LOCKED'
    );
  }

  if (payload.items) {
    const [dispatch, po] = await Promise.all([
      SupplierDispatch.findById(grn.dispatch),
      PurchaseOrder.findById(grn.purchaseOrder),
    ]);
    if (!dispatch || !po) {
      throw AppError.notFound('Linked dispatch or purchase order record not found.');
    }
    const prevMaps = await getPreviouslyReceivedMaps(po._id, dispatch._id, grn._id);
    grn.items = buildAndValidateReceiptItems(payload.items, po, dispatch, prevMaps);
  }

  const previousStatus = grn.receiptStatus;
  if (payload.receivedDate !== undefined) grn.receivedDate = payload.receivedDate;
  if (payload.receiptStatus !== undefined) grn.receiptStatus = payload.receiptStatus;
  if (payload.remarks !== undefined) grn.remarks = payload.remarks;

  const now = new Date();
  grn.updatedBy = actor.id;
  if (!Array.isArray(grn.history)) grn.history = [];
  grn.history.push({
    action: payload.receiptStatus === 'cancelled' ? 'GRN_CANCELLED' : 'GRN_UPDATED',
    previousStatus,
    newStatus: grn.receiptStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.remarks || 'Goods receipt updated.',
    timestamp: now,
  });

  await grn.save();
  return serializeGoodsReceipt(grn);
}

/**
 * Posts a Goods Receipt idempotently.
 * - Prevents duplicate posting via atomic conditional update (BR-06).
 * - Updates PO item-level received/accepted counters and evidence-driven PO status.
 * - Does NOT directly modify inventoryBalances or stockTransactions here (BR-10):
 *   accepted quantities from posted GRNs feed the subsequent Inventory Posting workflow.
 */
export async function postGoodsReceipt(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const existing = await GoodsReceipt.findById(id);
  if (!existing) {
    throw AppError.notFound('Goods receipt not found.');
  }

  if (existing.receiptStatus === 'posted') {
    throw AppError.conflict(
      'This goods receipt has already been posted and cannot be posted again.',
      [],
      'DUPLICATE_GRN_POSTING'
    );
  }

  if (existing.receiptStatus === 'cancelled') {
    throw AppError.unprocessable(
      'A cancelled goods receipt cannot be posted.',
      [],
      'GRN_NOT_POSTABLE'
    );
  }

  const gateArrival = await GateArrival.findById(existing.gateArrival);
  if (!gateArrival || gateArrival.verificationStatus !== 'verified') {
    throw AppError.unprocessable(
      'Referenced gate arrival is not verified.',
      [],
      'GATE_NOT_VERIFIED'
    );
  }

  const now = new Date();
  const previousStatus = existing.receiptStatus;

  const { posted, inventoryResult } = await executeSafely(async (session) => {
    const sessionOpt = session ? { session } : {};

    const lockedGrn = await GoodsReceipt.findOneAndUpdate(
      { _id: id, receiptStatus: { $in: ['draft', 'under_verification'] } },
      {
        $set: {
          receiptStatus: 'posted',
          postedAt: now,
          postedBy: actor.id,
          updatedBy: actor.id,
        },
        $push: {
          history: {
            action: 'GRN_POSTED',
            previousStatus,
            newStatus: 'posted',
            performedBy: actor.id,
            actorName: actor.fullName || '',
            actorRole: actor.role || '',
            reason:
              payload?.comment ||
              'Goods receipt posted. Accepted quantities eligible for inventory posting.',
            timestamp: now,
          },
        },
      },
      { new: true, ...sessionOpt }
    );

    if (!lockedGrn) {
      throw AppError.conflict(
        'Goods receipt was already posted concurrently.',
        [],
        'DUPLICATE_GRN_POSTING'
      );
    }

    // Update PO aggregate received/accepted counters and evidence-driven receipt status
    const po = await PurchaseOrder.findById(lockedGrn.purchaseOrder, null, sessionOpt);
    if (po) {
      const grnItemMap = new Map(lockedGrn.items.map((i) => [String(i.material), i]));
      let allFullyReceived = true;
      let anyReceived = false;

      for (const poItem of po.items) {
        const match = grnItemMap.get(String(poItem.material));
        if (match) {
          poItem.receivedQuantity = roundQty(
            (poItem.receivedQuantity || 0) + (match.currentReceivedQuantity || 0)
          );
          poItem.acceptedQuantity = roundQty(
            (poItem.acceptedQuantity || 0) + (match.acceptedQuantity || 0)
          );
        }
        if ((poItem.receivedQuantity || 0) > 0) anyReceived = true;
        if ((poItem.receivedQuantity || 0) < poItem.orderedQuantity - EPSILON) {
          allFullyReceived = false;
        }
      }

      const prevPoStatus = po.status;
      if (
        anyReceived &&
        ['approved', 'partially_dispatched', 'dispatched', 'partially_received'].includes(po.status)
      ) {
        const nextPoStatus = allFullyReceived ? 'received' : 'partially_received';
        po.status = nextPoStatus;
        po.updatedBy = actor.id;
        if (Array.isArray(po.history)) {
          po.history.push({
            action: allFullyReceived ? 'PO_RECEIVED' : 'PO_PARTIALLY_RECEIVED',
            fromStatus: prevPoStatus,
            toStatus: nextPoStatus,
            note: `Updated from posted GRN ${lockedGrn.grnNumber}.`,
            actor: actor.id,
            actorName: actor.fullName || '',
            actorRole: actor.role || '',
            timestamp: now,
          });
        }
      }
      await po.save(sessionOpt);
    }

    // Post ONLY accepted quantities from this posted GRN into inventory + immutable ledger
    const invRes = await postAcceptedGrnToInventory(lockedGrn, actor, {
      warehouseLocation: payload?.warehouseLocation || 'MAIN',
      postedAt: now,
      ...(session ? { session } : {}),
    });

    const auditEntry = {
      eventType: 'warehouse',
      module: 'goods_receipts',
      action: 'GRN_POSTED',
      actor,
      entityType: 'GoodsReceipt',
      entityId: lockedGrn._id,
      entityReference: lockedGrn.grnNumber,
      previousValues: { receiptStatus: previousStatus },
      newValues: {
        receiptStatus: 'posted',
        postedAt: now,
        warehouseLocation: invRes.warehouseLocation,
        postedTransactions: invRes.postedTransactions?.length || 0,
      },
      description: `Goods Receipt ${lockedGrn.grnNumber} posted; accepted stock credited to inventory.`,
    };
    if (session) {
      await recordAuditLog(auditEntry, { session });
    } else {
      await safeRecordAuditLog(auditEntry);
    }

    return { posted: lockedGrn, inventoryResult: invRes };
  });

  // Post-commit reactive Production Readiness & Material Shortage sync
  const acceptedMaterialIds = (posted.items || [])
    .filter((i) => roundQty(i.acceptedQuantity) > 0)
    .map((i) => i.material);
  await syncImpactedReadinessForMaterials(acceptedMaterialIds, actor, {
    requireConnectedDb: true,
  });

  return {
    ...serializeGoodsReceipt(posted),
    inventoryPosting: inventoryResult,
  };
}

export async function getGoodsReceiptHistory(id) {
  assertValidObjectId(id, 'id');
  const grn = await GoodsReceipt.findById(id).select('grnNumber receiptStatus history');
  if (!grn) {
    throw AppError.notFound('Goods receipt not found.');
  }

  return {
    goodsReceiptId: String(grn._id),
    grnNumber: grn.grnNumber,
    receiptStatus: grn.receiptStatus,
    history: [...(grn.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}
