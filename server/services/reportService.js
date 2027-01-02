import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { evaluateAllReadiness } from './productionReadinessService.js';
import { PERMISSIONS } from '../config/permissions.js';
import { AppError } from '../utils/AppError.js';
import { applyLean } from '../utils/dbHelpers.js';

export const MAX_EXPORT_ROWS = 1000;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDateFilter(field, fromDate, toDate) {
  const range = {};
  if (fromDate && !Number.isNaN(Date.parse(fromDate))) range.$gte = new Date(fromDate);
  if (toDate && !Number.isNaN(Date.parse(toDate))) range.$lte = new Date(toDate);
  return Object.keys(range).length > 0 ? { [field]: range } : {};
}

/**
 * Centralized definitions for all 12 report categories.
 * Explicit field allowlists guarantee sensitive internal fields (passwordHash, tokens)
 * can NEVER leak into JSON previews or CSV/Excel/PDF exports.
 */
export const REPORT_DEFINITIONS = Object.freeze({
  suppliers: {
    title: 'Suppliers Report',
    permission: PERMISSIONS.REPORTS_PROCUREMENT,
    model: Supplier,
    dateField: 'createdAt',
    statusField: 'status',
    searchFields: ['supplierCode', 'companyName', 'contactPerson', 'email'],
    select: 'supplierCode companyName contactPerson email phoneNumber city status createdAt',
    defaultSort: { createdAt: -1 },
    columns: [
      { key: 'supplierCode', label: 'Code', type: 'text' },
      { key: 'companyName', label: 'Company Name', type: 'text' },
      { key: 'contactPerson', label: 'Contact', type: 'text' },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'phoneNumber', label: 'Phone', type: 'text' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'status', label: 'Status', type: 'text' },
      { key: 'createdAt', label: 'Created', type: 'date' },
    ],
    mapRow: (d) => ({
      supplierCode: d.supplierCode,
      companyName: d.companyName,
      contactPerson: d.contactPerson || '',
      email: d.email || '',
      phoneNumber: d.phoneNumber || '',
      city: d.city || '',
      status: d.status,
      createdAt: d.createdAt,
    }),
  },

  materials: {
    title: 'Materials Master Report',
    permission: PERMISSIONS.MATERIALS_READ,
    model: Material,
    dateField: 'createdAt',
    statusField: 'status',
    searchFields: ['materialCode', 'materialName', 'category'],
    select: 'materialCode materialName category unitOfMeasurement minimumStockLevel reorderLevel standardUnitPrice status',
    defaultSort: { materialCode: 1 },
    columns: [
      { key: 'materialCode', label: 'Code', type: 'text' },
      { key: 'materialName', label: 'Name', type: 'text' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'unitOfMeasurement', label: 'UoM', type: 'text' },
      { key: 'minimumStockLevel', label: 'Min Stock', type: 'number' },
      { key: 'reorderLevel', label: 'Reorder Level', type: 'number' },
      { key: 'standardUnitPrice', label: 'Std Price', type: 'currency' },
      { key: 'status', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      materialCode: d.materialCode,
      materialName: d.materialName,
      category: d.category,
      unitOfMeasurement: d.unitOfMeasurement,
      minimumStockLevel: d.minimumStockLevel ?? 0,
      reorderLevel: d.reorderLevel ?? 0,
      standardUnitPrice: d.standardUnitPrice ?? '',
      status: d.status,
    }),
  },

  'purchase-orders': {
    title: 'Purchase Orders Report',
    permission: PERMISSIONS.REPORTS_PROCUREMENT,
    model: PurchaseOrder,
    dateField: 'orderDate',
    statusField: 'status',
    searchFields: ['poNumber', 'supplierNameSnapshot'],
    select: 'poNumber supplierNameSnapshot orderDate expectedDeliveryDate totalAmount status',
    defaultSort: { orderDate: -1 },
    columns: [
      { key: 'poNumber', label: 'PO #', type: 'text' },
      { key: 'supplierNameSnapshot', label: 'Supplier', type: 'text' },
      { key: 'orderDate', label: 'Order Date', type: 'date' },
      { key: 'expectedDeliveryDate', label: 'Expected Delivery', type: 'date' },
      { key: 'totalAmount', label: 'Total Amount', type: 'currency' },
      { key: 'status', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      poNumber: d.poNumber,
      supplierNameSnapshot: d.supplierNameSnapshot,
      orderDate: d.orderDate,
      expectedDeliveryDate: d.expectedDeliveryDate,
      totalAmount: d.totalAmount ?? 0,
      status: d.status,
    }),
    summarize: (rows) => ({
      totalRecords: rows.length,
      totalValue: Number(rows.reduce((s, r) => s + Number(r.totalAmount || 0), 0).toFixed(2)),
    }),
  },

  dispatches: {
    title: 'Supplier Dispatches Report',
    permission: PERMISSIONS.REPORTS_PROCUREMENT,
    model: SupplierDispatch,
    dateField: 'dispatchDate',
    statusField: 'dispatchStatus',
    searchFields: ['dispatchNumber', 'poNumberSnapshot', 'supplierNameSnapshot', 'vehicleNumber'],
    select: 'dispatchNumber poNumberSnapshot supplierNameSnapshot vehicleNumber dispatchDate expectedArrivalDate totalPackages dispatchStatus',
    defaultSort: { dispatchDate: -1 },
    columns: [
      { key: 'dispatchNumber', label: 'Dispatch #', type: 'text' },
      { key: 'poNumberSnapshot', label: 'PO #', type: 'text' },
      { key: 'supplierNameSnapshot', label: 'Supplier', type: 'text' },
      { key: 'vehicleNumber', label: 'Vehicle', type: 'text' },
      { key: 'dispatchDate', label: 'Dispatch Date', type: 'date' },
      { key: 'expectedArrivalDate', label: 'ETA', type: 'date' },
      { key: 'totalPackages', label: 'Packages', type: 'number' },
      { key: 'dispatchStatus', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      dispatchNumber: d.dispatchNumber,
      poNumberSnapshot: d.poNumberSnapshot,
      supplierNameSnapshot: d.supplierNameSnapshot,
      vehicleNumber: d.vehicleNumber,
      dispatchDate: d.dispatchDate,
      expectedArrivalDate: d.expectedArrivalDate,
      totalPackages: d.totalPackages ?? 0,
      dispatchStatus: d.dispatchStatus,
    }),
  },

  'gate-arrivals': {
    title: 'Gate Arrivals Report',
    permission: PERMISSIONS.REPORTS_GATE,
    model: GateArrival,
    dateField: 'arrivalDateTime',
    statusField: 'arrivalStatus',
    searchFields: ['gateEntryNumber', 'dispatchNumberSnapshot', 'poNumberSnapshot', 'vehicleNumber', 'supplierNameSnapshot'],
    select: 'gateEntryNumber dispatchNumberSnapshot poNumberSnapshot supplierNameSnapshot vehicleNumber arrivalDateTime verificationStatus arrivalStatus',
    defaultSort: { arrivalDateTime: -1 },
    columns: [
      { key: 'gateEntryNumber', label: 'Gate Entry #', type: 'text' },
      { key: 'dispatchNumberSnapshot', label: 'Dispatch #', type: 'text' },
      { key: 'poNumberSnapshot', label: 'PO #', type: 'text' },
      { key: 'supplierNameSnapshot', label: 'Supplier', type: 'text' },
      { key: 'vehicleNumber', label: 'Vehicle', type: 'text' },
      { key: 'arrivalDateTime', label: 'Arrival', type: 'datetime' },
      { key: 'verificationStatus', label: 'Verification', type: 'text' },
      { key: 'arrivalStatus', label: 'Gate Status', type: 'text' },
    ],
    mapRow: (d) => ({
      gateEntryNumber: d.gateEntryNumber,
      dispatchNumberSnapshot: d.dispatchNumberSnapshot || '',
      poNumberSnapshot: d.poNumberSnapshot,
      supplierNameSnapshot: d.supplierNameSnapshot,
      vehicleNumber: d.vehicleNumber,
      arrivalDateTime: d.arrivalDateTime,
      verificationStatus: d.verificationStatus,
      arrivalStatus: d.arrivalStatus,
    }),
  },

  'goods-receipts': {
    title: 'Goods Receipts Report',
    permission: PERMISSIONS.REPORTS_INVENTORY,
    model: GoodsReceipt,
    dateField: 'receivedDate',
    statusField: 'receiptStatus',
    searchFields: ['grnNumber', 'gateEntryNumberSnapshot', 'poNumberSnapshot', 'supplierNameSnapshot'],
    select: 'grnNumber gateEntryNumberSnapshot poNumberSnapshot supplierNameSnapshot receivedDate items receiptStatus',
    defaultSort: { receivedDate: -1 },
    columns: [
      { key: 'grnNumber', label: 'GRN #', type: 'text' },
      { key: 'gateEntryNumberSnapshot', label: 'Gate Entry #', type: 'text' },
      { key: 'poNumberSnapshot', label: 'PO #', type: 'text' },
      { key: 'supplierNameSnapshot', label: 'Supplier', type: 'text' },
      { key: 'receivedDate', label: 'Received Date', type: 'date' },
      { key: 'receivedQty', label: 'Received', type: 'number' },
      { key: 'acceptedQty', label: 'Accepted', type: 'number' },
      { key: 'rejectedQty', label: 'Rejected', type: 'number' },
      { key: 'receiptStatus', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      grnNumber: d.grnNumber,
      gateEntryNumberSnapshot: d.gateEntryNumberSnapshot,
      poNumberSnapshot: d.poNumberSnapshot,
      supplierNameSnapshot: d.supplierNameSnapshot,
      receivedDate: d.receivedDate,
      receivedQty: (d.items || []).reduce((s, i) => s + (i.currentReceivedQuantity || 0), 0),
      acceptedQty: (d.items || []).reduce((s, i) => s + (i.acceptedQuantity || 0), 0),
      rejectedQty: (d.items || []).reduce((s, i) => s + (i.rejectedQuantity || 0), 0),
      receiptStatus: d.receiptStatus,
    }),
    summarize: (rows) => ({
      totalRecords: rows.length,
      totalAccepted: rows.reduce((s, r) => s + Number(r.acceptedQty || 0), 0),
      totalRejected: rows.reduce((s, r) => s + Number(r.rejectedQty || 0), 0),
    }),
  },

  'quality-inspections': {
    title: 'Quality Inspections Report',
    permission: PERMISSIONS.REPORTS_INVENTORY,
    model: QualityInspection,
    dateField: 'inspectionDate',
    statusField: 'inspectionResult',
    searchFields: ['inspectionNumber', 'grnNumberSnapshot', 'materialCodeSnapshot'],
    select: 'inspectionNumber grnNumberSnapshot materialCodeSnapshot inspectedQuantity acceptedQuantity rejectedQuantity damagedQuantity inspectionResult inspectionDate',
    defaultSort: { inspectionDate: -1 },
    columns: [
      { key: 'inspectionNumber', label: 'Inspection #', type: 'text' },
      { key: 'grnNumberSnapshot', label: 'GRN #', type: 'text' },
      { key: 'materialCodeSnapshot', label: 'Material', type: 'text' },
      { key: 'inspectedQuantity', label: 'Inspected', type: 'number' },
      { key: 'acceptedQuantity', label: 'Accepted', type: 'number' },
      { key: 'rejectedQuantity', label: 'Rejected', type: 'number' },
      { key: 'damagedQuantity', label: 'Damaged', type: 'number' },
      { key: 'inspectionResult', label: 'Result', type: 'text' },
      { key: 'inspectionDate', label: 'Date', type: 'date' },
    ],
    mapRow: (d) => ({
      inspectionNumber: d.inspectionNumber,
      grnNumberSnapshot: d.grnNumberSnapshot,
      materialCodeSnapshot: d.materialCodeSnapshot,
      inspectedQuantity: d.inspectedQuantity ?? 0,
      acceptedQuantity: d.acceptedQuantity ?? 0,
      rejectedQuantity: d.rejectedQuantity ?? 0,
      damagedQuantity: d.damagedQuantity ?? 0,
      inspectionResult: d.inspectionResult,
      inspectionDate: d.inspectionDate,
    }),
  },

  inventory: {
    title: 'Inventory Balances Report',
    permission: PERMISSIONS.REPORTS_INVENTORY,
    model: Inventory,
    dateField: 'updatedAt',
    statusField: null,
    searchFields: ['materialCodeSnapshot', 'materialNameSnapshot', 'warehouseLocation'],
    select: 'materialCodeSnapshot materialNameSnapshot warehouseLocation unitOfMeasurement totalQuantity reservedQuantity availableQuantity lastTransactionAt',
    defaultSort: { materialCodeSnapshot: 1 },
    columns: [
      { key: 'materialCodeSnapshot', label: 'Material Code', type: 'text' },
      { key: 'materialNameSnapshot', label: 'Material Name', type: 'text' },
      { key: 'warehouseLocation', label: 'Location', type: 'text' },
      { key: 'unitOfMeasurement', label: 'UoM', type: 'text' },
      { key: 'totalQuantity', label: 'Total', type: 'number' },
      { key: 'reservedQuantity', label: 'Reserved', type: 'number' },
      { key: 'availableQuantity', label: 'Available', type: 'number' },
      { key: 'lastTransactionAt', label: 'Last Movement', type: 'datetime' },
    ],
    mapRow: (d) => ({
      materialCodeSnapshot: d.materialCodeSnapshot,
      materialNameSnapshot: d.materialNameSnapshot,
      warehouseLocation: d.warehouseLocation,
      unitOfMeasurement: d.unitOfMeasurement,
      totalQuantity: d.totalQuantity ?? 0,
      reservedQuantity: d.reservedQuantity ?? 0,
      availableQuantity: d.availableQuantity ?? 0,
      lastTransactionAt: d.lastTransactionAt,
    }),
    summarize: (rows) => ({
      totalRecords: rows.length,
      totalAvailable: rows.reduce((s, r) => s + Number(r.availableQuantity || 0), 0),
      totalReserved: rows.reduce((s, r) => s + Number(r.reservedQuantity || 0), 0),
    }),
  },

  'stock-transactions': {
    title: 'Stock Transaction Ledger Report',
    permission: PERMISSIONS.REPORTS_INVENTORY,
    model: StockTransaction,
    dateField: 'transactionDate',
    statusField: 'transactionType',
    searchFields: ['transactionNumber', 'materialCodeSnapshot', 'referenceNumber', 'warehouseLocation'],
    select: 'transactionNumber materialCodeSnapshot transactionType referenceNumber warehouseLocation quantity previousQuantity newQuantity transactionDate',
    defaultSort: { transactionDate: -1 },
    columns: [
      { key: 'transactionNumber', label: 'Txn #', type: 'text' },
      { key: 'materialCodeSnapshot', label: 'Material', type: 'text' },
      { key: 'transactionType', label: 'Type', type: 'text' },
      { key: 'warehouseLocation', label: 'Location', type: 'text' },
      { key: 'quantity', label: 'Qty', type: 'number' },
      { key: 'previousQuantity', label: 'Prev Total', type: 'number' },
      { key: 'newQuantity', label: 'New Total', type: 'number' },
      { key: 'referenceNumber', label: 'Reference', type: 'text' },
      { key: 'transactionDate', label: 'Date', type: 'datetime' },
    ],
    mapRow: (d) => ({
      transactionNumber: d.transactionNumber,
      materialCodeSnapshot: d.materialCodeSnapshot,
      transactionType: d.transactionType,
      warehouseLocation: d.warehouseLocation,
      quantity: d.quantity ?? 0,
      previousQuantity: d.previousQuantity ?? 0,
      newQuantity: d.newQuantity ?? 0,
      referenceNumber: d.referenceNumber || '',
      transactionDate: d.transactionDate,
    }),
  },

  production: {
    title: 'Production Requirements Report',
    permission: PERMISSIONS.REPORTS_PRODUCTION,
    model: ProductionRequirement,
    dateField: 'plannedStartDate',
    statusField: 'status',
    searchFields: ['requirementNumber', 'productionOrderNumber', 'productName', 'productionLine'],
    select: 'requirementNumber productionOrderNumber productName productionLine plannedProductionQuantity plannedStartDate priority status',
    defaultSort: { plannedStartDate: -1 },
    columns: [
      { key: 'requirementNumber', label: 'Req #', type: 'text' },
      { key: 'productionOrderNumber', label: 'Order #', type: 'text' },
      { key: 'productName', label: 'Product', type: 'text' },
      { key: 'productionLine', label: 'Line', type: 'text' },
      { key: 'plannedProductionQuantity', label: 'Planned Qty', type: 'number' },
      { key: 'plannedStartDate', label: 'Start Date', type: 'date' },
      { key: 'priority', label: 'Priority', type: 'text' },
      { key: 'status', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      requirementNumber: d.requirementNumber,
      productionOrderNumber: d.productionOrderNumber,
      productName: d.productName,
      productionLine: d.productionLine || '',
      plannedProductionQuantity: d.plannedProductionQuantity ?? 0,
      plannedStartDate: d.plannedStartDate,
      priority: d.priority,
      status: d.status,
    }),
  },

  'production-readiness': {
    title: 'Production Readiness Report',
    permission: PERMISSIONS.REPORTS_PRODUCTION,
    custom: true,
    columns: [
      { key: 'requirementNumber', label: 'Req #', type: 'text' },
      { key: 'productName', label: 'Product', type: 'text' },
      { key: 'priority', label: 'Priority', type: 'text' },
      { key: 'plannedStartDate', label: 'Start Date', type: 'date' },
      { key: 'readyMaterialsCount', label: 'Ready Mats', type: 'number' },
      { key: 'shortageMaterialsCount', label: 'Short Mats', type: 'number' },
      { key: 'readinessPercentage', label: 'Readiness %', type: 'number' },
      { key: 'readinessStatus', label: 'Status', type: 'text' },
    ],
  },

  shortages: {
    title: 'Material Shortages Report',
    permission: PERMISSIONS.REPORTS_PRODUCTION,
    model: MaterialShortage,
    dateField: 'createdAt',
    statusField: 'shortageStatus',
    searchFields: ['shortageNumber', 'requirementNumberSnapshot', 'materialCodeSnapshot', 'linkedPoNumberSnapshot'],
    select: 'shortageNumber requirementNumberSnapshot materialCodeSnapshot requiredQuantity availableQuantity shortageQuantity priority shortageStatus linkedPoNumberSnapshot',
    defaultSort: { createdAt: -1 },
    columns: [
      { key: 'shortageNumber', label: 'Shortage #', type: 'text' },
      { key: 'requirementNumberSnapshot', label: 'Req #', type: 'text' },
      { key: 'materialCodeSnapshot', label: 'Material', type: 'text' },
      { key: 'requiredQuantity', label: 'Required', type: 'number' },
      { key: 'availableQuantity', label: 'Available', type: 'number' },
      { key: 'shortageQuantity', label: 'Shortage', type: 'number' },
      { key: 'priority', label: 'Priority', type: 'text' },
      { key: 'linkedPoNumberSnapshot', label: 'Linked PO', type: 'text' },
      { key: 'shortageStatus', label: 'Status', type: 'text' },
    ],
    mapRow: (d) => ({
      shortageNumber: d.shortageNumber,
      requirementNumberSnapshot: d.requirementNumberSnapshot,
      materialCodeSnapshot: d.materialCodeSnapshot,
      requiredQuantity: d.requiredQuantity ?? 0,
      availableQuantity: d.availableQuantity ?? 0,
      shortageQuantity: d.shortageQuantity ?? 0,
      priority: d.priority,
      linkedPoNumberSnapshot: d.linkedPoNumberSnapshot || '',
      shortageStatus: d.shortageStatus,
    }),
    summarize: (rows) => ({
      totalRecords: rows.length,
      totalShortageQty: rows.reduce((s, r) => s + Number(r.shortageQuantity || 0), 0),
    }),
  },
});

export function getReportDefinition(category) {
  const def = REPORT_DEFINITIONS[category];
  if (!def) {
    throw AppError.notFound(`Unknown report category "${category}".`);
  }
  return def;
}

export async function generateReportData(category, query = {}, options = {}) {
  const def = getReportDefinition(category);
  const forExport = Boolean(options.forExport);
  const page = Math.max(1, Number(query.page) || 1);
  const limit = forExport
    ? MAX_EXPORT_ROWS
    : Math.min(100, Math.max(1, Number(query.limit) || 20));

  if (def.custom && category === 'production-readiness') {
    const evalData = await evaluateAllReadiness({
      readinessStatus: query.status || undefined,
      priority: query.priority || undefined,
      search: query.search || undefined,
    });
    const allRows = (evalData.requirements || []).map((r) => ({
      requirementNumber: r.requirementNumber,
      productName: r.productName,
      priority: r.priority,
      plannedStartDate: r.plannedStartDate,
      readyMaterialsCount: r.readyMaterialsCount,
      shortageMaterialsCount: r.shortageMaterialsCount,
      readinessPercentage: r.readinessPercentage,
      readinessStatus: r.readinessStatus,
    }));
    const start = forExport ? 0 : (page - 1) * limit;
    const rows = allRows.slice(start, start + limit);
    return {
      category,
      title: def.title,
      columns: def.columns,
      summary: {
        totalRecords: allRows.length,
        ready: evalData.summary.readyCount,
        partiallyReady: evalData.summary.partiallyReadyCount,
        notReady: evalData.summary.notReadyCount,
      },
      rows,
      pagination: {
        page: forExport ? 1 : page,
        limit,
        total: allRows.length,
        totalPages: forExport ? 1 : Math.max(1, Math.ceil(allRows.length / limit)),
      },
    };
  }

  const filter = { ...buildDateFilter(def.dateField, query.fromDate, query.toDate) };
  if (def.statusField && query.status) {
    filter[def.statusField] = query.status;
  }
  if (query.search && query.search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = def.searchFields.map((f) => ({ [f]: rx }));
  }

  const sortOrder = query.sortOrder === 'asc' ? 1 : -1;
  const sortObj =
    query.sortBy && def.columns.some((c) => c.key === query.sortBy)
      ? { [query.sortBy]: sortOrder }
      : def.defaultSort;

  const skip = forExport ? 0 : (page - 1) * limit;
  const [docs, total] = await Promise.all([
    applyLean(def.model.find(filter).select(def.select).sort(sortObj).skip(skip).limit(limit)),
    def.model.countDocuments(filter),
  ]);

  const rows = (docs || []).map(def.mapRow);
  const summary = def.summarize ? def.summarize(rows) : { totalRecords: total };

  return {
    category,
    title: def.title,
    columns: def.columns,
    summary,
    rows,
    truncated: forExport && total > MAX_EXPORT_ROWS,
    pagination: {
      page: forExport ? 1 : page,
      limit,
      total,
      totalPages: forExport ? 1 : Math.max(1, Math.ceil(total / limit)),
    },
  };
}
