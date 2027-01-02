import { GateArrival } from '../models/GateArrival.js';
import { GateVerification } from '../models/GateVerification.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mapVerificationToArrivalStatus(status) {
  if (status === 'verified') return 'verification_completed';
  if (status === 'rejected') return 'rejected_at_gate';
  if (status === 'discrepancy_found') return 'verification_pending';
  if (status === 'forwarded_to_warehouse') return 'sent_to_warehouse';
  return 'arrived';
}

export function serializeGateArrival(arrival, expectedDispatch = null) {
  if (!arrival) return null;
  const src = typeof arrival.toObject === 'function' ? arrival.toObject() : arrival;
  const base = {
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
    arrivalDateTime: src.arrivalDateTime ?? src.arrivalTime,
    gateStaff: src.gateStaff ? String(src.gateStaff) : null,
    dockAssigned: src.dockAssigned || '',
    securityRemarks: src.securityRemarks || '',
    vehicleCondition: src.vehicleCondition || 'good',
    documentReferences: {
      invoiceNumber: src.documentReferences?.invoiceNumber || '',
      challanNumber: src.documentReferences?.challanNumber || '',
      eWayBillNumber: src.documentReferences?.eWayBillNumber || '',
      lrNumber: src.documentReferences?.lrNumber || '',
    },
    isPartialDelivery: Boolean(src.isPartialDelivery),
    arrivalStatus: src.arrivalStatus || mapVerificationToArrivalStatus(src.status),
    status: src.status,
    verificationStatus: src.verificationStatus,
    latestVerification: src.latestVerification ? String(src.latestVerification) : null,
    forwardedToWarehouseAt: src.forwardedToWarehouseAt ?? null,
    forwardedBy: src.forwardedBy ? String(src.forwardedBy) : null,
    remarks: src.remarks || '',
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };

  if (expectedDispatch) {
    base.expectedDispatch = {
      dispatchNumber: expectedDispatch.dispatchNumber,
      vehicleNumber: expectedDispatch.vehicleNumber,
      driverName: expectedDispatch.driverName || '',
      driverPhone: expectedDispatch.driverPhone || '',
      transporterName: expectedDispatch.transporterName || '',
      expectedArrivalDate: expectedDispatch.expectedArrivalDate,
      invoiceNumber: expectedDispatch.invoiceNumber || '',
      eWayBillNumber: expectedDispatch.eWayBillNumber || '',
      trackingNumber: expectedDispatch.trackingNumber || '',
      totalPackages: expectedDispatch.totalPackages ?? 0,
      items: (expectedDispatch.items || []).map((i) => ({
        materialCodeSnapshot: i.materialCodeSnapshot,
        materialNameSnapshot: i.materialNameSnapshot,
        dispatchedQuantity: i.dispatchedQuantity,
        unitOfMeasurement: i.unitOfMeasurement,
      })),
    };
  }

  return base;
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
    arrivalDateTimeVerified: Boolean(src.arrivalDateTimeVerified),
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
  if (payload.dispatchRefVerified === false) missing.push('Dispatch reference verification');
  if (payload.purchaseOrderRefVerified === false) missing.push('Purchase order reference verification');
  if (payload.driverDetailsVerified === false) missing.push('Driver details verification');
  if (payload.arrivalDateTimeVerified === false) missing.push('Arrival date and time verification');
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
      missing.map((item) => ({ field: 'verification', message: `${item} is required.` })),
      'VERIFICATION_INCOMPLETE'
    );
  }
}

/**
 * Registers a vehicle gate arrival linked to a valid Supplier Dispatch.
 * Strictly enforces: supplier match, no duplicate gate entry, no duplicate
 * dispatch arrival unless partial delivery is explicitly enabled, and BR-03.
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

  if (payload.supplier && String(payload.supplier) !== String(dispatch.supplier)) {
    throw AppError.unprocessable(
      'Arrival supplier must match the supplier dispatch.',
      [{ field: 'supplier', message: 'Supplier mismatch with selected dispatch.' }],
      'SUPPLIER_MISMATCH'
    );
  }

  const isPartial = Boolean(payload.isPartialDelivery);
  const allowedStatuses = isPartial
    ? ['prepared', 'in_transit', 'delayed', 'arrived_at_gate']
    : ['prepared', 'in_transit', 'delayed'];

  if (!allowedStatuses.includes(dispatch.dispatchStatus)) {
    if (dispatch.dispatchStatus === 'arrived_at_gate' && !isPartial) {
      throw AppError.conflict(
        'A gate arrival has already been registered for this dispatch. Enable partial delivery for an additional vehicle.',
        [{ field: 'dispatch', message: 'Duplicate arrival for dispatch.' }],
        'DUPLICATE_DISPATCH_ARRIVAL'
      );
    }
    throw AppError.unprocessable(
      `Cannot log arrival for dispatch in status "${dispatch.dispatchStatus}".`,
      [],
      'DISPATCH_NOT_ARRIVABLE'
    );
  }

  const arrivalTime = payload.arrivalDateTime || new Date();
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
    arrivalTime,
    arrivalDateTime: arrivalTime,
    gateStaff: actor.id,
    dockAssigned: payload.dockAssigned ?? '',
    securityRemarks: payload.securityRemarks ?? '',
    vehicleCondition: payload.vehicleCondition ?? 'good',
    documentReferences: {
      invoiceNumber: payload.documentReferences?.invoiceNumber ?? dispatch.invoiceNumber ?? '',
      challanNumber: payload.documentReferences?.challanNumber ?? '',
      eWayBillNumber: payload.documentReferences?.eWayBillNumber ?? dispatch.eWayBillNumber ?? '',
      lrNumber: payload.documentReferences?.lrNumber ?? dispatch.trackingNumber ?? '',
    },
    isPartialDelivery: isPartial,
    arrivalStatus: 'arrived',
    status: 'arrived',
    verificationStatus: 'pending',
    remarks: payload.remarks ?? '',
    createdBy: actor.id,
    updatedBy: actor.id,
    history: [
      {
        action: isPartial ? 'PARTIAL_ARRIVAL_REGISTERED' : 'ARRIVAL_REGISTERED',
        previousStatus: null,
        newStatus: 'arrived',
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.securityRemarks || payload.remarks || 'Vehicle logged at plant gate.',
        timestamp: arrivalTime,
      },
    ],
  });

  // Update dispatch status to arrived_at_gate
  const prevDispatchStatus = dispatch.dispatchStatus;
  dispatch.dispatchStatus = 'arrived_at_gate';
  dispatch.updatedBy = actor.id;
  dispatch.history.push({
    action: 'ARRIVED_AT_GATE',
    previousStatus: prevDispatchStatus,
    newStatus: 'arrived_at_gate',
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: `Gate entry ${arrival.gateEntryNumber} logged.`,
    timestamp: arrivalTime,
  });
  await dispatch.save();

  await safeEmitNotification(async () => {
    await emitNotificationsForRoles({
      roles: [USER_ROLES.PURCHASE_MANAGER, USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.PLANT_MANAGER],
      excludeUserId: actor.id,
      title: `Vehicle Arrived: ${arrival.gateEntryNumber}`,
      message: `Vehicle ${arrival.vehicleNumber} for ${arrival.supplierNameSnapshot} arrived at plant gate.`,
      notificationType: 'vehicle_arrived',
      module: 'gate_arrivals',
      referenceId: arrival._id,
      priority: 'medium',
      eventBaseKey: `gate:arrived:${arrival._id}`,
    });
    await emitNotificationsForRoles({
      roles: [USER_ROLES.GATE_STAFF, USER_ROLES.ADMIN],
      title: `Gate Verification Required: ${arrival.gateEntryNumber}`,
      message: `Gate entry ${arrival.gateEntryNumber} (${arrival.vehicleNumber}) requires inward inspection.`,
      notificationType: 'gate_verification_required',
      module: 'gate_arrivals',
      referenceId: arrival._id,
      priority: 'high',
      eventBaseKey: `gate:verify-req:${arrival._id}`,
    });
  });

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'gate_arrivals',
    action: 'VEHICLE_ARRIVED',
    actor,
    entityType: 'GateArrival',
    entityId: arrival._id,
    entityReference: arrival.gateEntryNumber,
    newValues: {
      gateEntryNumber: arrival.gateEntryNumber,
      dispatchNumber: arrival.dispatchNumberSnapshot,
      vehicleNumber: arrival.vehicleNumber,
      arrivalStatus: arrival.arrivalStatus,
    },
    description: `Vehicle ${arrival.vehicleNumber} logged at plant gate (${arrival.gateEntryNumber}).`,
  });

  return serializeGateArrival(arrival, dispatch);
}

export async function listGateArrivals(query = {}) {
  const { page = 1, limit = 20, search, status, arrivalStatus, verificationStatus, fromDate, toDate } = query;
  const filter = {};
  if (status) filter.status = status;
  if (arrivalStatus) filter.arrivalStatus = arrivalStatus;
  if (verificationStatus) filter.verificationStatus = verificationStatus;
  if (fromDate || toDate) {
    filter.arrivalTime = {};
    if (fromDate) filter.arrivalTime.$gte = new Date(fromDate);
    if (toDate) filter.arrivalTime.$lte = new Date(toDate);
  }
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { gateEntryNumber: rx },
      { dispatchNumberSnapshot: rx },
      { poNumberSnapshot: rx },
      { supplierNameSnapshot: rx },
      { vehicleNumber: rx },
      { driverName: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    GateArrival.find(filter).sort({ arrivalTime: -1 }).skip(skip).limit(limit),
    GateArrival.countDocuments(filter),
  ]);

  return {
    gateArrivals: items.map((item) => serializeGateArrival(item)),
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

  let expectedDispatch = null;
  if (arrival.dispatch) {
    expectedDispatch = await SupplierDispatch.findById(arrival.dispatch);
  }
  return serializeGateArrival(arrival, expectedDispatch);
}

export async function updateGateArrival(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const arrival = await GateArrival.findById(id);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  if (['forwarded_to_warehouse', 'sent_to_warehouse', 'completed'].includes(arrival.status)) {
    throw AppError.unprocessable(
      'Gate arrival details cannot be modified after being sent to the warehouse.',
      [],
      'GATE_ARRIVAL_LOCKED'
    );
  }

  if (payload.vehicleNumber !== undefined) arrival.vehicleNumber = payload.vehicleNumber;
  if (payload.driverName !== undefined) arrival.driverName = payload.driverName;
  if (payload.driverPhone !== undefined) arrival.driverPhone = payload.driverPhone;
  if (payload.dockAssigned !== undefined) arrival.dockAssigned = payload.dockAssigned;
  if (payload.securityRemarks !== undefined) arrival.securityRemarks = payload.securityRemarks;
  if (payload.vehicleCondition !== undefined) arrival.vehicleCondition = payload.vehicleCondition;
  if (payload.remarks !== undefined) arrival.remarks = payload.remarks;
  if (payload.documentReferences) {
    arrival.documentReferences = {
      ...(arrival.documentReferences || {}),
      ...payload.documentReferences,
    };
  }

  const now = new Date();
  arrival.updatedBy = actor.id;
  if (!Array.isArray(arrival.history)) arrival.history = [];
  arrival.history.push({
    action: 'ARRIVAL_UPDATED',
    previousStatus: arrival.arrivalStatus || arrival.status,
    newStatus: arrival.arrivalStatus || arrival.status,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.securityRemarks || payload.remarks || 'Gate arrival details updated.',
    timestamp: now,
  });
  await arrival.save();

  return serializeGateArrival(arrival);
}

export async function getGateArrivalHistory(id) {
  assertValidObjectId(id, 'id');
  const arrival = await GateArrival.findById(id).select('gateEntryNumber status arrivalStatus history');
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  const verification = await GateVerification.findOne({ gateArrival: arrival._id });
  const combined = [...(arrival.history || []), ...(verification?.history || [])].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return {
    gateArrivalId: String(arrival._id),
    gateEntryNumber: arrival.gateEntryNumber,
    status: arrival.status,
    arrivalStatus: arrival.arrivalStatus || mapVerificationToArrivalStatus(arrival.status),
    history: combined,
  };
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
  const nextArrivalStatus = mapVerificationToArrivalStatus(payload.verificationStatus);

  const lockedArrival = await GateArrival.findOneAndUpdate(
    { _id: arrivalId, verificationStatus: 'pending' },
    {
      $set: {
        status: payload.verificationStatus,
        arrivalStatus: nextArrivalStatus,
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
    arrivalDateTimeVerified: payload.arrivalDateTimeVerified ?? true,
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

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'gate_arrivals',
    action:
      payload.verificationStatus === 'verified'
        ? 'GATE_VERIFIED'
        : payload.verificationStatus === 'rejected'
          ? 'GATE_REJECTED'
          : 'GATE_DISCREPANCY_FOUND',
    actor,
    entityType: 'GateVerification',
    entityId: verification._id,
    entityReference: lockedArrival.gateEntryNumber,
    previousValues: { verificationStatus: 'pending' },
    newValues: {
      verificationStatus: payload.verificationStatus,
      vehicleNumberVerified: payload.vehicleNumberVerified,
      supplierVerified: payload.supplierVerified,
      rejectionReason: payload.rejectionReason || '',
    },
    description: `Gate verification recorded for ${lockedArrival.gateEntryNumber}: ${payload.verificationStatus}.`,
  });

  return {
    gateArrival: serializeGateArrival(lockedArrival),
    verification: serializeVerification(verification),
  };
}

export async function getGateVerification(arrivalId) {
  assertValidObjectId(arrivalId, 'id');
  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  let expectedDispatch = null;
  if (arrival.dispatch) {
    expectedDispatch = await SupplierDispatch.findById(arrival.dispatch);
  }
  const verification = await GateVerification.findOne({ gateArrival: arrival._id });
  return {
    gateArrival: serializeGateArrival(arrival, expectedDispatch),
    verification: verification ? serializeVerification(verification) : null,
  };
}

export async function updateGateVerification(arrivalId, payload, actor) {
  assertValidObjectId(arrivalId, 'id');
  const arrival = await GateArrival.findById(arrivalId);
  if (!arrival) throw AppError.notFound('Gate arrival record not found.');

  if (['forwarded_to_warehouse', 'sent_to_warehouse', 'completed'].includes(arrival.status)) {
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
  const nextDispatchRefVerified = payload.dispatchRefVerified ?? verification.dispatchRefVerified;
  const nextPoRefVerified = payload.purchaseOrderRefVerified ?? verification.purchaseOrderRefVerified;
  const nextDriverVerified = payload.driverDetailsVerified ?? verification.driverDetailsVerified;
  const nextArrivalDtVerified = payload.arrivalDateTimeVerified ?? verification.arrivalDateTimeVerified;
  const nextStatus = payload.verificationStatus ?? verification.verificationStatus;

  if (nextStatus === 'verified') {
    assertCompleteForVerifiedStatus({
      vehicleNumberVerified: nextVehicleVerified,
      supplierVerified: nextSupplierVerified,
      dispatchRefVerified: nextDispatchRefVerified,
      purchaseOrderRefVerified: nextPoRefVerified,
      driverDetailsVerified: nextDriverVerified,
      arrivalDateTimeVerified: nextArrivalDtVerified,
      documentsVerified: nextDocs,
    });
  }

  const previousStatus = verification.verificationStatus;
  verification.vehicleNumberVerified = nextVehicleVerified;
  verification.supplierVerified = nextSupplierVerified;
  verification.dispatchRefVerified = nextDispatchRefVerified;
  verification.purchaseOrderRefVerified = nextPoRefVerified;
  verification.driverDetailsVerified = nextDriverVerified;
  verification.arrivalDateTimeVerified = nextArrivalDtVerified;
  verification.documentsVerified = nextDocs;
  if (payload.packageCount !== undefined) verification.packageCount = payload.packageCount;
  if (payload.conditionRemarks !== undefined) verification.conditionRemarks = payload.conditionRemarks;
  if (payload.discrepancies !== undefined || payload.documentsVerified !== undefined) {
    verification.discrepancies = appendMissingDocumentDiscrepancies(
      payload.discrepancies ?? verification.discrepancies,
      nextDocs
    );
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
  arrival.arrivalStatus = mapVerificationToArrivalStatus(nextStatus);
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

  if (arrival.status === 'forwarded_to_warehouse' || arrival.arrivalStatus === 'sent_to_warehouse') {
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
        arrivalStatus: 'sent_to_warehouse',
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

  await safeEmitNotification(() =>
    emitNotificationsForRoles({
      roles: [USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER],
      excludeUserId: actor.id,
      title: `Goods Receipt Pending: ${updated.gateEntryNumber}`,
      message: `Verified gate arrival ${updated.gateEntryNumber} (${updated.vehicleNumber}) forwarded to warehouse.`,
      notificationType: 'goods_receipt_pending',
      module: 'goods_receipts',
      referenceId: updated._id,
      priority: 'high',
      eventBaseKey: `grn:pending:${updated._id}`,
    })
  );

  await safeRecordAuditLog({
    eventType: 'dispatch_gate',
    module: 'gate_arrivals',
    action: 'FORWARDED_TO_WAREHOUSE',
    actor,
    entityType: 'GateArrival',
    entityId: updated._id,
    entityReference: updated.gateEntryNumber,
    previousValues: { arrivalStatus: 'verification_completed' },
    newValues: { arrivalStatus: 'sent_to_warehouse', dockAssigned: updated.dockAssigned },
    description: `Verified arrival ${updated.gateEntryNumber} forwarded to warehouse.`,
  });

  return serializeGateArrival(updated);
}
