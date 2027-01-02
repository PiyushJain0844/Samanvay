import mongoose from 'mongoose';
import { StockReservation } from '../models/StockReservation.js';
import { Material } from '../models/Material.js';
import {
  applyStockMovement,
  executeSafely,
  serializeInventory,
  serializeTransaction,
} from './inventoryService.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { syncImpactedReadinessForMaterials } from './workflowSyncService.js';

const EPSILON = 0.0001;

function roundQty(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeReservation(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const reserved = roundQty(src.reservedQuantity);
  const consumed = roundQty(src.consumedQuantity);
  const released = roundQty(src.releasedQuantity);
  const remainingQuantity = Math.max(0, roundQty(reserved - consumed - released));

  return {
    id: src.id ?? String(src._id),
    reservationNumber: src.reservationNumber,
    material: src.material ? String(src.material._id ?? src.material) : null,
    materialCodeSnapshot: src.materialCodeSnapshot,
    materialNameSnapshot: src.materialNameSnapshot,
    unitOfMeasurement: src.unitOfMeasurement,
    productionRequirement: src.productionRequirement
      ? String(src.productionRequirement._id ?? src.productionRequirement)
      : null,
    requirementNumberSnapshot: src.requirementNumberSnapshot || '',
    reservedQuantity: reserved,
    consumedQuantity: consumed,
    releasedQuantity: released,
    remainingQuantity,
    warehouseLocation: src.warehouseLocation,
    reservationStatus: src.reservationStatus,
    reservedBy: src.reservedBy ? String(src.reservedBy) : null,
    reservedAt: src.reservedAt,
    releasedAt: src.releasedAt ?? null,
    remarks: src.remarks || '',
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

/**
 * Reserves freely available inventory for a production requirement.
 * Total physical quantity stays UNCHANGED; reserved increases; available decreases.
 */
export async function createReservation(payload, actor) {
  const existingNum = await StockReservation.findOne({
    reservationNumber: payload.reservationNumber,
  });
  if (existingNum) {
    throw AppError.conflict(
      'A stock reservation with this number already exists.',
      [{ field: 'reservationNumber', message: 'Reservation number must be unique.' }],
      'DUPLICATE_RESERVATION_NUMBER'
    );
  }

  if (payload.idempotencyKey) {
    const dupKey = await StockReservation.findOne({ idempotencyKey: payload.idempotencyKey });
    if (dupKey) {
      throw AppError.conflict(
        'Duplicate reservation request detected.',
        [{ field: 'idempotencyKey', message: 'Reservation already processed.' }],
        'DUPLICATE_RESERVATION'
      );
    }
  }

  // Forward-compatible check: verify DB existence once ProductionRequirement model is registered
  const ProductionReqModel = mongoose.models.ProductionRequirement;
  let requirementSnapshot = payload.requirementNumberSnapshot || '';
  if (ProductionReqModel) {
    const reqDoc = await ProductionReqModel.findById(payload.productionRequirement);
    if (!reqDoc) {
      throw AppError.notFound('Referenced production requirement not found.');
    }
    requirementSnapshot = requirementSnapshot || reqDoc.requirementNumber || '';
  }

  const material = await Material.findById(payload.material);
  if (!material) {
    throw AppError.notFound('Referenced material not found.');
  }

  const qty = roundQty(payload.reservedQuantity);
  const location = String(payload.warehouseLocation || 'MAIN').trim().toUpperCase();
  const now = new Date();
  const reservationId = new mongoose.Types.ObjectId();

  const result = await executeSafely(async (session) => {
    const { balance, transaction } = await applyStockMovement(
      {
        materialId: material._id,
        materialCodeSnapshot: material.materialCode,
        materialNameSnapshot: material.materialName,
        unitOfMeasurement: material.unitOfMeasurement,
        warehouseLocation: location,
        transactionType: 'reservation',
        referenceType: 'production_requirement',
        referenceId: payload.productionRequirement,
        referenceNumber: payload.reservationNumber,
        quantity: qty,
        remarks: payload.remarks || `Reserved for requirement ${requirementSnapshot || payload.productionRequirement}.`,
        idempotencyKey: `RES:${reservationId}:INIT`,
        actor,
        transactionDate: now,
      },
      session
    );

    const sessionOpt = session ? { session } : {};
    if (payload.idempotencyKey) {
      const existingByKey = await StockReservation.findOne(
        { idempotencyKey: payload.idempotencyKey },
        null,
        sessionOpt
      );
      if (existingByKey) {
        throw AppError.conflict(
          'Duplicate reservation request detected.',
          [{ field: 'idempotencyKey', message: 'Reservation already processed.' }],
          'DUPLICATE_RESERVATION'
        );
      }
    }

    let doc;
    try {
      const created = await StockReservation.create(
        [
          {
            _id: reservationId,
            reservationNumber: payload.reservationNumber,
            material: material._id,
            materialCodeSnapshot: material.materialCode,
            materialNameSnapshot: material.materialName,
            unitOfMeasurement: material.unitOfMeasurement,
            productionRequirement: payload.productionRequirement,
            requirementNumberSnapshot: requirementSnapshot,
            reservedQuantity: qty,
            consumedQuantity: 0,
            releasedQuantity: 0,
            warehouseLocation: location,
            reservationStatus: 'reserved',
            reservedBy: actor.id,
            reservedAt: now,
            remarks: payload.remarks || '',
            ...(payload.idempotencyKey ? { idempotencyKey: payload.idempotencyKey } : {}),
            history: [
              {
                action: 'STOCK_RESERVED',
                previousStatus: null,
                newStatus: 'reserved',
                quantity: qty,
                performedBy: actor.id,
                actorName: actor.fullName || '',
                actorRole: actor.role || '',
                reason: payload.remarks || 'Stock reserved against available inventory.',
                timestamp: now,
              },
            ],
          },
        ],
        sessionOpt
      );
      doc = Array.isArray(created) ? created[0] : created;
    } catch (err) {
      if (err?.code === 11000) {
        throw AppError.conflict(
          'Duplicate stock reservation detected.',
          [],
          'DUPLICATE_RESERVATION'
        );
      }
      throw err;
    }

    return {
      reservation: serializeReservation(doc),
      inventory: serializeInventory(balance, material),
      transaction: serializeTransaction(transaction),
    };
  });

  await syncImpactedReadinessForMaterials([material._id], actor, { requireConnectedDb: true });
  return result;
}

export async function listReservations(query = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    material,
    productionRequirement,
    reservationStatus,
    warehouseLocation,
  } = query;

  const filter = {};
  if (material) filter.material = material;
  if (productionRequirement) filter.productionRequirement = productionRequirement;
  if (reservationStatus) filter.reservationStatus = reservationStatus;
  if (warehouseLocation) filter.warehouseLocation = warehouseLocation.toUpperCase();
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { reservationNumber: rx },
      { materialCodeSnapshot: rx },
      { materialNameSnapshot: rx },
      { requirementNumberSnapshot: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    StockReservation.find(filter).sort({ reservedAt: -1 }).skip(skip).limit(limit),
    StockReservation.countDocuments(filter),
  ]);

  return {
    reservations: items.map(serializeReservation),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getReservationById(id) {
  assertValidObjectId(id, 'id');
  const res = await StockReservation.findById(id);
  if (!res) throw AppError.notFound('Stock reservation not found.');
  return serializeReservation(res);
}

/**
 * Releases reserved quantity back to freely available stock.
 * Total physical quantity stays UNCHANGED; reserved decreases; available increases.
 */
export async function releaseReservation(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const reservation = await StockReservation.findById(id);
  if (!reservation) throw AppError.notFound('Stock reservation not found.');

  const remaining = roundQty(
    reservation.reservedQuantity - reservation.consumedQuantity - reservation.releasedQuantity
  );
  const qty = roundQty(payload.quantity);

  if (remaining <= EPSILON) {
    throw AppError.unprocessable(
      'No remaining reserved quantity available to release.',
      [],
      'RESERVATION_EXHAUSTED'
    );
  }
  if (qty > remaining + EPSILON) {
    throw AppError.unprocessable(
      `Release quantity (${qty}) exceeds remaining reserved quantity (${remaining}).`,
      [{ field: 'quantity', message: 'Exceeds remaining reservation balance.' }],
      'INVALID_RELEASE_QUANTITY'
    );
  }

  const now = new Date();
  const prevStatus = reservation.reservationStatus;
  const prevReleased = roundQty(reservation.releasedQuantity);
  const prevConsumed = roundQty(reservation.consumedQuantity);
  const nextReleased = roundQty(prevReleased + qty);
  const nextRemaining = Math.max(0, roundQty(reservation.reservedQuantity - prevConsumed - nextReleased));
  const nextStatus =
    nextRemaining <= EPSILON
      ? prevConsumed <= EPSILON
        ? 'released'
        : 'partially_released'
      : 'partially_released';

  const result = await executeSafely(async (session) => {
    const { balance, transaction } = await applyStockMovement(
      {
        materialId: reservation.material,
        materialCodeSnapshot: reservation.materialCodeSnapshot,
        materialNameSnapshot: reservation.materialNameSnapshot,
        unitOfMeasurement: reservation.unitOfMeasurement,
        warehouseLocation: reservation.warehouseLocation,
        transactionType: 'reservation_release',
        referenceType: 'production_requirement',
        referenceId: reservation.productionRequirement,
        referenceNumber: reservation.reservationNumber,
        quantity: qty,
        remarks: payload.remarks || `Released from reservation ${reservation.reservationNumber}.`,
        idempotencyKey: payload.idempotencyKey,
        actor,
        transactionDate: now,
      },
      session
    );

    const historyEntry = {
      action: 'STOCK_RELEASED',
      previousStatus: prevStatus,
      newStatus: nextStatus,
      quantity: qty,
      performedBy: actor.id,
      actorName: actor.fullName || '',
      actorRole: actor.role || '',
      reason: payload.remarks || 'Reserved stock released back to available.',
      timestamp: now,
    };

    const sessionOpt = session ? { session } : {};
    const useAtomicUpdate =
      typeof StockReservation.findOneAndUpdate?.getMockImplementation === 'function' ||
      Boolean(StockReservation.findOneAndUpdate?.mock) ||
      mongoose.connection?.readyState === 1;

    let updatedRes = reservation;
    if (useAtomicUpdate) {
      updatedRes = await StockReservation.findOneAndUpdate(
        {
          _id: reservation._id,
          releasedQuantity: prevReleased,
          consumedQuantity: prevConsumed,
        },
        {
          $set: {
            releasedQuantity: nextReleased,
            reservationStatus: nextStatus,
            ...(nextRemaining <= EPSILON ? { releasedAt: now } : {}),
          },
          $push: { history: historyEntry },
        },
        { new: true, runValidators: true, ...sessionOpt }
      );
      if (!updatedRes) {
        throw AppError.conflict(
          'Stock reservation was modified concurrently by another operation. Please retry.',
          [],
          'RESERVATION_CONFLICT'
        );
      }
    } else {
      reservation.releasedQuantity = nextReleased;
      reservation.reservationStatus = nextStatus;
      if (nextRemaining <= EPSILON) reservation.releasedAt = now;
      if (!Array.isArray(reservation.history)) reservation.history = [];
      reservation.history.push(historyEntry);
      await reservation.save(sessionOpt);
    }

    return {
      reservation: serializeReservation(updatedRes),
      inventory: serializeInventory(balance),
      transaction: serializeTransaction(transaction),
    };
  });

  await syncImpactedReadinessForMaterials([reservation.material], actor, { requireConnectedDb: true });
  return result;
}

/**
 * Consumes reserved stock for production.
 * Total physical quantity DECREASES; reserved quantity DECREASES; available unchanged.
 */
export async function consumeReservation(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const reservation = await StockReservation.findById(id);
  if (!reservation) throw AppError.notFound('Stock reservation not found.');

  const remaining = roundQty(
    reservation.reservedQuantity - reservation.consumedQuantity - reservation.releasedQuantity
  );
  const qty = roundQty(payload.quantity);

  if (remaining <= EPSILON) {
    throw AppError.unprocessable(
      'No remaining reserved quantity available to consume.',
      [],
      'RESERVATION_EXHAUSTED'
    );
  }
  if (qty > remaining + EPSILON) {
    throw AppError.unprocessable(
      `Consume quantity (${qty}) exceeds remaining reserved quantity (${remaining}).`,
      [{ field: 'quantity', message: 'Exceeds remaining reservation balance.' }],
      'INVALID_CONSUME_QUANTITY'
    );
  }

  const now = new Date();
  const prevStatus = reservation.reservationStatus;
  const prevConsumed = roundQty(reservation.consumedQuantity);
  const prevReleased = roundQty(reservation.releasedQuantity);
  const nextConsumed = roundQty(prevConsumed + qty);
  const nextRemaining = Math.max(0, roundQty(reservation.reservedQuantity - nextConsumed - prevReleased));
  const nextStatus = nextRemaining <= EPSILON ? 'fully_consumed' : 'partially_consumed';

  return executeSafely(async (session) => {
    const { balance, transaction } = await applyStockMovement(
      {
        materialId: reservation.material,
        materialCodeSnapshot: reservation.materialCodeSnapshot,
        materialNameSnapshot: reservation.materialNameSnapshot,
        unitOfMeasurement: reservation.unitOfMeasurement,
        warehouseLocation: reservation.warehouseLocation,
        transactionType: 'consumption',
        referenceType: 'production_requirement',
        referenceId: reservation.productionRequirement,
        referenceNumber: reservation.reservationNumber,
        quantity: qty,
        remarks: payload.remarks || `Consumed from reservation ${reservation.reservationNumber}.`,
        idempotencyKey: payload.idempotencyKey,
        consumeFromReserved: true,
        actor,
        transactionDate: now,
      },
      session
    );

    const historyEntry = {
      action: 'STOCK_CONSUMED',
      previousStatus: prevStatus,
      newStatus: nextStatus,
      quantity: qty,
      performedBy: actor.id,
      actorName: actor.fullName || '',
      actorRole: actor.role || '',
      reason: payload.remarks || 'Reserved stock consumed for production.',
      timestamp: now,
    };

    const sessionOpt = session ? { session } : {};
    const useAtomicUpdate =
      typeof StockReservation.findOneAndUpdate?.getMockImplementation === 'function' ||
      Boolean(StockReservation.findOneAndUpdate?.mock) ||
      mongoose.connection?.readyState === 1;

    let updatedRes = reservation;
    if (useAtomicUpdate) {
      updatedRes = await StockReservation.findOneAndUpdate(
        {
          _id: reservation._id,
          consumedQuantity: prevConsumed,
          releasedQuantity: prevReleased,
        },
        {
          $set: {
            consumedQuantity: nextConsumed,
            reservationStatus: nextStatus,
          },
          $push: { history: historyEntry },
        },
        { new: true, runValidators: true, ...sessionOpt }
      );
      if (!updatedRes) {
        throw AppError.conflict(
          'Stock reservation was modified concurrently by another operation. Please retry.',
          [],
          'RESERVATION_CONFLICT'
        );
      }
    } else {
      reservation.consumedQuantity = nextConsumed;
      reservation.reservationStatus = nextStatus;
      if (!Array.isArray(reservation.history)) reservation.history = [];
      reservation.history.push(historyEntry);
      await reservation.save(sessionOpt);
    }

    return {
      reservation: serializeReservation(updatedRes),
      inventory: serializeInventory(balance),
      transaction: serializeTransaction(transaction),
    };
  });
}

export async function getReservationHistory(id) {
  assertValidObjectId(id, 'id');
  const res = await StockReservation.findById(id).select(
    'reservationNumber reservationStatus history'
  );
  if (!res) throw AppError.notFound('Stock reservation not found.');

  return {
    reservationId: String(res._id),
    reservationNumber: res.reservationNumber,
    reservationStatus: res.reservationStatus,
    history: [...(res.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
  };
}
