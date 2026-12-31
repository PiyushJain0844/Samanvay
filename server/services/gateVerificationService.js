import { GateArrival } from '../models/GateArrival.js';
import { GateVerification } from '../models/GateVerification.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeGateArrival(arrival) {
  if (!arrival) return null;
  const src = typeof arrival.toObject === 'function' ? arrival.toObject() : arrival;
  return {
    id: src.id ?? String(src._id),
    gateEntryNumber: src.gateEntryNumber,
    dispatch: src.dispatch ? String(src.dispatch._id ?? src.dispatch) : null,
    dispatchNumberSnapshot: src.dispatchNumberSnapshot || '',
    purchaseOrder: src.purchaseOrder ? String(src.purchaseOrder._id ?? src.purchaseOrder) : null,
    poNumberSnapshot: src.poNumberSnapshot,
    supplier: src.supplier ? String(src.supplier._id ?? src.supplier) : null,
    supplierCodeSnapshot: src.supplierCodeSnapshot,
    supplierNameSnapshot: src.supplierNameSnapshot,
    vehicleNumber: src.vehicleNumber,
    driverName: src.driverName || '',
    driverPhone: src.driverPhone || '',
    expectedPackages: src.expectedPackages ?? 0,
    arrivalTime: src.arrivalTime,
    dockAssigned: src.dockAssigned || '',
    status: src.status,
    verificationStatus: src.verificationStatus,
    latestVerification: src.latestVerification ? String(src.latestVerification) : null,
    forwardedToWarehouseAt: src.forwardedToWarehouseAt ?? null,
    forwardedBy: src.forwardedBy ? String(src.forwardedBy) : null,
    remarks: src.remarks || '',
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

export function serializeVerification(verif) {
  if (!verif) return null;
  const src = typeof verif.toObject === 'function' ? verif.toObject() : verif;
  return {
    id: src.id ?? String(src._id),
    gateArrival: src.gateArrival ? String(src.gateArrival._id ?? src.gateArrival) : null,
    verifiedBy: src.verifiedBy ? String(src.verifiedBy) : null,
    verifierName: src.verifierName || '',
    verifierRole: src.verifierRole || '',
    verificationDate: src.verificationDate,
    vehicleNumberVerified: Boolean(src.vehicleNumberVerified),
    supplierVerified: Boolean(src.supplierVerified),
    dispatchRefVerified: Boolean(src.dispatchRefVerified),
    purchaseOrderRefVerified: Boolean(src.purchaseOrderRefVerified),
    driverDetailsVerified: Boolean(src.driverDetailsVerified),
    documentsVerified: {
      invoiceAvailable: Boolean(src.documentsVerified?.invoiceAvailable),
      challanAvailable: Boolean(src.documentsVerified?.challanAvailable),
      eWayBillApplicable: Boolean(src.documentsVerified?.eWayBillApplicable),
      eWayBillAvailable: Boolean(src.documentsVerified?.eWayBillAvailable),
    },
    packageCount: src.packageCount ?? 0,
    conditionRemarks: src.conditionRemarks || '',
    discrepancies: Array.isArray(src.discrepancies) ? src.discrepancies : [],
    verificationStatus: src.verificationStatus,
    rejectionReason: src.rejectionReason || '',
    history: [...(src.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

function appendMissingDocumentDiscrepancies(discrepancies, docs) {
  const result = [...(discrepancies || [])];
  if (!docs) return result;
  const hasTypeMsg = (keyword) =>
    result.some(
      (item) =>
        item.type === 'missing_document' &&
        item.description.toLowerCase().includes(keyword.toLowerCase())
    );

  if (!docs.invoiceAvailable && !hasTypeMsg('invoice')) {
    result.push({
      type: 'missing_document',
      description: 'Supplier invoice document missing at gate arrival.',
      severity: 'high',
    });
  }
  if (!docs.challanAvailable && !hasTypeMsg('challan')) {
    result.push({
      type: 'missing_document',
      description: 'Delivery challan document missing at gate arrival.',
      severity: 'high',
    });
  }
  if (docs.eWayBillApplicable && !docs.eWayBillAvailable && !hasTypeMsg('e-way')) {
    result.push({
      type: 'missing_document',
      description: 'Applicable e-way bill missing at gate arrival.',
      severity: 'high',
    });
  }
  return result;
}

function assertCompleteForVerifiedStatus(payload) {
  const missing = [];
  if (!payload.vehicleNumberVerified) missing.push('Vehicle registration verification');
  if (!payload.supplierVerified) missing.push('Supplier identity verification');
  if (!payload.documentsVerified?.invoiceAvailable) missing.push('Supplier invoice');
  if (!payload.documentsVerified?.challanAvailable) missing.push('Delivery challan');
  if (
    payload.documentsVerified?.eWayBillApplicable &&
    !payload.documentsVerified?.eWayBillAvailable
  ) {
    missing.push('E-way bill');
  }

  if (missing.length > 0) {
    throw AppError.unprocessable(
      `Cannot mark gate arrival as verified. Missing required items: ${missing.join(', ')}.`,
      missing.map((item) => ({ field: 'documentsVerified', message: `${item} is required.` })),
      'VERIFICATION_INCOMPLETE'
    );
  }
}

/**
 * Logs a vehicle gate arrival linked to an existing Supplier Dispatch.
 * Strictly NEVER modifies inventory (BR-03).
 */
export async function createGateArrival(payload, actor) {
  const existingEntry = await GateArrival.findOne({ gateEntryNumber: payload.gateEntryNumber });
  if (existingEntry) {
    throw AppError.conflict(
      'A gate arrival with this entry number already exists.',
      [{ field: 'gateEntryNumber', message: 'Gate entry number must be unique.' }],
      'DUPLICATE_GATE_ENTRY'
    );
  }

  const dispatch = await SupplierDispatch.findById(payload.dispatch);
  if (!dispatch) {
    throw AppError.notFound('Referenced supplier dispatch not found.');
  }

  if (!['prepared', 'in_transit', 'delayed'].includes(dispatch.dispatchStatus)) {
    throw AppError.unprocessable(
      `Cannot log arrival for dispatch in status "${dispatch.dispatchStatus}".`,
      [],
      'DISPATCH_NOT_ARRIVABLE'
    );
  }

  const now = new Date();
  const arrival = await GateArrival.create({
    gateEntryNumber: payload.gateEntryNumber,
    dispatch: dispatch._id,
    dispatchNumberSnapshot: dispatch.dispatchNumber,
    purchaseOrder: dispatch.purchaseOrder,
    poNumberSnapshot: dispatch.poNumberSnapshot,
    supplier: dispatch.supplier,
    supplierCodeSnapshot: dispatch.supplierCodeSnapshot,
    supplierNameSnapshot: dispatch.supplierNameSnapshot,
    vehicleNumber: payload.vehicleNumber || dispatch.vehicleNumber,
    driverName: payload.driverName ?? dispatch.driverName ?? '',
    driverPhone: payload.driverPhone ?? dispatch.driverPhone ?? '',
    expectedPackages: dispatch.totalPackages ?? 0,
    arrivalTime: now,
    dockAssigned: payload.dockAssigned ?? '',
    status: 'arrived',
    verificationStatus: 'pending',
    remarks: payload.remarks ?? '',
    createdBy: actor.id,
    updatedBy: actor.id,
  });

  // Reflect physical arrival on linked dispatch
  dispatch.dispatchStatus = 'arrived_at_gate';
  dispatch.updatedBy = actor.id;
  dispatch.history.push({
    action: 'ARRIVED_AT_GATE',
    previousStatus: dispatch.dispatchStatus,
    newStatus: 'arrived_at_gate',
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: `Gate entry ${arrival.gateEntryNumber} logged.`,
    timestamp: now,
  });
  await dispatch.save();

  return serializeGateArrival(arrival);
}

export async function listGateArrivals(query = {}) {
  const { page = 1, limit = 20, search, status, verificationStatus } = query;
  const filter = {};
  if (status) filter.status = status;
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { gateEntryNumber: rx },
      { dispatchNumberSnapshot: rx },
      { poNumberSnapshot: rx },
      { supplierNameSnapshot: rx },
      { vehicleNumber: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    GateArrival.find(filter).sort({ arrivalTime: -1 }).skip(skip).limit(limit),
    GateArrival.countDocuments(filter),
  ]);

  return {
    gateArrivals: items.map(serializeGateArrival),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getGateArrivalById(id) {
  assertValidObjectId(id, 'id');
  const arrival = await GateArrival.findById(id);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');
  return serializeGateArrival(arrival);
}

/**
 * Records initial Gate Verification (1:1 per GateArrival).
 * Gate verification does NOT accept material and NEVER increases inventory (BR-03).
 */
export async function verifyGateArrival(arrivalId, payload, actor) {
  assertValidObjectId(arrivalId, 'id');

  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  if (arrival.verificationStatus !== 'pending' || arrival.latestVerification) {
    throw AppError.conflict(
      'Gate verification has already been recorded for this arrival. Use update endpoint before warehouse forwarding.',
      [],
      'GATE_ALREADY_VERIFIED'
    );
  }

  if (payload.verificationStatus === 'verified') {
    assertCompleteForVerifiedStatus(payload);
  }

  const discrepancies = appendMissingDocumentDiscrepancies(
    payload.discrepancies,
    payload.documentsVerified
  );
  const now = new Date();

  // Atomically guard arrival verificationStatus === 'pending' against races
  const lockedArrival = await GateArrival.findOneAndUpdate(
    { _id: arrivalId, verificationStatus: 'pending' },
    {
      $set: {
        status: payload.verificationStatus,
        verificationStatus: payload.verificationStatus,
        updatedBy: actor.id,
      },
    },
    { new: true }
  );

  if (!lockedArrival) {
    throw AppError.conflict(
      'Gate arrival was already verified concurrently.',
      [],
      'GATE_ALREADY_VERIFIED'
    );
  }

  const verification = await GateVerification.create({
    gateArrival: lockedArrival._id,
    verifiedBy: actor.id,
    verifierName: actor.fullName || '',
    verifierRole: actor.role || '',
    verificationDate: now,
    vehicleNumberVerified: payload.vehicleNumberVerified,
    supplierVerified: payload.supplierVerified,
    dispatchRefVerified: payload.dispatchRefVerified ?? true,
    purchaseOrderRefVerified: payload.purchaseOrderRefVerified ?? true,
    driverDetailsVerified: payload.driverDetailsVerified ?? true,
    documentsVerified: payload.documentsVerified,
    packageCount: payload.packageCount,
    conditionRemarks: payload.conditionRemarks ?? '',
    discrepancies,
    verificationStatus: payload.verificationStatus,
    rejectionReason: payload.rejectionReason ?? '',
    history: [
      {
        action:
          payload.verificationStatus === 'verified'
            ? 'GATE_VERIFIED'
            : payload.verificationStatus === 'rejected'
              ? 'GATE_REJECTED'
              : 'GATE_DISCREPANCY_FOUND',
        previousStatus: 'pending',
        newStatus: payload.verificationStatus,
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.rejectionReason || payload.conditionRemarks || 'Initial gate inspection recorded.',
        timestamp: now,
      },
    ],
  });

  lockedArrival.latestVerification = verification._id;
  await lockedArrival.save();

  return {
    gateArrival: serializeGateArrival(lockedArrival),
    verification: serializeVerification(verification),
  };
}

export async function getGateVerification(arrivalId) {
  assertValidObjectId(arrivalId, 'id');
  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  const verification = await GateVerification.findOne({ gateArrival: arrival._id });
  return {
    gateArrival: serializeGateArrival(arrival),
    verification: verification ? serializeVerification(verification) : null,
  };
}

export async function updateGateVerification(arrivalId, payload, actor) {
  assertValidObjectId(arrivalId, 'id');
  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  if (['forwarded_to_warehouse', 'completed'].includes(arrival.status)) {
    throw AppError.unprocessable(
      'Verification cannot be modified after arrival has been forwarded to warehouse.',
      [],
      'GATE_ARRIVAL_LOCKED'
    );
  }

  const verification = await GateVerification.findOne({ gateArrival: arrival._id });
  if (!verification) {
    throw AppError.notFound('No gate verification record exists yet for this arrival.');
  }

  const nextDocs = payload.documentsVerified ?? verification.documentsVerified;
  const nextVehicleVerified = payload.vehicleNumberVerified ?? verification.vehicleNumberVerified;
  const nextSupplierVerified = payload.supplierVerified ?? verification.supplierVerified;
  const nextStatus = payload.verificationStatus ?? verification.verificationStatus;

  if (nextStatus === 'verified') {
    assertCompleteForVerifiedStatus({
      vehicleNumberVerified: nextVehicleVerified,
      supplierVerified: nextSupplierVerified,
      documentsVerified: nextDocs,
    });
  }

  const previousStatus = verification.verificationStatus;
  verification.vehicleNumberVerified = nextVehicleVerified;
  verification.supplierVerified = nextSupplierVerified;
  if (payload.dispatchRefVerified !== undefined) {
    verification.dispatchRefVerified = payload.dispatchRefVerified;
  }
  if (payload.purchaseOrderRefVerified !== undefined) {
    verification.purchaseOrderRefVerified = payload.purchaseOrderRefVerified;
  }
  if (payload.driverDetailsVerified !== undefined) {
    verification.driverDetailsVerified = payload.driverDetailsVerified;
  }
  verification.documentsVerified = nextDocs;
  if (payload.packageCount !== undefined) verification.packageCount = payload.packageCount;
  if (payload.conditionRemarks !== undefined) verification.conditionRemarks = payload.conditionRemarks;
  if (payload.discrepancies !== undefined) {
    verification.discrepancies = appendMissingDocumentDiscrepancies(payload.discrepancies, nextDocs);
  }
  if (payload.rejectionReason !== undefined) verification.rejectionReason = payload.rejectionReason;
  verification.verificationStatus = nextStatus;

  const now = new Date();
  verification.history.push({
    action: 'GATE_VERIFICATION_UPDATED',
    previousStatus,
    newStatus: nextStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.comment || payload.rejectionReason || 'Verification record updated.',
    timestamp: now,
  });
  await verification.save();

  arrival.status = nextStatus;
  arrival.verificationStatus = nextStatus;
  arrival.updatedBy = actor.id;
  await arrival.save();

  return {
    gateArrival: serializeGateArrival(arrival),
    verification: serializeVerification(verification),
  };
}

export async function forwardArrivalToWarehouse(arrivalId, payload, actor) {
  assertValidObjectId(arrivalId, 'id');
  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  if (arrival.status === 'forwarded_to_warehouse') {
    throw AppError.conflict(
      'This gate arrival has already been forwarded to the warehouse.',
      [],
      'ALREADY_FORWARDED'
    );
  }

  if (arrival.verificationStatus !== 'verified') {
    throw AppError.unprocessable(
      'Only verified gate arrivals can be forwarded to the warehouse.',
      [{ field: 'verificationStatus', message: `Current verification status is "${arrival.verificationStatus}".` }],
      'ARRIVAL_NOT_VERIFIED'
    );
  }

  const now = new Date();
  const updated = await GateArrival.findOneAndUpdate(
    { _id: arrivalId, status: 'verified', verificationStatus: 'verified' },
    {
      $set: {
        status: 'forwarded_to_warehouse',
        dockAssigned: payload.dockAssigned ?? arrival.dockAssigned,
        forwardedToWarehouseAt: now,
        forwardedBy: actor.id,
        updatedBy: actor.id,
      },
    },
    { new: true }
  );

  if (!updated) {
    throw AppError.conflict(
      'Gate arrival was updated concurrently. Please refresh and try again.',
      [],
      'GATE_STATE_CONFLICT'
    );
  }

  const verification = await GateVerification.findOne({ gateArrival: updated._id });
  if (verification) {
    verification.history.push({
      action: 'FORWARDED_TO_WAREHOUSE',
      previousStatus: 'verified',
      newStatus: 'forwarded_to_warehouse',
      performedBy: actor.id,
      actorName: actor.fullName || '',
      actorRole: actor.role || '',
      reason: payload.comment || 'Verified vehicle forwarded to warehouse dock.',
      timestamp: now,
    });
    await verification.save();
  }

  return serializeGateArrival(updated);
}
