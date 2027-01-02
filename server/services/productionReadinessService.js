import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { Inventory } from '../models/Inventory.js';
import { StockReservation } from '../models/StockReservation.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId, applyLean } from '../utils/dbHelpers.js';
import { USER_ROLES } from '../config/roles.js';
import { emitNotificationsForRoles, safeEmitNotification } from './notificationService.js';
import { safeRecordAuditLog } from './auditService.js';

const EPSILON = 0.0001;

const PRIORITY_RANK = Object.freeze({
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
});

function roundQty(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

function roundPct(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10) / 10;
}

/**
 * Loads live Inventory balances (across all warehouse locations) and active
 * StockReservations for the provided material IDs.
 * Strictly ignores POs, Dispatches, Gate Arrivals, draft GRNs, rejected/damaged stock.
 */
async function loadStockSnapshots(materialIds) {
  if (materialIds.length === 0) {
    return {
      globalByMaterial: new Map(),
      resByReqMat: new Map(),
      consumedByReqMat: new Map(),
    };
  }

  const [balances, reservations] = await Promise.all([
    applyLean(Inventory.find({ material: { $in: materialIds } })),
    applyLean(StockReservation.find({ material: { $in: materialIds } })),
  ]);

  const globalByMaterial = new Map();
  for (const b of balances || []) {
    const key = String(b.material);
    const total = roundQty(b.totalQuantity);
    const reserved = roundQty(b.reservedQuantity);
    const available = Math.max(0, roundQty(total - reserved));
    const prev = globalByMaterial.get(key) || {
      totalQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
      locations: [],
    };
    prev.totalQuantity = roundQty(prev.totalQuantity + total);
    prev.reservedQuantity = roundQty(prev.reservedQuantity + reserved);
    prev.availableQuantity = roundQty(prev.availableQuantity + available);
    prev.locations.push({
      warehouseLocation: b.warehouseLocation,
      totalQuantity: total,
      reservedQuantity: reserved,
      availableQuantity: available,
    });
    globalByMaterial.set(key, prev);
  }

  const resByReqMat = new Map();
  const consumedByReqMat = new Map();
  for (const r of reservations || []) {
    const pairKey = `${r.productionRequirement}:${r.material}`;
    const remaining = Math.max(
      0,
      roundQty((r.reservedQuantity || 0) - (r.consumedQuantity || 0) - (r.releasedQuantity || 0))
    );
    resByReqMat.set(pairKey, roundQty((resByReqMat.get(pairKey) || 0) + remaining));
    consumedByReqMat.set(
      pairKey,
      roundQty((consumedByReqMat.get(pairKey) || 0) + (r.consumedQuantity || 0))
    );
  }

  return { globalByMaterial, resByReqMat, consumedByReqMat };
}

/**
 * Evaluates a single requirement against a mutable shared `poolAvailable` map
 * so multiple competing requirements NEVER double-count freely available stock.
 */
function evaluateOneRequirement(reqDoc, globalByMaterial, poolAvailable, resByReqMat, consumedByReqMat, calculatedAt) {
  const matItems = (reqDoc.materialRequirements || []).map((item) => {
    const matKey = String(item.material);
    const pairKey = `${reqDoc._id}:${matKey}`;
    const global = globalByMaterial.get(matKey) || {
      totalQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
      locations: [],
    };

    const ownReserved = roundQty(resByReqMat.get(pairKey) || 0);
    const ownConsumed = roundQty(consumedByReqMat.get(pairKey) || 0);
    const requiredQty = roundQty(item.requiredQuantity);
    const remainingRequired = Math.max(0, roundQty(requiredQty - ownConsumed));

    const currentPool = Math.max(0, roundQty(poolAvailable.get(matKey) || 0));
    const additionalNeeded = Math.max(0, roundQty(remainingRequired - ownReserved));
    const allocatedFromPool = Math.min(currentPool, additionalNeeded);

    // Deduct allocated stock from shared pool to prevent double-counting
    poolAvailable.set(matKey, Math.max(0, roundQty(currentPool - allocatedFromPool)));

    const effectiveAvailable = roundQty(ownReserved + allocatedFromPool);
    const shortageQuantity = Math.max(0, roundQty(remainingRequired - effectiveAvailable));
    const readinessStatus = shortageQuantity <= EPSILON ? 'ready' : 'shortage';
    const readinessPercentage =
      remainingRequired <= EPSILON
        ? 100
        : roundPct(Math.min(100, (effectiveAvailable / remainingRequired) * 100));

    return {
      material: matKey,
      materialCodeSnapshot: item.materialCodeSnapshot,
      materialNameSnapshot: item.materialNameSnapshot,
      unitOfMeasurement: item.unitOfMeasurement,
      requiredQuantity: requiredQty,
      remainingRequiredQuantity: remainingRequired,
      totalStockQuantity: global.totalQuantity,
      globalReservedQuantity: global.reservedQuantity,
      poolAvailableBeforeAllocation: currentPool,
      ownReservedQuantity: ownReserved,
      ownConsumedQuantity: ownConsumed,
      allocatedAvailableQuantity: allocatedFromPool,
      effectiveAvailableQuantity: effectiveAvailable,
      shortageQuantity,
      readinessStatus,
      readinessPercentage,
      locations: global.locations,
    };
  });

  const totalMaterials = matItems.length;
  const readyMaterialsCount = matItems.filter((m) => m.readinessStatus === 'ready').length;
  const shortageMaterialsCount = totalMaterials - readyMaterialsCount;
  const anyCovered = matItems.some((m) => m.effectiveAvailableQuantity > EPSILON);

  let overallStatus = 'not_ready';
  if (totalMaterials > 0 && readyMaterialsCount === totalMaterials) {
    overallStatus = 'ready';
  } else if (anyCovered) {
    overallStatus = 'partially_ready';
  }

  // Mean of material readiness % avoids unit-mixing bias (KG vs PCS)
  const overallReadinessPercentage =
    totalMaterials === 0
      ? 0
      : roundPct(matItems.reduce((sum, m) => sum + m.readinessPercentage, 0) / totalMaterials);

  return {
    requirementId: String(reqDoc._id),
    requirementNumber: reqDoc.requirementNumber,
    productionOrderNumber: reqDoc.productionOrderNumber,
    productName: reqDoc.productName,
    productionLine: reqDoc.productionLine || '',
    plannedStartDate: reqDoc.plannedStartDate,
    plannedEndDate: reqDoc.plannedEndDate,
    plannedProductionQuantity: reqDoc.plannedProductionQuantity,
    priority: reqDoc.priority,
    requirementStatus: reqDoc.status,
    readinessStatus: overallStatus,
    readinessPercentage: overallReadinessPercentage,
    totalMaterials,
    readyMaterialsCount,
    shortageMaterialsCount,
    materials: matItems,
    lastCalculatedAt: calculatedAt,
  };
}

/**
 * Evaluates all active/approved production requirements competing for stock,
 * ordered by priority (urgent -> low) then plannedStartDate ascending.
 * Zero double-counting across competing requirements.
 */
export async function evaluateAllReadiness(query = {}) {
  const { readinessStatus, status, priority, search } = query;
  const eligibleStatuses = ['approved', 'material_pending', 'ready_for_production', 'in_progress'];
  const filter = { status: status || { $in: eligibleStatuses } };
  if (priority) filter.priority = priority;

  const docs = await applyLean(ProductionRequirement.find(filter));
  const sortedDocs = [...(docs || [])].sort((a, b) => {
    const pDiff = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
    if (pDiff !== 0) return pDiff;
    return new Date(a.plannedStartDate).getTime() - new Date(b.plannedStartDate).getTime();
  });

  const materialIds = [
    ...new Set(
      sortedDocs.flatMap((d) => (d.materialRequirements || []).map((m) => String(m.material)))
    ),
  ];

  const { globalByMaterial, resByReqMat, consumedByReqMat } = await loadStockSnapshots(materialIds);
  const poolAvailable = new Map();
  for (const [matId, snap] of globalByMaterial.entries()) {
    poolAvailable.set(matId, snap.availableQuantity);
  }

  const calculatedAt = new Date().toISOString();
  let evaluations = sortedDocs.map((doc) =>
    evaluateOneRequirement(
      doc,
      globalByMaterial,
      poolAvailable,
      resByReqMat,
      consumedByReqMat,
      calculatedAt
    )
  );

  if (search && search.trim().length > 0) {
    const q = search.trim().toLowerCase();
    evaluations = evaluations.filter(
      (e) =>
        e.requirementNumber.toLowerCase().includes(q) ||
        e.productionOrderNumber.toLowerCase().includes(q) ||
        e.productName.toLowerCase().includes(q)
    );
  }

  if (readinessStatus) {
    evaluations = evaluations.filter((e) => e.readinessStatus === readinessStatus);
  }

  const summary = {
    totalRequirements: evaluations.length,
    readyCount: evaluations.filter((e) => e.readinessStatus === 'ready').length,
    partiallyReadyCount: evaluations.filter((e) => e.readinessStatus === 'partially_ready').length,
    notReadyCount: evaluations.filter((e) => e.readinessStatus === 'not_ready').length,
    totalShortageLines: evaluations.reduce((s, e) => s + e.shortageMaterialsCount, 0),
  };

  return {
    summary,
    calculatedAt,
    requirements: evaluations,
  };
}

export async function evaluateRequirementReadiness(requirementId) {
  assertValidObjectId(requirementId, 'requirementId');
  const reqDoc = await ProductionRequirement.findById(requirementId);
  if (!reqDoc) throw AppError.notFound('Production requirement not found.');

  const materialIds = [
    ...new Set((reqDoc.materialRequirements || []).map((m) => String(m.material))),
  ];
  const { globalByMaterial, resByReqMat, consumedByReqMat } = await loadStockSnapshots(materialIds);
  const poolAvailable = new Map();
  for (const [matId, snap] of globalByMaterial.entries()) {
    poolAvailable.set(matId, snap.availableQuantity);
  }

  return evaluateOneRequirement(
    reqDoc,
    globalByMaterial,
    poolAvailable,
    resByReqMat,
    consumedByReqMat,
    new Date().toISOString()
  );
}

/**
 * Recalculates readiness against live inventory and persists updated shortage
 * counters & readiness status back to eligible ProductionRequirements.
 */
export async function recalculateRequirementReadiness(requirementId, actor) {
  assertValidObjectId(requirementId, 'requirementId');
  const reqDoc = await ProductionRequirement.findById(requirementId);
  if (!reqDoc) throw AppError.notFound('Production requirement not found.');

  const evaluation = await evaluateRequirementReadiness(requirementId);
  const evalMap = new Map(evaluation.materials.map((m) => [m.material, m]));

  for (const item of reqDoc.materialRequirements || []) {
    const match = evalMap.get(String(item.material));
    if (match) {
      item.reservedQuantity = match.ownReservedQuantity;
      item.consumedQuantity = match.ownConsumedQuantity;
      item.shortageQuantity = match.shortageQuantity;
    }
  }

  const prevStatus = reqDoc.status;
  if (['approved', 'material_pending', 'ready_for_production'].includes(reqDoc.status)) {
    reqDoc.status =
      evaluation.readinessStatus === 'ready' ? 'ready_for_production' : 'material_pending';
  }

  if (!Array.isArray(reqDoc.history)) reqDoc.history = [];
  reqDoc.history.push({
    action: 'READINESS_RECALCULATED',
    previousStatus: prevStatus,
    newStatus: reqDoc.status,
    performedBy: actor.id,
    actorName: actor.fullName || '',
    actorRole: actor.role || '',
    reason: `Readiness evaluated as "${evaluation.readinessStatus}" (${evaluation.readinessPercentage}%).`,
    timestamp: new Date(evaluation.lastCalculatedAt),
  });
  reqDoc.updatedBy = actor.id;
  await reqDoc.save();

  await safeRecordAuditLog({
    eventType: 'production',
    module: 'production',
    action: 'PRODUCTION_READINESS_RECALCULATED',
    actor,
    entityType: 'ProductionRequirement',
    entityId: reqDoc._id,
    entityReference: reqDoc.requirementNumber,
    previousValues: { status: prevStatus },
    newValues: {
      status: reqDoc.status,
      readinessStatus: evaluation.readinessStatus,
      readinessPercentage: evaluation.readinessPercentage,
    },
    description: `Readiness recalculated for ${reqDoc.requirementNumber}: ${evaluation.readinessStatus} (${evaluation.readinessPercentage}%).`,
  });

  if (reqDoc.status !== prevStatus || evaluation.readinessStatus === 'ready' || evaluation.readinessStatus === 'not_ready') {
    const isReady = evaluation.readinessStatus === 'ready';
    await safeEmitNotification(() =>
      emitNotificationsForRoles({
        roles: [USER_ROLES.PRODUCTION_MANAGER, USER_ROLES.PLANT_MANAGER, USER_ROLES.ADMIN],
        extraUserIds: [reqDoc.createdBy, reqDoc.assignedManager],
        title: isReady
          ? `Production Ready: ${reqDoc.requirementNumber}`
          : `Production Material Shortage: ${reqDoc.requirementNumber}`,
        message: isReady
          ? `Production requirement ${reqDoc.requirementNumber} (${reqDoc.productName}) has 100% available material readiness.`
          : `Production requirement ${reqDoc.requirementNumber} (${reqDoc.productName}) readiness is "${evaluation.readinessStatus}" (${evaluation.readinessPercentage}%).`,
        notificationType: isReady ? 'production_ready' : 'production_not_ready',
        module: 'production',
        referenceId: reqDoc._id,
        priority: isReady ? 'medium' : 'high',
        eventBaseKey: `readiness:${reqDoc._id}:${evaluation.readinessStatus}:${new Date().toISOString().slice(0, 13)}`,
      })
    );
  }

  return {
    ...evaluation,
    requirementStatus: reqDoc.status,
  };
}
