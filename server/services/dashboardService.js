import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { Inventory } from '../models/Inventory.js';
import { StockReservation } from '../models/StockReservation.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { evaluateAllReadiness } from './productionReadinessService.js';
import { applyLean } from '../utils/dbHelpers.js';

function roundQty(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

function paginateActivities(items, page = 1, limit = 8) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 8));
  const sorted = [...items]
    .filter((i) => i && i.timestamp)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const total = sorted.length;
  const start = (safePage - 1) * safeLimit;
  return {
    items: sorted.slice(start, start + safeLimit),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

function startOfTodayUtc() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function aggregateInventoryTotals() {
  const rows = await Inventory.aggregate([
    {
      $group: {
        _id: null,
        skuCount: { $sum: 1 },
        totalQuantity: { $sum: '$totalQuantity' },
        reservedQuantity: { $sum: '$reservedQuantity' },
        availableQuantity: { $sum: '$availableQuantity' },
      },
    },
  ]);
  const r = rows?.[0] || {};
  return {
    skuCount: r.skuCount || 0,
    totalQuantity: roundQty(r.totalQuantity || 0),
    reservedQuantity: roundQty(r.reservedQuantity || 0),
    availableQuantity: roundQty(r.availableQuantity || 0),
  };
}

async function aggregateGrnQuantities() {
  const rows = await GoodsReceipt.aggregate([
    { $unwind: '$items' },
    {
      $group: {
        _id: null,
        acceptedQuantity: { $sum: '$items.acceptedQuantity' },
        rejectedQuantity: { $sum: '$items.rejectedQuantity' },
        damagedQuantity: { $sum: '$items.damagedQuantity' },
      },
    },
  ]);
  const r = rows?.[0] || {};
  return {
    acceptedQuantity: roundQty(r.acceptedQuantity || 0),
    rejectedQuantity: roundQty(r.rejectedQuantity || 0),
    damagedQuantity: roundQty(r.damagedQuantity || 0),
  };
}

async function aggregateStockMovement() {
  const rows = await StockTransaction.aggregate([
    {
      $group: {
        _id: '$transactionType',
        count: { $sum: 1 },
        quantity: { $sum: '$quantity' },
      },
    },
  ]);
  let totalTransactions = 0;
  let inboundQty = 0;
  let outboundQty = 0;
  for (const row of rows || []) {
    totalTransactions += row.count || 0;
    if (['goods_receipt_in', 'adjustment_in', 'transfer_in'].includes(row._id)) {
      inboundQty += row.quantity || 0;
    } else if (['consumption', 'adjustment_out', 'transfer_out'].includes(row._id)) {
      outboundQty += row.quantity || 0;
    }
  }
  return {
    totalTransactions,
    inboundQuantity: roundQty(inboundQty),
    outboundQuantity: roundQty(outboundQty),
    byType: rows || [],
  };
}

async function safeFindRecent(Model, filter, selectFields, mapFn, limit = 10) {
  const docs = await applyLean(
    Model.find(filter).sort({ updatedAt: -1 }).limit(limit).select(selectFields)
  );
  return (docs || []).map(mapFn);
}

export async function getAdminDashboard(query = {}) {
  const [
    totalActiveUsers,
    totalSuppliers,
    totalMaterials,
    totalPurchaseOrders,
    pendingPoApprovals,
    pendingReqApprovals,
    inventory,
    openDiscrepancies,
    openShortages,
    poActivities,
    grnActivities,
    gateActivities,
    shortageActivities,
  ] = await Promise.all([
    User.countDocuments({ isActive: true }),
    Supplier.countDocuments({}),
    Material.countDocuments({}),
    PurchaseOrder.countDocuments({}),
    PurchaseOrder.countDocuments({ status: 'pending_approval' }),
    ProductionRequirement.countDocuments({ status: 'submitted' }),
    aggregateInventoryTotals(),
    MaterialDiscrepancy.countDocuments({
      resolutionStatus: { $in: ['open', 'under_review', 'awaiting_supplier_response'] },
    }),
    MaterialShortage.countDocuments({
      shortageStatus: { $in: ['open', 'under_review', 'procurement_initiated', 'partially_resolved'] },
    }),
    safeFindRecent(
      PurchaseOrder,
      {},
      'poNumber status updatedAt',
      (d) => ({
        module: 'Purchase Order',
        reference: d.poNumber,
        status: d.status,
        summary: `PO ${d.poNumber} is ${d.status.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      GoodsReceipt,
      {},
      'grnNumber receiptStatus updatedAt',
      (d) => ({
        module: 'Goods Receipt',
        reference: d.grnNumber,
        status: d.receiptStatus,
        summary: `GRN ${d.grnNumber} is ${d.receiptStatus.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      GateArrival,
      {},
      'gateEntryNumber vehicleNumber arrivalStatus updatedAt',
      (d) => ({
        module: 'Gate Arrival',
        reference: d.gateEntryNumber,
        status: d.arrivalStatus || 'arrived',
        summary: `Vehicle ${d.vehicleNumber} (${d.gateEntryNumber})`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      MaterialShortage,
      {},
      'shortageNumber materialCodeSnapshot shortageStatus updatedAt',
      (d) => ({
        module: 'Shortage',
        reference: d.shortageNumber,
        status: d.shortageStatus,
        summary: `Shortage ${d.shortageNumber} (${d.materialCodeSnapshot})`,
        timestamp: d.updatedAt,
      })
    ),
  ]);

  const activities = paginateActivities(
    [...poActivities, ...grnActivities, ...gateActivities, ...shortageActivities],
    query.page,
    query.limit
  );

  return {
    role: 'admin',
    metrics: {
      totalActiveUsers,
      totalSuppliers,
      totalMaterials,
      totalPurchaseOrders,
      pendingApprovals: pendingPoApprovals + pendingReqApprovals,
      pendingPoApprovals,
      pendingReqApprovals,
      openDiscrepancies,
      openShortages,
      inventory,
    },
    charts: {
      inventoryBreakdown: [
        { label: 'Available', value: inventory.availableQuantity },
        { label: 'Reserved', value: inventory.reservedQuantity },
      ],
      pendingItems: [
        { label: 'PO Approvals', value: pendingPoApprovals },
        { label: 'Req. Approvals', value: pendingReqApprovals },
        { label: 'Open Discrepancies', value: openDiscrepancies },
        { label: 'Open Shortages', value: openShortages },
      ],
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getPurchaseManagerDashboard(query = {}) {
  const [
    totalPurchaseOrders,
    pendingApprovals,
    approvedOrders,
    ordersAwaitingDispatch,
    delayedDispatches,
    totalSuppliers,
    activeSuppliers,
    statusRows,
    poActivities,
    dispatchActivities,
  ] = await Promise.all([
    PurchaseOrder.countDocuments({}),
    PurchaseOrder.countDocuments({ status: 'pending_approval' }),
    PurchaseOrder.countDocuments({ status: 'approved' }),
    PurchaseOrder.countDocuments({ status: { $in: ['approved', 'partially_dispatched'] } }),
    SupplierDispatch.countDocuments({ dispatchStatus: 'delayed' }),
    Supplier.countDocuments({}),
    Supplier.countDocuments({ status: 'active' }),
    PurchaseOrder.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    safeFindRecent(
      PurchaseOrder,
      {},
      'poNumber status updatedAt',
      (d) => ({
        module: 'Purchase Order',
        reference: d.poNumber,
        status: d.status,
        summary: `PO ${d.poNumber} – ${d.status.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      SupplierDispatch,
      {},
      'dispatchNumber dispatchStatus updatedAt',
      (d) => ({
        module: 'Dispatch',
        reference: d.dispatchNumber,
        status: d.dispatchStatus,
        summary: `Dispatch ${d.dispatchNumber} – ${d.dispatchStatus.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
  ]);

  const activities = paginateActivities([...poActivities, ...dispatchActivities], query.page, query.limit);

  return {
    role: 'purchase_manager',
    metrics: {
      totalPurchaseOrders,
      pendingApprovals,
      approvedOrders,
      ordersAwaitingDispatch,
      delayedDispatches,
      totalSuppliers,
      activeSuppliers,
    },
    charts: {
      poStatusBreakdown: (statusRows || []).map((r) => ({
        label: String(r._id || 'unknown').replace(/_/g, ' '),
        value: r.count || 0,
      })),
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getGateStaffDashboard(query = {}) {
  const today = startOfTodayUtc();
  const [
    expectedArrivals,
    todayArrivals,
    pendingVerification,
    verifiedArrivals,
    discrepanciesAtGate,
    gateActivities,
  ] = await Promise.all([
    SupplierDispatch.countDocuments({ dispatchStatus: { $in: ['prepared', 'in_transit', 'delayed'] } }),
    GateArrival.countDocuments({ arrivalTime: { $gte: today } }),
    GateArrival.countDocuments({ verificationStatus: 'pending' }),
    GateArrival.countDocuments({ verificationStatus: 'verified' }),
    GateArrival.countDocuments({ verificationStatus: { $in: ['discrepancy_found', 'rejected'] } }),
    safeFindRecent(
      GateArrival,
      {},
      'gateEntryNumber vehicleNumber verificationStatus arrivalStatus updatedAt',
      (d) => ({
        module: 'Gate Arrival',
        reference: d.gateEntryNumber,
        status: d.verificationStatus || d.arrivalStatus || 'arrived',
        summary: `Vehicle ${d.vehicleNumber} – ${(d.verificationStatus || 'pending').replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
  ]);

  const activities = paginateActivities(gateActivities, query.page, query.limit);

  return {
    role: 'gate_staff',
    metrics: {
      expectedArrivals,
      todayArrivals,
      pendingVerification,
      verifiedArrivals,
      discrepanciesAtGate,
    },
    charts: {
      gateStatusBreakdown: [
        { label: 'Expected Dispatches', value: expectedArrivals },
        { label: 'Pending Verification', value: pendingVerification },
        { label: 'Verified', value: verifiedArrivals },
        { label: 'Discrepancies / Rejected', value: discrepanciesAtGate },
      ],
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getWarehouseStaffDashboard(query = {}) {
  const [
    pendingGoodsReceipts,
    receiptsAwaitingInspection,
    grnQty,
    openDiscrepancies,
    inventory,
    grnActivities,
    inspActivities,
  ] = await Promise.all([
    GoodsReceipt.countDocuments({ receiptStatus: { $in: ['draft', 'under_verification'] } }),
    QualityInspection.countDocuments({ inspectionResult: 'pending' }),
    aggregateGrnQuantities(),
    MaterialDiscrepancy.countDocuments({
      resolutionStatus: { $in: ['open', 'under_review', 'awaiting_supplier_response'] },
    }),
    aggregateInventoryTotals(),
    safeFindRecent(
      GoodsReceipt,
      {},
      'grnNumber receiptStatus updatedAt',
      (d) => ({
        module: 'Goods Receipt',
        reference: d.grnNumber,
        status: d.receiptStatus,
        summary: `GRN ${d.grnNumber} – ${d.receiptStatus.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      QualityInspection,
      {},
      'inspectionNumber inspectionResult updatedAt',
      (d) => ({
        module: 'Quality',
        reference: d.inspectionNumber,
        status: d.inspectionResult,
        summary: `Inspection ${d.inspectionNumber} – ${d.inspectionResult.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
  ]);

  const activities = paginateActivities([...grnActivities, ...inspActivities], query.page, query.limit);

  return {
    role: 'warehouse_staff',
    metrics: {
      pendingGoodsReceipts,
      receiptsAwaitingInspection,
      acceptedQuantity: grnQty.acceptedQuantity,
      rejectedQuantity: grnQty.rejectedQuantity,
      damagedQuantity: grnQty.damagedQuantity,
      openDiscrepancies,
      inventory,
    },
    charts: {
      qualityBreakdown: [
        { label: 'Accepted', value: grnQty.acceptedQuantity },
        { label: 'Rejected', value: grnQty.rejectedQuantity },
        { label: 'Damaged', value: grnQty.damagedQuantity },
      ],
      inventoryBreakdown: [
        { label: 'Available', value: inventory.availableQuantity },
        { label: 'Reserved', value: inventory.reservedQuantity },
      ],
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getProductionManagerDashboard(query = {}) {
  const [activeRequirements, readinessData, openShortages, criticalShortages, activeReservations, reqActivities, shortageActivities] =
    await Promise.all([
      ProductionRequirement.countDocuments({
        status: { $in: ['draft', 'submitted', 'approved', 'material_pending', 'ready_for_production', 'in_progress'] },
      }),
      evaluateAllReadiness({}),
      MaterialShortage.countDocuments({
        shortageStatus: { $in: ['open', 'under_review', 'procurement_initiated', 'partially_resolved'] },
      }),
      MaterialShortage.countDocuments({
        priority: 'urgent',
        shortageStatus: { $in: ['open', 'under_review', 'procurement_initiated', 'partially_resolved'] },
      }),
      StockReservation.aggregate([
        {
          $match: {
            reservationStatus: { $in: ['reserved', 'partially_consumed', 'partially_released'] },
          },
        },
        {
          $group: {
            _id: null,
            activeCount: { $sum: 1 },
            totalReserved: { $sum: '$reservedQuantity' },
            totalConsumed: { $sum: '$consumedQuantity' },
            totalReleased: { $sum: '$releasedQuantity' },
          },
        },
      ]),
      safeFindRecent(
        ProductionRequirement,
        {},
        'requirementNumber status updatedAt',
        (d) => ({
          module: 'Production Req.',
          reference: d.requirementNumber,
          status: d.status,
          summary: `Requirement ${d.requirementNumber} – ${d.status.replace(/_/g, ' ')}`,
          timestamp: d.updatedAt,
        })
      ),
      safeFindRecent(
        MaterialShortage,
        {},
        'shortageNumber shortageStatus updatedAt',
        (d) => ({
          module: 'Shortage',
          reference: d.shortageNumber,
          status: d.shortageStatus,
          summary: `Shortage ${d.shortageNumber} – ${d.shortageStatus.replace(/_/g, ' ')}`,
          timestamp: d.updatedAt,
        })
      ),
    ]);

  const rStat = activeReservations?.[0] || {};
  const totalRemaining = Math.max(
    0,
    roundQty((rStat.totalReserved || 0) - (rStat.totalConsumed || 0) - (rStat.totalReleased || 0))
  );
  const activities = paginateActivities([...reqActivities, ...shortageActivities], query.page, query.limit);

  return {
    role: 'production_manager',
    metrics: {
      activeRequirements,
      readyRequirements: readinessData.summary.readyCount,
      partiallyReadyRequirements: readinessData.summary.partiallyReadyCount,
      notReadyRequirements: readinessData.summary.notReadyCount,
      openShortages,
      criticalShortages,
      reservations: {
        activeCount: rStat.activeCount || 0,
        totalReserved: roundQty(rStat.totalReserved || 0),
        totalRemaining,
      },
    },
    charts: {
      readinessBreakdown: [
        { label: 'Ready', value: readinessData.summary.readyCount },
        { label: 'Partially Ready', value: readinessData.summary.partiallyReadyCount },
        { label: 'Not Ready', value: readinessData.summary.notReadyCount },
      ],
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getPlantManagerDashboard(query = {}) {
  const [
    movement,
    totalPurchaseOrders,
    pendingPoApprovals,
    receivedOrders,
    delayedDispatches,
    inventory,
    readinessData,
    openShortages,
    pendingReqApprovals,
    openDiscrepancies,
    poActivities,
    reqActivities,
  ] = await Promise.all([
    aggregateStockMovement(),
    PurchaseOrder.countDocuments({}),
    PurchaseOrder.countDocuments({ status: 'pending_approval' }),
    PurchaseOrder.countDocuments({ status: 'received' }),
    SupplierDispatch.countDocuments({ dispatchStatus: 'delayed' }),
    aggregateInventoryTotals(),
    evaluateAllReadiness({}),
    MaterialShortage.countDocuments({
      shortageStatus: { $in: ['open', 'under_review', 'procurement_initiated', 'partially_resolved'] },
    }),
    ProductionRequirement.countDocuments({ status: 'submitted' }),
    MaterialDiscrepancy.countDocuments({
      resolutionStatus: { $in: ['open', 'under_review', 'awaiting_supplier_response'] },
    }),
    safeFindRecent(
      PurchaseOrder,
      {},
      'poNumber status updatedAt',
      (d) => ({
        module: 'Purchase Order',
        reference: d.poNumber,
        status: d.status,
        summary: `PO ${d.poNumber} – ${d.status.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
    safeFindRecent(
      ProductionRequirement,
      {},
      'requirementNumber status updatedAt',
      (d) => ({
        module: 'Production Req.',
        reference: d.requirementNumber,
        status: d.status,
        summary: `Requirement ${d.requirementNumber} – ${d.status.replace(/_/g, ' ')}`,
        timestamp: d.updatedAt,
      })
    ),
  ]);

  const activities = paginateActivities([...poActivities, ...reqActivities], query.page, query.limit);

  return {
    role: 'plant_manager',
    metrics: {
      materialMovement: {
        totalTransactions: movement.totalTransactions,
        inboundQuantity: movement.inboundQuantity,
        outboundQuantity: movement.outboundQuantity,
      },
      procurement: {
        totalPurchaseOrders,
        pendingApprovals: pendingPoApprovals,
        receivedOrders,
        delayedDispatches,
      },
      inventory,
      readiness: {
        readyCount: readinessData.summary.readyCount,
        partiallyReadyCount: readinessData.summary.partiallyReadyCount,
        notReadyCount: readinessData.summary.notReadyCount,
      },
      openShortages,
      pendingActions: {
        pendingPoApprovals,
        pendingReqApprovals,
        openDiscrepancies,
      },
    },
    charts: {
      readinessBreakdown: [
        { label: 'Ready', value: readinessData.summary.readyCount },
        { label: 'Partially Ready', value: readinessData.summary.partiallyReadyCount },
        { label: 'Not Ready', value: readinessData.summary.notReadyCount },
      ],
      movementBreakdown: [
        { label: 'Inbound Qty', value: movement.inboundQuantity },
        { label: 'Outbound Qty', value: movement.outboundQuantity },
      ],
    },
    recentActivities: activities.items,
    activitiesPagination: activities.pagination,
    generatedAt: new Date().toISOString(),
  };
}

export async function getDashboardForRole(role, query = {}) {
  switch (role) {
    case 'admin':
      return getAdminDashboard(query);
    case 'purchase_manager':
      return getPurchaseManagerDashboard(query);
    case 'gate_staff':
      return getGateStaffDashboard(query);
    case 'warehouse_staff':
      return getWarehouseStaffDashboard(query);
    case 'production_manager':
      return getProductionManagerDashboard(query);
    case 'plant_manager':
      return getPlantManagerDashboard(query);
    default:
      return getAdminDashboard(query);
  }
}
