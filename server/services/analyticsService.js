import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { Inventory } from '../models/Inventory.js';
import { Material } from '../models/Material.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockReservation } from '../models/StockReservation.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { evaluateAllReadiness } from './productionReadinessService.js';
import { applyLean } from '../utils/dbHelpers.js';

function round2(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

function safePct(num, denom) {
  if (!denom || denom <= 0) return 0;
  return round2((Number(num || 0) / Number(denom)) * 100);
}

function buildDateFilter(field, fromDate, toDate) {
  const range = {};
  if (fromDate && !Number.isNaN(Date.parse(fromDate))) range.$gte = new Date(fromDate);
  if (toDate && !Number.isNaN(Date.parse(toDate))) range.$lte = new Date(toDate);
  return Object.keys(range).length > 0 ? { [field]: range } : {};
}

export async function getProcurementAnalytics(query = {}) {
  const match = buildDateFilter('orderDate', query.fromDate, query.toDate);
  const nonCancelledMatch = { ...match, status: { $ne: 'cancelled' } };

  const [statusRows, valueRows, approvalRows, awaitingDispatch, delayedOrders] = await Promise.all([
    PurchaseOrder.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 }, value: { $sum: '$totalAmount' } } },
      { $sort: { count: -1 } },
    ]),
    PurchaseOrder.aggregate([
      { $match: nonCancelledMatch },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalOrderedValue: { $sum: '$totalAmount' },
          pendingApprovalValue: {
            $sum: { $cond: [{ $eq: ['$status', 'pending_approval'] }, '$totalAmount', 0] },
          },
        },
      },
    ]),
    PurchaseOrder.aggregate([
      { $match: { ...match, submittedAt: { $ne: null }, approvedAt: { $ne: null } } },
      {
        $group: {
          _id: null,
          avgMs: { $avg: { $subtract: ['$approvedAt', '$submittedAt'] } },
        },
      },
    ]),
    PurchaseOrder.countDocuments({ ...match, status: { $in: ['approved', 'partially_dispatched'] } }),
    PurchaseOrder.countDocuments({
      ...nonCancelledMatch,
      status: { $in: ['approved', 'partially_dispatched', 'dispatched'] },
      expectedDeliveryDate: { $lt: new Date() },
    }),
  ]);

  const v = valueRows?.[0] || {};
  const avgApprovalHours = approvalRows?.[0]?.avgMs
    ? round2(approvalRows[0].avgMs / (1000 * 60 * 60))
    : 0;

  return {
    module: 'procurement',
    metrics: {
      totalOrders: v.totalOrders || 0,
      totalOrderedValue: round2(v.totalOrderedValue || 0),
      pendingApprovalValue: round2(v.pendingApprovalValue || 0),
      avgApprovalDurationHours: avgApprovalHours,
      ordersAwaitingDispatch: awaitingDispatch || 0,
      delayedOrders: delayedOrders || 0,
    },
    charts: {
      ordersByStatus: (statusRows || []).map((r) => ({
        label: String(r._id || 'unknown').replace(/_/g, ' '),
        value: r.count || 0,
        amount: round2(r.value || 0),
      })),
    },
    definitions: {
      totalOrderedValue: 'Sum of totalAmount across non-cancelled POs in selected range.',
      avgApprovalDurationHours: 'Mean hours between submittedAt and approvedAt.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getSupplierPerformanceAnalytics(query = {}) {
  const match = {
    ...buildDateFilter('dispatchDate', query.fromDate, query.toDate),
    dispatchStatus: { $ne: 'cancelled' },
  };
  const discMatch = buildDateFilter('createdAt', query.fromDate, query.toDate);

  const [dispatchRows, supplierTrends, discrepancyCount, grnTotals] = await Promise.all([
    SupplierDispatch.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalDispatches: { $sum: 1 },
          delayedDispatches: {
            $sum: { $cond: [{ $eq: ['$dispatchStatus', 'delayed'] }, 1, 0] },
          },
          onTimeDispatches: {
            $sum: { $cond: [{ $ne: ['$dispatchStatus', 'delayed'] }, 1, 0] },
          },
        },
      },
    ]),
    SupplierDispatch.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$supplierNameSnapshot',
          totalDispatches: { $sum: 1 },
          delayedDispatches: {
            $sum: { $cond: [{ $eq: ['$dispatchStatus', 'delayed'] }, 1, 0] },
          },
        },
      },
      { $sort: { totalDispatches: -1 } },
      { $limit: 10 },
    ]),
    MaterialDiscrepancy.countDocuments({
      ...discMatch,
      discrepancyType: { $in: ['quantity_shortage', 'quantity_excess'] },
    }),
    GoodsReceipt.aggregate([
      { $match: { ...buildDateFilter('receivedDate', query.fromDate, query.toDate), receiptStatus: { $ne: 'cancelled' } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: null,
          received: { $sum: '$items.currentReceivedQuantity' },
          rejected: { $sum: '$items.rejectedQuantity' },
        },
      },
    ]),
  ]);

  const d = dispatchRows?.[0] || {};
  const totalDispatches = d.totalDispatches || 0;
  const onTimeDispatches = d.onTimeDispatches || 0;
  const delayedDispatches = d.delayedDispatches || 0;
  const grn = grnTotals?.[0] || {};

  return {
    module: 'suppliers',
    metrics: {
      totalDispatches,
      onTimeDispatches,
      delayedDispatches,
      onTimeDispatchPct: safePct(onTimeDispatches, totalDispatches),
      quantityDiscrepancies: discrepancyCount || 0,
      rejectionFrequencyPct: safePct(grn.rejected || 0, grn.received || 0),
    },
    charts: {
      supplierTrends: (supplierTrends || []).map((s) => ({
        label: s._id || 'Unknown',
        value: s.totalDispatches || 0,
        secondaryValue: s.delayedDispatches || 0,
      })),
    },
    definitions: {
      onTimeDispatchPct: '(non-delayed, non-cancelled dispatches / total non-cancelled dispatches) × 100.',
      rejectionFrequencyPct: '(rejected quantity / physically received quantity) × 100.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getGateArrivalAnalytics(query = {}) {
  const match = buildDateFilter('arrivalDateTime', query.fromDate, query.toDate);
  const [statusRows, dailyTrend] = await Promise.all([
    GateArrival.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          totalArrivals: { $sum: 1 },
          verifiedCount: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0] },
          },
          discrepancyCount: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'discrepancy_found'] }, 1, 0] },
          },
          rejectedAtGateCount: {
            $sum: { $cond: [{ $eq: ['$verificationStatus', 'rejected'] }, 1, 0] },
          },
          sentToWarehouseCount: {
            $sum: { $cond: [{ $eq: ['$arrivalStatus', 'sent_to_warehouse'] }, 1, 0] },
          },
        },
      },
    ]),
    GateArrival.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$arrivalDateTime' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]),
  ]);

  const s = statusRows?.[0] || {};
  return {
    module: 'gate',
    metrics: {
      totalArrivals: s.totalArrivals || 0,
      verifiedCount: s.verifiedCount || 0,
      discrepancyCount: s.discrepancyCount || 0,
      rejectedAtGateCount: s.rejectedAtGateCount || 0,
      sentToWarehouseCount: s.sentToWarehouseCount || 0,
      verificationRatePct: safePct(s.verifiedCount || 0, s.totalArrivals || 0),
    },
    charts: {
      dailyTrend: (dailyTrend || []).map((d) => ({ label: d._id, value: d.count || 0 })),
      verificationBreakdown: [
        { label: 'Verified', value: s.verifiedCount || 0 },
        { label: 'Discrepancy', value: s.discrepancyCount || 0 },
        { label: 'Rejected', value: s.rejectedAtGateCount || 0 },
      ],
    },
    definitions: {
      verificationRatePct: '(verified arrivals / total gate arrivals) × 100.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getWarehouseAnalytics(query = {}) {
  const match = {
    ...buildDateFilter('receivedDate', query.fromDate, query.toDate),
    receiptStatus: { $ne: 'cancelled' },
  };
  const discMatch = buildDateFilter('createdAt', query.fromDate, query.toDate);

  const [grnAgg, durationRows, pendingInspections, discTrend] = await Promise.all([
    GoodsReceipt.aggregate([
      { $match: match },
      { $unwind: '$items' },
      {
        $group: {
          _id: null,
          totalReceipts: { $addToSet: '$_id' },
          acceptedQuantity: { $sum: '$items.acceptedQuantity' },
          rejectedQuantity: { $sum: '$items.rejectedQuantity' },
          damagedQuantity: { $sum: '$items.damagedQuantity' },
        },
      },
    ]),
    GoodsReceipt.aggregate([
      { $match: { ...match, postedAt: { $ne: null } } },
      {
        $group: {
          _id: null,
          avgMs: { $avg: { $subtract: ['$postedAt', '$receivedDate'] } },
        },
      },
    ]),
    QualityInspection.countDocuments({ inspectionResult: 'pending' }),
    MaterialDiscrepancy.aggregate([
      { $match: discMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]),
  ]);

  const g = grnAgg?.[0] || {};
  const totalReceipts = Array.isArray(g.totalReceipts) ? g.totalReceipts.length : 0;
  const avgReceivingHours = durationRows?.[0]?.avgMs
    ? round2(durationRows[0].avgMs / (1000 * 60 * 60))
    : 0;

  return {
    module: 'warehouse',
    metrics: {
      totalReceipts,
      acceptedQuantity: round2(g.acceptedQuantity || 0),
      rejectedQuantity: round2(g.rejectedQuantity || 0),
      damagedQuantity: round2(g.damagedQuantity || 0),
      avgReceivingDurationHours: avgReceivingHours,
      pendingInspections: pendingInspections || 0,
    },
    charts: {
      qualityBreakdown: [
        { label: 'Accepted', value: round2(g.acceptedQuantity || 0) },
        { label: 'Rejected', value: round2(g.rejectedQuantity || 0) },
        { label: 'Damaged', value: round2(g.damagedQuantity || 0) },
      ],
      discrepancyTrend: (discTrend || []).map((d) => ({ label: d._id, value: d.count || 0 })),
    },
    definitions: {
      avgReceivingDurationHours: 'Mean hours between receivedDate and postedAt for posted GRNs.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getInventoryAnalytics(query = {}) {
  const txnMatch = buildDateFilter('transactionDate', query.fromDate, query.toDate);
  const [balances, movementTrend, adjustmentRows] = await Promise.all([
    applyLean(Inventory.find({}).select('material totalQuantity reservedQuantity availableQuantity')),
    StockTransaction.aggregate([
      { $match: txnMatch },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
          count: { $sum: 1 },
          quantity: { $sum: '$quantity' },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]),
    applyLean(
      StockTransaction.find({
        ...txnMatch,
        transactionType: { $in: ['adjustment_in', 'adjustment_out'] },
      })
        .sort({ transactionDate: -1 })
        .limit(10)
        .select('transactionNumber materialCodeSnapshot transactionType quantity remarks transactionDate')
    ),
  ]);

  const matIds = [...new Set((balances || []).map((b) => String(b.material)))];
  const materials =
    matIds.length > 0
      ? await applyLean(
          Material.find({ _id: { $in: matIds } }).select(
            'standardUnitPrice reorderLevel minimumStockLevel'
          )
        )
      : [];
  const matMap = new Map(materials.map((m) => [String(m._id), m]));

  let totalQuantity = 0;
  let reservedQuantity = 0;
  let availableQuantity = 0;
  let totalInventoryValue = 0;
  let valuedSkuCount = 0;
  let lowStockCount = 0;
  let overstockCount = 0;

  for (const b of balances || []) {
    const m = matMap.get(String(b.material));
    totalQuantity += b.totalQuantity || 0;
    reservedQuantity += b.reservedQuantity || 0;
    availableQuantity += b.availableQuantity || 0;
    if (m?.standardUnitPrice && m.standardUnitPrice > 0) {
      totalInventoryValue += (b.totalQuantity || 0) * m.standardUnitPrice;
      valuedSkuCount += 1;
    }
    const reorder = m?.reorderLevel ?? null;
    const minStock = m?.minimumStockLevel ?? null;
    const overThreshold =
      reorder && reorder > 0 ? reorder * 2 : minStock && minStock > 0 ? minStock * 3 : null;
    if (reorder !== null && (b.availableQuantity || 0) <= reorder) lowStockCount += 1;
    if (overThreshold !== null && (b.availableQuantity || 0) > overThreshold) overstockCount += 1;
  }

  return {
    module: 'inventory',
    metrics: {
      totalInventoryValue: round2(totalInventoryValue),
      valuedSkuCount,
      totalSkuCount: (balances || []).length,
      totalQuantity: round2(totalQuantity),
      reservedQuantity: round2(reservedQuantity),
      availableQuantity: round2(availableQuantity),
      lowStockCount,
      overstockCount,
    },
    charts: {
      allocationBreakdown: [
        { label: 'Available', value: round2(availableQuantity) },
        { label: 'Reserved', value: round2(reservedQuantity) },
      ],
      movementTrend: (movementTrend || []).map((d) => ({ label: d._id, value: round2(d.quantity || 0) })),
    },
    recentAdjustments: adjustmentRows || [],
    definitions: {
      totalInventoryValue: 'Sum of (totalQuantity × Material.standardUnitPrice) only where reliable unit price > 0 exists.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getProductionAnalytics(query = {}) {
  const [readinessData, cancelledCount, reservationRows, shortageTrend] = await Promise.all([
    evaluateAllReadiness({}),
    ProductionRequirement.countDocuments({ status: 'cancelled' }),
    StockReservation.aggregate([
      {
        $group: {
          _id: null,
          totalReserved: { $sum: '$reservedQuantity' },
          totalConsumed: { $sum: '$consumedQuantity' },
        },
      },
    ]),
    MaterialShortage.aggregate([
      { $match: buildDateFilter('createdAt', query.fromDate, query.toDate) },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
    ]),
  ]);

  const r = reservationRows?.[0] || {};
  return {
    module: 'production',
    metrics: {
      totalRequirements: readinessData.summary.totalRequirements,
      excludedCancelledCount: cancelledCount || 0,
      readyCount: readinessData.summary.readyCount,
      partiallyReadyCount: readinessData.summary.partiallyReadyCount,
      notReadyCount: readinessData.summary.notReadyCount,
      reservationUtilisationPct: safePct(r.totalConsumed || 0, r.totalReserved || 0),
    },
    charts: {
      readinessBreakdown: [
        { label: 'Ready', value: readinessData.summary.readyCount },
        { label: 'Partially Ready', value: readinessData.summary.partiallyReadyCount },
        { label: 'Not Ready', value: readinessData.summary.notReadyCount },
      ],
      shortageTrend: (shortageTrend || []).map((d) => ({ label: d._id, value: d.count || 0 })),
    },
    definitions: {
      reservationUtilisationPct: '(consumed quantity / reserved quantity) × 100 across reservations.',
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getShortageAnalytics(query = {}) {
  const match = buildDateFilter('createdAt', query.fromDate, query.toDate);
  const [byStatus, byPriority, topMaterials] = await Promise.all([
    MaterialShortage.aggregate([
      { $match: match },
      { $group: { _id: '$shortageStatus', count: { $sum: 1 } } },
    ]),
    MaterialShortage.aggregate([
      { $match: match },
      { $group: { _id: '$priority', count: { $sum: 1 } } },
    ]),
    MaterialShortage.aggregate([
      { $match: { ...match, shortageQuantity: { $gt: 0 } } },
      {
        $group: {
          _id: '$materialCodeSnapshot',
          totalShortage: { $sum: '$shortageQuantity' },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalShortage: -1 } },
      { $limit: 10 },
    ]),
  ]);

  const totalShortages = (byStatus || []).reduce((s, r) => s + (r.count || 0), 0);
  const resolvedCount = (byStatus || [])
    .filter((r) => ['resolved', 'closed'].includes(r._id))
    .reduce((s, r) => s + (r.count || 0), 0);

  return {
    module: 'shortages',
    metrics: {
      totalShortages,
      resolvedCount,
      resolutionRatePct: safePct(resolvedCount, totalShortages),
    },
    charts: {
      byStatus: (byStatus || []).map((r) => ({ label: String(r._id).replace(/_/g, ' '), value: r.count || 0 })),
      byPriority: (byPriority || []).map((r) => ({ label: String(r._id), value: r.count || 0 })),
      topMaterials: (topMaterials || []).map((r) => ({ label: r._id, value: round2(r.totalShortage || 0) })),
    },
    definitions: {
      resolutionRatePct: '((resolved + closed shortages) / total shortages) × 100.',
    },
    generatedAt: new Date().toISOString(),
  };
}
