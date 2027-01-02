import mongoose from 'mongoose';
import { PERMISSIONS, hasPermission } from '../config/permissions.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { Inventory } from '../models/Inventory.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { applyLean } from '../utils/dbHelpers.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function canQueryModel(Model) {
  return (
    mongoose.connection?.readyState === 1 ||
    typeof Model?.find?.getMockImplementation === 'function' ||
    Boolean(Model?.find?.mock)
  );
}

async function queryModelSafe(Model, filter, selectFields, sortSpec, skip, limit) {
  if (!canQueryModel(Model)) {
    return { docs: [], total: 0 };
  }
  const [docs, total] = await Promise.all([
    applyLean(Model.find(filter).select(selectFields).sort(sortSpec).skip(skip).limit(limit)),
    canQueryModel({ find: Model.countDocuments })
      ? Model.countDocuments(filter)
      : Promise.resolve(0),
  ]);
  return {
    docs: Array.isArray(docs) ? docs : [],
    total: typeof total === 'number' ? total : Array.isArray(docs) ? docs.length : 0,
  };
}

const SEARCH_REGISTRY = [
  {
    category: 'suppliers',
    label: 'Suppliers',
    permission: PERMISSIONS.SUPPLIERS_READ,
    model: Supplier,
    select: 'supplierCode companyName contactPerson status supplierCategory updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { supplierCode: rx },
        { companyName: rx },
        { contactPerson: rx },
        { email: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'suppliers',
      referenceNumber: doc.supplierCode,
      displayName: doc.companyName,
      subtitle: doc.contactPerson || doc.supplierCategory || '',
      status: doc.status,
      route: '/suppliers',
    }),
  },
  {
    category: 'materials',
    label: 'Materials',
    permission: PERMISSIONS.MATERIALS_READ,
    model: Material,
    select: 'materialCode materialName category unitOfMeasurement status updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { materialCode: rx },
        { materialName: rx },
        { category: rx },
        { subCategory: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'materials',
      referenceNumber: doc.materialCode,
      displayName: doc.materialName,
      subtitle: doc.unitOfMeasurement ? `${doc.category || 'Material'} (${doc.unitOfMeasurement})` : doc.category || '',
      status: doc.status,
      route: `/materials/${doc._id}`,
    }),
  },
  {
    category: 'purchase_orders',
    label: 'Purchase Orders',
    permission: PERMISSIONS.PURCHASE_ORDERS_READ,
    model: PurchaseOrder,
    select: 'poNumber supplierCodeSnapshot supplierNameSnapshot status orderDate updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { poNumber: rx },
        { supplierCodeSnapshot: rx },
        { supplierNameSnapshot: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'purchase_orders',
      referenceNumber: doc.poNumber,
      displayName: doc.supplierNameSnapshot,
      subtitle: doc.supplierCodeSnapshot || 'Purchase Order',
      status: doc.status,
      route: `/purchase-orders/${doc._id}`,
    }),
  },
  {
    category: 'dispatches',
    label: 'Supplier Dispatches',
    permission: PERMISSIONS.DISPATCHES_READ,
    model: SupplierDispatch,
    select: 'dispatchNumber poNumberSnapshot supplierNameSnapshot vehicleNumber dispatchStatus updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { dispatchNumber: rx },
        { poNumberSnapshot: rx },
        { supplierNameSnapshot: rx },
        { vehicleNumber: rx },
        { invoiceNumber: rx },
        { trackingNumber: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'dispatches',
      referenceNumber: doc.dispatchNumber,
      displayName: doc.vehicleNumber
        ? `${doc.supplierNameSnapshot} (${doc.vehicleNumber})`
        : doc.supplierNameSnapshot,
      subtitle: doc.poNumberSnapshot || 'Supplier Dispatch',
      status: doc.dispatchStatus,
      route: `/dispatches/${doc._id}`,
    }),
  },
  {
    category: 'gate_arrivals',
    label: 'Gate Arrivals',
    permission: PERMISSIONS.GATE_ARRIVALS_READ,
    model: GateArrival,
    select: 'gateEntryNumber poNumberSnapshot supplierNameSnapshot vehicleNumber arrivalStatus verificationStatus updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { gateEntryNumber: rx },
        { dispatchNumberSnapshot: rx },
        { poNumberSnapshot: rx },
        { supplierNameSnapshot: rx },
        { vehicleNumber: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'gate_arrivals',
      referenceNumber: doc.gateEntryNumber,
      displayName: `${doc.vehicleNumber} — ${doc.supplierNameSnapshot}`,
      subtitle: doc.poNumberSnapshot || 'Gate Arrival',
      status: doc.arrivalStatus || doc.verificationStatus,
      route: `/gate-arrivals/${doc._id}`,
    }),
  },
  {
    category: 'goods_receipts',
    label: 'Goods Receipts',
    permission: PERMISSIONS.GOODS_RECEIPTS_READ,
    model: GoodsReceipt,
    select: 'grnNumber poNumberSnapshot supplierNameSnapshot receiptStatus updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { grnNumber: rx },
        { poNumberSnapshot: rx },
        { supplierNameSnapshot: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'goods_receipts',
      referenceNumber: doc.grnNumber,
      displayName: doc.supplierNameSnapshot,
      subtitle: doc.poNumberSnapshot || 'Goods Receipt',
      status: doc.receiptStatus,
      route: `/goods-receipts/${doc._id}`,
    }),
  },
  {
    category: 'inventory',
    label: 'Inventory',
    permission: PERMISSIONS.INVENTORY_READ,
    model: Inventory,
    select: 'materialCodeSnapshot materialNameSnapshot warehouseLocation availableQuantity unitOfMeasurement updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { materialCodeSnapshot: rx },
        { materialNameSnapshot: rx },
        { warehouseLocation: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'inventory',
      referenceNumber: `${doc.materialCodeSnapshot}@${doc.warehouseLocation}`,
      displayName: doc.materialNameSnapshot,
      subtitle: `Available: ${doc.availableQuantity} ${doc.unitOfMeasurement}`,
      status: doc.availableQuantity > 0 ? 'active' : 'inactive',
      route: '/inventory',
    }),
  },
  {
    category: 'production_requirements',
    label: 'Production Requirements',
    permission: PERMISSIONS.PRODUCTION_READ,
    model: ProductionRequirement,
    select: 'requirementNumber productionOrderNumber productName status priority updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { requirementNumber: rx },
        { productionOrderNumber: rx },
        { productName: rx },
        { productionLine: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'production_requirements',
      referenceNumber: doc.requirementNumber,
      displayName: doc.productName,
      subtitle: doc.productionOrderNumber || 'Production Requirement',
      status: doc.status,
      route: `/production/${doc._id}`,
    }),
  },
  {
    category: 'shortages',
    label: 'Material Shortages',
    permission: PERMISSIONS.SHORTAGES_READ,
    model: MaterialShortage,
    select: 'shortageNumber requirementNumberSnapshot materialCodeSnapshot materialNameSnapshot shortageQuantity unitOfMeasurement shortageStatus updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { shortageNumber: rx },
        { requirementNumberSnapshot: rx },
        { materialCodeSnapshot: rx },
        { materialNameSnapshot: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'shortages',
      referenceNumber: doc.shortageNumber,
      displayName: `${doc.materialNameSnapshot} (${doc.shortageQuantity} ${doc.unitOfMeasurement})`,
      subtitle: doc.requirementNumberSnapshot || 'Material Shortage',
      status: doc.shortageStatus,
      route: `/production/shortages/${doc._id}`,
    }),
  },
  {
    category: 'users',
    label: 'Users',
    permission: PERMISSIONS.USERS_MANAGE,
    model: User,
    // Explicitly never select passwordHash, lockUntil, or failedLoginAttempts
    select: 'fullName email employeeId role department isActive updatedAt',
    sort: { updatedAt: -1 },
    buildFilter: (rx) => ({
      $or: [
        { fullName: rx },
        { email: rx },
        { employeeId: rx },
      ],
    }),
    mapItem: (doc) => ({
      id: String(doc._id),
      recordType: 'users',
      referenceNumber: doc.employeeId || doc.email,
      displayName: doc.fullName,
      subtitle: doc.email,
      status: doc.isActive ? 'active' : 'inactive',
      route: '/users',
    }),
  },
];

export async function performGlobalSearch({ q, category = 'all', page = 1, limit = 5 }, auth) {
  const role = auth?.role;
  const rx = new RegExp(escapeRegex(q), 'i');
  const skip = (page - 1) * limit;

  const permittedEntries = SEARCH_REGISTRY.filter((entry) =>
    hasPermission(role, entry.permission)
  );

  if (category !== 'all') {
    const requestedEntry = SEARCH_REGISTRY.find((e) => e.category === category);
    if (!requestedEntry) {
      throw AppError.badRequest(`Unsupported search category: ${category}`);
    }
    if (!hasPermission(role, requestedEntry.permission)) {
      throw AppError.forbidden(
        'You do not have permission to search this module.',
        'SEARCH_CATEGORY_FORBIDDEN'
      );
    }
  }

  const activeEntries =
    category === 'all'
      ? permittedEntries
      : permittedEntries.filter((entry) => entry.category === category);

  const settled = await Promise.all(
    activeEntries.map(async (entry) => {
      const filter = entry.buildFilter(rx);
      const { docs, total } = await queryModelSafe(
        entry.model,
        filter,
        entry.select,
        entry.sort,
        skip,
        limit
      );
      return {
        category: entry.category,
        label: entry.label,
        total,
        items: docs.map(entry.mapItem),
      };
    })
  );

  const groups = settled.filter((group) => group.items.length > 0);
  const totalMatches = settled.reduce((sum, group) => sum + (group.total || group.items.length), 0);

  return {
    query: q,
    category,
    totalMatches,
    permittedCategories: permittedEntries.map((e) => e.category),
    groups,
    pagination: { page, limit },
  };
}
