import { QualityInspection } from '../models/QualityInspection.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { safeRecordAuditLog } from './auditService.js';

const EPSILON = 0.0001;

function roundQty(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeInspection(doc) {
  if (!doc) return null;
  const src = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: src.id ?? String(src._id),
    inspectionNumber: src.inspectionNumber,
    goodsReceipt: src.goodsReceipt ? String(src.goodsReceipt._id ?? src.goodsReceipt) : null,
    grnNumberSnapshot: src.grnNumberSnapshot,
    material: src.material ? String(src.material._id ?? src.material) : null,
    materialCodeSnapshot: src.materialCodeSnapshot,
    materialNameSnapshot: src.materialNameSnapshot,
    unitOfMeasurement: src.unitOfMeasurement,
    receivedQuantitySnapshot: src.receivedQuantitySnapshot,
    inspectedQuantity: src.inspectedQuantity,
    acceptedQuantity: src.acceptedQuantity,
    rejectedQuantity: src.rejectedQuantity ?? 0,
    damagedQuantity: src.damagedQuantity ?? 0,
    inspectionType: src.inspectionType,
    inspectionCriteria: Array.isArray(src.inspectionCriteria) ? src.inspectionCriteria : [],
    inspectionResult: src.inspectionResult,
    inspector: src.inspector ? String(src.inspector) : null,
    inspectionDate: src.inspectionDate,
    remarks: src.remarks || '',
    defectDetails: Array.isArray(src.defectDetails) ? src.defectDetails : [],
    evidenceReferences: Array.isArray(src.evidenceReferences) ? src.evidenceReferences : [],
    history: [...(src.history || [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
    createdAt: src.createdAt ?? null,
    updatedAt: src.updatedAt ?? null,
  };
}

function validateInspectionQuantities(
  { inspectedQuantity, acceptedQuantity, rejectedQuantity, damagedQuantity, inspectionResult },
  receivedQuantity
) {
  const inspected = roundQty(inspectedQuantity);
  const accepted = roundQty(acceptedQuantity);
  const rejected = roundQty(rejectedQuantity ?? 0);
  const damaged = roundQty(damagedQuantity ?? 0);
  const received = roundQty(receivedQuantity);

  if (inspected > received + EPSILON) {
    throw AppError.unprocessable(
      `Inspected quantity (${inspected}) cannot exceed physically received quantity (${received}).`,
      [{ field: 'inspectedQuantity', message: 'Exceeds physically received quantity.' }],
      'INSPECTION_QUANTITY_INVALID'
    );
  }

  if (accepted > inspected + EPSILON || accepted > received + EPSILON) {
    throw AppError.unprocessable(
      `Accepted quantity (${accepted}) cannot exceed inspected (${inspected}) or received (${received}) quantity.`,
      [{ field: 'acceptedQuantity', message: 'Exceeds inspected or received quantity.' }],
      'INSPECTION_QUANTITY_INVALID'
    );
  }

  const total = roundQty(accepted + rejected + damaged);
  if (Math.abs(total - inspected) > EPSILON) {
    throw AppError.unprocessable(
      `Accepted (${accepted}) + rejected (${rejected}) + damaged (${damaged}) = ${total} must equal inspected quantity (${inspected}).`,
      [{ field: 'inspectedQuantity', message: 'Breakdown does not balance inspected quantity.' }],
      'INSPECTION_QUANTITY_INVALID'
    );
  }

  if (inspectionResult === 'passed' && (rejected > 0 || damaged > 0)) {
    throw AppError.unprocessable(
      'A passed inspection cannot have rejected or damaged quantities.',
      [{ field: 'inspectionResult', message: 'Use partially_passed or failed when defects exist.' }],
      'INSPECTION_RESULT_MISMATCH'
    );
  }

  if (inspectionResult === 'failed' && accepted > 0) {
    throw AppError.unprocessable(
      'A failed inspection cannot have accepted quantities.',
      [{ field: 'inspectionResult', message: 'Set acceptedQuantity to 0 for failed inspection.' }],
      'INSPECTION_RESULT_MISMATCH'
    );
  }

  if (
    inspectionResult === 'partially_passed' &&
    (accepted <= 0 || (rejected <= 0 && damaged <= 0))
  ) {
    throw AppError.unprocessable(
      'A partially passed inspection must have both accepted and rejected/damaged quantities.',
      [{ field: 'inspectionResult', message: 'Verify inspectionResult matches quantities.' }],
      'INSPECTION_RESULT_MISMATCH'
    );
  }
}

/**
 * Syncs validated inspection quantities back into a draft/under_verification GRN item
 * when the full physically received quantity is inspected.
 * NEVER posts inventory or creates stock transactions.
 */
async function syncInspectionToDraftGrn(grn, materialId, inspection, actor, now) {
  if (!['draft', 'under_verification'].includes(grn.receiptStatus)) return;
  const grnItem = (grn.items || []).find((i) => String(i.material) === String(materialId));
  if (!grnItem) return;

  if (Math.abs(inspection.inspectedQuantity - grnItem.currentReceivedQuantity) <= EPSILON) {
    grnItem.acceptedQuantity = inspection.acceptedQuantity;
    grnItem.rejectedQuantity = inspection.rejectedQuantity;
    grnItem.damagedQuantity = inspection.damagedQuantity;
  }

  const prevStatus = grn.receiptStatus;
  if (grn.receiptStatus === 'draft') {
    grn.receiptStatus = 'under_verification';
  }
  grn.updatedBy = actor.id;
  if (!Array.isArray(grn.history)) grn.history = [];
  grn.history.push({
    action: 'QUALITY_INSPECTION_RECORDED',
    previousStatus: prevStatus,
    newStatus: grn.receiptStatus,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: `Inspection ${inspection.inspectionNumber} (${inspection.inspectionResult}) recorded for ${grnItem.materialCodeSnapshot}.`,
    timestamp: now,
  });
  await grn.save();
}

export async function createQualityInspection(payload, actor) {
  const existingNum = await QualityInspection.findOne({
    inspectionNumber: payload.inspectionNumber,
  });
  if (existingNum) {
    throw AppError.conflict(
      'An inspection with this inspection number already exists.',
      [{ field: 'inspectionNumber', message: 'Inspection number must be unique.' }],
      'DUPLICATE_INSPECTION_NUMBER'
    );
  }

  const grn = await GoodsReceipt.findById(payload.goodsReceipt);
  if (!grn) {
    throw AppError.notFound('Referenced goods receipt not found.');
  }

  if (grn.receiptStatus === 'posted' || grn.receiptStatus === 'cancelled') {
    throw AppError.unprocessable(
      `Cannot record quality inspection for a goods receipt in status "${grn.receiptStatus}".`,
      [],
      'GRN_LOCKED'
    );
  }

  const grnItem = (grn.items || []).find((i) => String(i.material) === String(payload.material));
  if (!grnItem) {
    throw AppError.unprocessable(
      'Referenced material does not belong to this goods receipt.',
      [{ field: 'material', message: 'Material not found on GRN.' }],
      'MATERIAL_GRN_MISMATCH'
    );
  }

  const duplicateLine = await QualityInspection.findOne({
    goodsReceipt: grn._id,
    material: grnItem.material,
  });
  if (duplicateLine) {
    throw AppError.conflict(
      'A quality inspection already exists for this GRN material line. Update the existing inspection instead.',
      [],
      'DUPLICATE_LINE_INSPECTION'
    );
  }

  validateInspectionQuantities(payload, grnItem.currentReceivedQuantity);
  const now = new Date();

  const inspection = await QualityInspection.create({
    inspectionNumber: payload.inspectionNumber,
    goodsReceipt: grn._id,
    grnNumberSnapshot: grn.grnNumber,
    material: grnItem.material,
    materialCodeSnapshot: grnItem.materialCodeSnapshot,
    materialNameSnapshot: grnItem.materialNameSnapshot,
    unitOfMeasurement: grnItem.unitOfMeasurement,
    receivedQuantitySnapshot: grnItem.currentReceivedQuantity,
    inspectedQuantity: roundQty(payload.inspectedQuantity),
    acceptedQuantity: roundQty(payload.acceptedQuantity),
    rejectedQuantity: roundQty(payload.rejectedQuantity ?? 0),
    damagedQuantity: roundQty(payload.damagedQuantity ?? 0),
    inspectionType: payload.inspectionType ?? 'incoming',
    inspectionCriteria: payload.inspectionCriteria ?? [],
    inspectionResult: payload.inspectionResult,
    inspector: actor.id,
    inspectionDate: payload.inspectionDate || now,
    remarks: payload.remarks ?? '',
    defectDetails: payload.defectDetails ?? [],
    evidenceReferences: payload.evidenceReferences ?? [],
    createdBy: actor.id,
    updatedBy: actor.id,
    history: [
      {
        action: 'INSPECTION_CREATED',
        previousResult: null,
        newResult: payload.inspectionResult,
        performedBy: actor.id,
        actorName: actor.fullName || '',
        actorRole: actor.role || '',
        reason: payload.remarks || 'Warehouse quality inspection recorded.',
        timestamp: now,
      },
    ],
  });

  await syncInspectionToDraftGrn(grn, grnItem.material, inspection, actor, now);
  await safeRecordAuditLog({
    eventType: 'warehouse',
    module: 'quality_inspections',
    action: 'QUALITY_INSPECTION_CREATED',
    actor,
    entityType: 'QualityInspection',
    entityId: inspection._id,
    entityReference: inspection.inspectionNumber,
    newValues: {
      inspectionNumber: inspection.inspectionNumber,
      grnNumber: inspection.grnNumberSnapshot,
      materialCode: inspection.materialCodeSnapshot,
      inspectionResult: inspection.inspectionResult,
      acceptedQuantity: inspection.acceptedQuantity,
      rejectedQuantity: inspection.rejectedQuantity,
      damagedQuantity: inspection.damagedQuantity,
    },
    description: `Quality inspection ${inspection.inspectionNumber} recorded (${inspection.inspectionResult}).`,
  });

  return serializeInspection(inspection);
}

export async function listQualityInspections(query = {}) {
  const { page = 1, limit = 20, search, inspectionResult, goodsReceipt, material } = query;
  const filter = {};
  if (inspectionResult) filter.inspectionResult = inspectionResult;
  if (goodsReceipt) filter.goodsReceipt = goodsReceipt;
  if (material) filter.material = material;
  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { inspectionNumber: rx },
      { grnNumberSnapshot: rx },
      { materialCodeSnapshot: rx },
      { materialNameSnapshot: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    QualityInspection.find(filter).sort({ inspectionDate: -1 }).skip(skip).limit(limit),
    QualityInspection.countDocuments(filter),
  ]);

  return {
    inspections: items.map(serializeInspection),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getQualityInspectionById(id) {
  assertValidObjectId(id, 'id');
  const inspection = await QualityInspection.findById(id);
  if (!inspection) throw AppError.notFound('Quality inspection not found.');
  return serializeInspection(inspection);
}

export async function updateQualityInspection(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const inspection = await QualityInspection.findById(id);
  if (!inspection) throw AppError.notFound('Quality inspection not found.');

  const grn = await GoodsReceipt.findById(inspection.goodsReceipt);
  if (!grn) throw AppError.notFound('Linked goods receipt not found.');
  if (grn.receiptStatus === 'posted' || grn.receiptStatus === 'cancelled') {
    throw AppError.unprocessable(
      'Cannot modify quality inspection after its goods receipt is posted or cancelled.',
      [],
      'GRN_LOCKED'
    );
  }

  const merged = {
    inspectedQuantity: payload.inspectedQuantity ?? inspection.inspectedQuantity,
    acceptedQuantity: payload.acceptedQuantity ?? inspection.acceptedQuantity,
    rejectedQuantity: payload.rejectedQuantity ?? inspection.rejectedQuantity,
    damagedQuantity: payload.damagedQuantity ?? inspection.damagedQuantity,
    inspectionResult: payload.inspectionResult ?? inspection.inspectionResult,
  };

  validateInspectionQuantities(merged, inspection.receivedQuantitySnapshot);

  const previousResult = inspection.inspectionResult;
  inspection.inspectedQuantity = roundQty(merged.inspectedQuantity);
  inspection.acceptedQuantity = roundQty(merged.acceptedQuantity);
  inspection.rejectedQuantity = roundQty(merged.rejectedQuantity);
  inspection.damagedQuantity = roundQty(merged.damagedQuantity);
  inspection.inspectionResult = merged.inspectionResult;
  if (payload.inspectionType !== undefined) inspection.inspectionType = payload.inspectionType;
  if (payload.inspectionCriteria !== undefined) inspection.inspectionCriteria = payload.inspectionCriteria;
  if (payload.remarks !== undefined) inspection.remarks = payload.remarks;
  if (payload.defectDetails !== undefined) inspection.defectDetails = payload.defectDetails;
  if (payload.evidenceReferences !== undefined) inspection.evidenceReferences = payload.evidenceReferences;

  const now = new Date();
  inspection.updatedBy = actor.id;
  if (!Array.isArray(inspection.history)) inspection.history = [];
  inspection.history.push({
    action: 'INSPECTION_UPDATED',
    previousResult,
    newResult: inspection.inspectionResult,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: payload.remarks || 'Quality inspection updated.',
    timestamp: now,
  });

  await inspection.save();
  await syncInspectionToDraftGrn(grn, inspection.material, inspection, actor, now);

  await safeRecordAuditLog({
    eventType: 'warehouse',
    module: 'quality_inspections',
    action: 'QUALITY_INSPECTION_UPDATED',
    actor,
    entityType: 'QualityInspection',
    entityId: inspection._id,
    entityReference: inspection.inspectionNumber,
    previousValues: { inspectionResult: previousResult },
    newValues: {
      inspectionResult: inspection.inspectionResult,
      acceptedQuantity: inspection.acceptedQuantity,
      rejectedQuantity: inspection.rejectedQuantity,
      damagedQuantity: inspection.damagedQuantity,
    },
    description: `Quality inspection ${inspection.inspectionNumber} updated to "${inspection.inspectionResult}".`,
  });

  return serializeInspection(inspection);
}
