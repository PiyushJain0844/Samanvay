import mongoose from 'mongoose';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { USER_ROLES } from '../config/roles.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GateVerification } from '../models/GateVerification.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockReservation } from '../models/StockReservation.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { Notification } from '../models/Notification.js';
import { AuditLog } from '../models/AuditLog.js';
import { createPurchaseOrder, submitPurchaseOrder, approvePurchaseOrder } from '../services/purchaseOrderService.js';
import { createDispatch } from '../services/dispatchService.js';
import { createGateArrival, verifyGateArrival, forwardArrivalToWarehouse } from '../services/gateVerificationService.js';
import { createGoodsReceipt, postGoodsReceipt } from '../services/goodsReceiptService.js';
import { createQualityInspection } from '../services/qualityInspectionService.js';
import { createReservation } from '../services/reservationService.js';
import { syncImpactedReadinessForMaterials } from '../services/workflowSyncService.js';

function makeActor(role) {
  const id = new mongoose.Types.ObjectId();
  return {
    _id: id,
    id: String(id),
    fullName: `${role} Actor`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
  };
}

describe('Complete End-to-End Material Tracking & Production Readiness Lifecycle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('executes full lifecycle from PO -> Dispatch -> Gate -> Inspection -> GRN Posting -> Accepted Inventory -> Readiness -> Shortage Resolution & Reservation', async () => {
    const pm = makeActor(USER_ROLES.PURCHASE_MANAGER);
    const plantMgr = makeActor(USER_ROLES.PLANT_MANAGER);
    const gateStaff = makeActor(USER_ROLES.GATE_STAFF);
    const whStaff = makeActor(USER_ROLES.WAREHOUSE_STAFF);
    const prodMgr = makeActor(USER_ROLES.PRODUCTION_MANAGER);

    const supId = new mongoose.Types.ObjectId();
    const matId = new mongoose.Types.ObjectId();

    const supplierDoc = {
      _id: supId,
      supplierCode: 'SUP-E2E',
      companyName: 'Sahyadri Alloys Ltd',
      status: 'active',
    };
    const materialDoc = {
      _id: matId,
      materialCode: 'MAT-E2E',
      materialName: 'Cold Rolled Sheet',
      unitOfMeasurement: 'KG',
      reorderLevel: 20,
      minimumStockLevel: 10,
      status: 'active',
    };

    // Track in-memory stateful documents cleanly across the entire workflow
    let poStore = null;
    let dispatchStore = null;
    let arrivalStore = null;
    let verifStore = null;
    let grnStore = null;
    let invStore = null;
    const txnStore = [];
    const resStore = [];
    let reqStore = null;
    let shortageStore = null;
    const auditRecords = [];

    vi.spyOn(AuditLog, 'create').mockImplementation(async (doc) => {
      const entry = Array.isArray(doc) ? doc[0] : doc;
      auditRecords.push(entry);
      return { _id: new mongoose.Types.ObjectId(), ...entry };
    });
    vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));
    vi.spyOn(Notification, 'findOne').mockResolvedValue(null);

    // 1. Purchase Order creation + submission + approval (Inventory MUST remain empty)
    vi.spyOn(Supplier, 'findById').mockResolvedValue(supplierDoc);
    vi.spyOn(Material, 'findById').mockResolvedValue(materialDoc);
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValue(null);
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValue({});
    vi.spyOn(PurchaseOrder, 'create').mockImplementation(async (data) => {
      poStore = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        save: vi.fn().mockImplementation(async () => poStore),
      };
      return poStore;
    });

    const createdPo = await createPurchaseOrder(
      {
        poNumber: 'PO-E2E-001',
        supplier: String(supId),
        orderDate: new Date('2026-03-01'),
        expectedDeliveryDate: new Date('2026-03-10'),
        items: [{ material: String(matId), orderedQuantity: 100, unitPrice: 50, taxPercentage: 10 }],
      },
      pm
    );
    expect(createdPo.status).toBe('draft');
    expect(invStore).toBeNull();
    expect(txnStore).toHaveLength(0);

    vi.spyOn(PurchaseOrder, 'findById').mockImplementation(async () => poStore);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockImplementation(async (_q, update) => {
      if (poStore.status !== _q.status) return null;
      Object.assign(poStore, update.$set);
      if (update.$push?.history) poStore.history.push(update.$push.history);
      return poStore;
    });

    await submitPurchaseOrder(String(poStore._id), pm, { comment: 'Submit PO' });
    const approvedPo = await approvePurchaseOrder(String(poStore._id), plantMgr, { comment: 'Approved' });
    expect(approvedPo.status).toBe('approved');
    expect(invStore).toBeNull(); // PO approval never increases inventory!

    // 2. Supplier Dispatch (must reference approved PO; inventory still null)
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValue(null);
    vi.spyOn(SupplierDispatch, 'create').mockImplementation(async (data) => {
      dispatchStore = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        save: vi.fn().mockImplementation(async () => dispatchStore),
      };
      return dispatchStore;
    });

    const dispatch = await createDispatch(
      {
        dispatchNumber: 'DSP-E2E-001',
        purchaseOrder: String(poStore._id),
        supplier: String(supId),
        dispatchDate: new Date('2026-03-02'),
        expectedArrivalDate: new Date('2026-03-05'),
        vehicleNumber: 'MH12ZZ0001',
        items: [{ material: String(matId), dispatchedQuantity: 100 }],
      },
      pm
    );
    expect(dispatch.dispatchStatus).toBe('prepared');
    expect(invStore).toBeNull(); // Dispatch never increases inventory!

    // 3. Gate Arrival & Gate Verification + Prerequisite enforcement on Goods Receipt
    vi.spyOn(GateArrival, 'findOne').mockResolvedValue(null);
    vi.spyOn(SupplierDispatch, 'findById').mockImplementation(async () => dispatchStore);
    vi.spyOn(GateArrival, 'create').mockImplementation(async (data) => {
      arrivalStore = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        save: vi.fn().mockImplementation(async () => arrivalStore),
      };
      return arrivalStore;
    });

    await createGateArrival(
      {
        gateEntryNumber: 'GE-E2E-001',
        dispatch: String(dispatchStore._id),
        vehicleNumber: 'MH12ZZ0001',
      },
      gateStaff
    );
    expect(invStore).toBeNull();

    // Incorrect workflow order: GRN before Gate Verification MUST fail (422)
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValue(null);
    vi.spyOn(GateArrival, 'findById').mockImplementation(async () => arrivalStore);
    await expect(
      createGoodsReceipt(
        {
          grnNumber: 'GRN-PREMATURE',
          gateArrival: String(arrivalStore._id),
          items: [{ material: String(matId), currentReceivedQuantity: 100, acceptedQuantity: 100 }],
        },
        whStaff
      )
    ).rejects.toMatchObject({ statusCode: 422, code: 'GATE_NOT_VERIFIED' });

    // Gate verification + Warehouse forwarding
    vi.spyOn(GateArrival, 'findOneAndUpdate').mockImplementation(async (_q, update) => {
      Object.assign(arrivalStore, update.$set);
      return arrivalStore;
    });
    vi.spyOn(GateVerification, 'create').mockImplementation(async (data) => {
      verifStore = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        save: vi.fn().mockImplementation(async () => verifStore),
      };
      return verifStore;
    });
    vi.spyOn(GateVerification, 'findOne').mockImplementation(async () => verifStore);

    await verifyGateArrival(
      String(arrivalStore._id),
      {
        vehicleNumberVerified: true,
        supplierVerified: true,
        dispatchRefVerified: true,
        purchaseOrderRefVerified: true,
        driverDetailsVerified: true,
        arrivalDateTimeVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true, eWayBillApplicable: false },
        packageCount: 10,
        verificationStatus: 'verified',
      },
      gateStaff
    );
    const forwarded = await forwardArrivalToWarehouse(String(arrivalStore._id), {}, gateStaff);
    expect(forwarded.arrivalStatus).toBe('sent_to_warehouse');

    // 4. Draft GRN + Quality Inspection (95 received: 80 accepted, 10 rejected, 5 damaged, 5 short)
    vi.spyOn(GoodsReceipt, 'find').mockResolvedValue([]);
    vi.spyOn(GoodsReceipt, 'create').mockImplementation(async (data) => {
      grnStore = {
        _id: new mongoose.Types.ObjectId(),
        ...data,
        save: vi.fn().mockImplementation(async () => grnStore),
      };
      return grnStore;
    });

    await createGoodsReceipt(
      {
        grnNumber: 'GRN-E2E-001',
        gateArrival: String(arrivalStore._id),
        items: [
          {
            material: String(matId),
            currentReceivedQuantity: 95,
            acceptedQuantity: 95,
            rejectedQuantity: 0,
            damagedQuantity: 0,
          },
        ],
      },
      whStaff
    );
    expect(invStore).toBeNull(); // Draft GRN never increases inventory!

    // Warehouse Quality Inspection refines accepted=80, rejected=10, damaged=5
    vi.spyOn(GoodsReceipt, 'findById').mockImplementation(async () => grnStore);
    vi.spyOn(QualityInspection, 'findOne').mockResolvedValue(null);
    vi.spyOn(QualityInspection, 'create').mockImplementation(async (data) => ({
      _id: new mongoose.Types.ObjectId(),
      ...data,
    }));

    const inspection = await createQualityInspection(
      {
        inspectionNumber: 'QC-E2E-001',
        goodsReceipt: String(grnStore._id),
        material: String(matId),
        inspectedQuantity: 95,
        acceptedQuantity: 80,
        rejectedQuantity: 10,
        damagedQuantity: 5,
        inspectionResult: 'partially_passed',
      },
      whStaff
    );
    expect(inspection.acceptedQuantity).toBe(80);
    expect(grnStore.items[0].acceptedQuantity).toBe(80);
    expect(grnStore.items[0].rejectedQuantity).toBe(10);
    expect(grnStore.items[0].damagedQuantity).toBe(5);
    expect(invStore).toBeNull(); // Quality Inspection never increases inventory!

    // 5. Post GRN -> ONLY accepted=80 enters Inventory & StockTransaction ledger; prevent duplicate post!
    vi.spyOn(GoodsReceipt, 'findOneAndUpdate').mockImplementation(async (q, update) => {
      if (grnStore.receiptStatus === 'posted' || q.receiptStatus?.$in && !q.receiptStatus.$in.includes(grnStore.receiptStatus)) {
        return null;
      }
      Object.assign(grnStore, update.$set);
      return grnStore;
    });
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValue(null);
    vi.spyOn(Inventory, 'findOne').mockImplementation(async () => invStore);
    vi.spyOn(Inventory, 'create').mockImplementation(async (docs) => {
      const d = Array.isArray(docs) ? docs[0] : docs;
      invStore = {
        _id: new mongoose.Types.ObjectId(),
        ...d,
        save: vi.fn().mockImplementation(async () => invStore),
      };
      return [invStore];
    });
    vi.spyOn(StockTransaction, 'create').mockImplementation(async (docs) => {
      const d = Array.isArray(docs) ? docs[0] : docs;
      const txn = { _id: new mongoose.Types.ObjectId(), ...d };
      txnStore.push(txn);
      return [txn];
    });

    const postedGrn = await postGoodsReceipt(String(grnStore._id), { warehouseLocation: 'MAIN' }, whStaff);
    expect(postedGrn.receiptStatus).toBe('posted');
    expect(invStore.totalQuantity).toBe(80);
    expect(invStore.availableQuantity).toBe(80);
    expect(invStore.reservedQuantity).toBe(0);
    expect(txnStore).toHaveLength(1);
    expect(txnStore[0].quantity).toBe(80);
    expect(txnStore[0].transactionType).toBe('goods_receipt_in');

    // Duplicate GRN posting prevented
    await expect(postGoodsReceipt(String(grnStore._id), {}, whStaff)).rejects.toMatchObject({
      statusCode: 409,
    });

    // 6. Production Requirement, Shortage Auto-Resolution via Reactive Sync, and Stock Reservation
    const reqId = new mongoose.Types.ObjectId();
    reqStore = {
      _id: reqId,
      requirementNumber: 'PR-E2E-001',
      productName: 'Chassis Assembly',
      status: 'material_pending',
      priority: 'high',
      plannedStartDate: new Date(Date.now() + 5 * 86400000),
      materialRequirements: [
        {
          material: matId,
          materialCodeSnapshot: 'MAT-E2E',
          materialNameSnapshot: 'Cold Rolled Sheet',
          requiredQuantity: 60,
          unitOfMeasurement: 'KG',
          reservedQuantity: 0,
          consumedQuantity: 0,
          shortageQuantity: 60,
        },
      ],
      history: [],
      save: vi.fn().mockImplementation(async () => reqStore),
    };
    shortageStore = {
      _id: new mongoose.Types.ObjectId(),
      shortageNumber: 'SHG-E2E-001',
      productionRequirement: reqId,
      requirementNumberSnapshot: 'PR-E2E-001',
      material: matId,
      materialCodeSnapshot: 'MAT-E2E',
      materialNameSnapshot: 'Cold Rolled Sheet',
      unitOfMeasurement: 'KG',
      requiredQuantity: 60,
      availableQuantity: 0,
      shortageQuantity: 60,
      shortageStatus: 'open',
      history: [],
      save: vi.fn().mockImplementation(async () => shortageStore),
    };

    vi.spyOn(ProductionRequirement, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: reqId }]),
    });
    vi.spyOn(ProductionRequirement, 'findById').mockImplementation(async () => reqStore);
    vi.spyOn(Inventory, 'find').mockImplementation(async () => (invStore ? [invStore] : []));
    vi.spyOn(StockReservation, 'find').mockImplementation(async () => resStore);
    vi.spyOn(MaterialShortage, 'findOne').mockImplementation(async () => shortageStore);

    const syncOutcomes = await syncImpactedReadinessForMaterials([matId], whStaff);
    expect(syncOutcomes).toHaveLength(1);
    expect(syncOutcomes[0].readinessStatus).toBe('ready');
    expect(reqStore.status).toBe('ready_for_production');
    expect(shortageStore.shortageStatus).toBe('resolved');
    expect(shortageStore.shortageQuantity).toBe(0);

    // 7. Reserve 50 KG -> total=80 unchanged, reserved=50, freely available drops to 30
    vi.spyOn(StockReservation, 'findOne').mockResolvedValue(null);
    vi.spyOn(StockReservation, 'create').mockImplementation(async (docs) => {
      const d = Array.isArray(docs) ? docs[0] : docs;
      const saved = { _id: d._id || new mongoose.Types.ObjectId(), ...d };
      resStore.push(saved);
      return [saved];
    });

    const reservationResult = await createReservation(
      {
        reservationNumber: 'RES-E2E-001',
        material: String(matId),
        productionRequirement: String(reqId),
        reservedQuantity: 50,
        warehouseLocation: 'MAIN',
      },
      prodMgr
    );
    expect(reservationResult.inventory.totalQuantity).toBe(80);
    expect(reservationResult.inventory.reservedQuantity).toBe(50);
    expect(reservationResult.inventory.availableQuantity).toBe(30);
    expect(txnStore).toHaveLength(2);
    expect(txnStore[1].transactionType).toBe('reservation');

    // Attempt to reserve 40 more when only 30 freely available MUST fail (422)
    await expect(
      createReservation(
        {
          reservationNumber: 'RES-E2E-002',
          material: String(matId),
          productionRequirement: String(reqId),
          reservedQuantity: 40,
          warehouseLocation: 'MAIN',
        },
        prodMgr
      )
    ).rejects.toMatchObject({ statusCode: 422, code: 'INSUFFICIENT_STOCK' });

    // Audit records captured across the entire chain
    const actions = auditRecords.map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'PO_CREATED',
        'PO_SUBMITTED',
        'PO_APPROVED',
        'DISPATCH_CREATED',
        'VEHICLE_ARRIVED',
        'GATE_VERIFIED',
        'FORWARDED_TO_WAREHOUSE',
        'GRN_CREATED',
        'QUALITY_INSPECTION_CREATED',
        'GRN_POSTED',
        'STOCK_INCREASED',
        'PRODUCTION_READINESS_RECALCULATED',
        'STOCK_RESERVED',
      ])
    );
  });
});
