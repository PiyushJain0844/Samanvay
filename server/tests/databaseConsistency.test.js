import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Material } from '../models/Material.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockReservation } from '../models/StockReservation.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { GateArrival } from '../models/GateArrival.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { AuditLog } from '../models/AuditLog.js';
import {
  applyStockMovement,
  createManualAdjustment,
  transferInventoryBetweenLocations,
} from '../services/inventoryService.js';
import { postGoodsReceipt } from '../services/goodsReceiptService.js';
import {
  createReservation,
  releaseReservation,
  consumeReservation,
} from '../services/reservationService.js';
import * as workflowSyncService from '../services/workflowSyncService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'db-consistency-test-secret-key-32ch';

function makeActor(role = USER_ROLES.ADMIN) {
  const id = new mongoose.Types.ObjectId();
  return {
    _id: id,
    id: String(id),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function makeMaterial(overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    materialCode: 'MAT-DB-001',
    materialName: 'Seamless Alloy Tube',
    unitOfMeasurement: 'PCS',
    reorderLevel: 30,
    minimumStockLevel: 10,
    ...overrides,
  };
}

function mockReplicaSetSession() {
  const session = {
    id: 'mock-rs-session',
    withTransaction: vi.fn(async (cb) => {
      await cb();
    }),
    endSession: vi.fn(async () => {}),
  };

  vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);

  const originalClient = mongoose.connection.client;
  Object.defineProperty(mongoose.connection, 'client', {
    configurable: true,
    writable: true,
    value: {
      topology: {
        description: { type: 'ReplicaSetWithPrimary' },
      },
    },
  });

  return {
    session,
    restore: () => {
      Object.defineProperty(mongoose.connection, 'client', {
        configurable: true,
        writable: true,
        value: originalClient,
      });
    },
  };
}

describe('Database Consistency, Transactions & Concurrency Hardening', () => {
  const originalSecret = env.JWT_SECRET;
  let restoreClient = null;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (restoreClient) {
      restoreClient();
      restoreClient = null;
    }
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('commits GRN posting, PO counters, Inventory balance, StockTransaction ledger, and AuditLog inside ONE replica-set transaction', async () => {
    const rs = mockReplicaSetSession();
    restoreClient = rs.restore;

    const actor = makeActor(USER_ROLES.WAREHOUSE_STAFF);
    const mat = makeMaterial();
    const grnId = new mongoose.Types.ObjectId();
    const poId = new mongoose.Types.ObjectId();
    const gateId = new mongoose.Types.ObjectId();

    const draftGrn = {
      _id: grnId,
      grnNumber: 'GRN-TXN-001',
      gateArrival: gateId,
      purchaseOrder: poId,
      receiptStatus: 'draft',
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          unitOfMeasurement: mat.unitOfMeasurement,
          currentReceivedQuantity: 40,
          acceptedQuantity: 35,
          rejectedQuantity: 3,
          damagedQuantity: 2,
        },
      ],
    };
    const postedGrn = { ...draftGrn, receiptStatus: 'posted', postedAt: new Date(), postedBy: actor._id };
    const poDoc = {
      _id: poId,
      status: 'dispatched',
      items: [{ material: mat._id, orderedQuantity: 40, receivedQuantity: 0, acceptedQuantity: 0 }],
      history: [],
      save: vi.fn(async function save() {
        return this;
      }),
    };
    const balanceDoc = {
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 10,
      reservedQuantity: 0,
      availableQuantity: 10,
    };

    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(draftGrn);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce({ _id: gateId, verificationStatus: 'verified' });
    const grnUpdateSpy = vi.spyOn(GoodsReceipt, 'findOneAndUpdate').mockResolvedValueOnce(postedGrn);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(poDoc);
    const txnFindSpy = vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balanceDoc);
    const invCasSpy = vi.spyOn(Inventory, 'findOneAndUpdate').mockResolvedValueOnce({
      ...balanceDoc,
      totalQuantity: 45,
      availableQuantity: 45,
    });
    const txnCreateSpy = vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );
    const auditCreateSpy = vi.spyOn(AuditLog, 'create').mockResolvedValue([]);

    const result = await postGoodsReceipt(String(grnId), { warehouseLocation: 'MAIN' }, actor);

    // Single outer transaction used; endSession always closed
    expect(rs.session.withTransaction).toHaveBeenCalledTimes(1);
    expect(rs.session.endSession).toHaveBeenCalledTimes(1);

    // Session passed through EVERY transactional DB write & idempotency check
    expect(grnUpdateSpy.mock.calls[0][2]).toMatchObject({ session: rs.session });
    expect(poDoc.save).toHaveBeenCalledWith({ session: rs.session });
    expect(txnFindSpy.mock.calls[0][2]).toMatchObject({ session: rs.session });
    expect(invCasSpy.mock.calls[0][2]).toMatchObject({ session: rs.session });
    expect(txnCreateSpy.mock.calls[0][1]).toMatchObject({ session: rs.session });
    expect(auditCreateSpy).toHaveBeenCalledTimes(2); // stock movement + GRN_POSTED
    expect(auditCreateSpy.mock.calls[0][1]).toMatchObject({ session: rs.session });
    expect(auditCreateSpy.mock.calls[1][1]).toMatchObject({ session: rs.session });

    expect(result.receiptStatus).toBe('posted');
    expect(result.inventoryPosting.postedTransactions[0].quantity).toBe(35);
    expect(result.inventoryPosting.postedTransactions[0].newQuantity).toBe(45);
  });

  it('aborts GRN transaction and suppresses post-commit readiness sync if StockTransaction write fails', async () => {
    const rs = mockReplicaSetSession();
    restoreClient = rs.restore;

    const actor = makeActor(USER_ROLES.WAREHOUSE_STAFF);
    const mat = makeMaterial();
    const grnId = new mongoose.Types.ObjectId();
    const gateId = new mongoose.Types.ObjectId();

    const draftGrn = {
      _id: grnId,
      grnNumber: 'GRN-TXN-FAIL',
      gateArrival: gateId,
      purchaseOrder: new mongoose.Types.ObjectId(),
      receiptStatus: 'draft',
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          unitOfMeasurement: mat.unitOfMeasurement,
          currentReceivedQuantity: 20,
          acceptedQuantity: 20,
          rejectedQuantity: 0,
          damagedQuantity: 0,
        },
      ],
    };

    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(draftGrn);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce({ _id: gateId, verificationStatus: 'verified' });
    vi.spyOn(GoodsReceipt, 'findOneAndUpdate').mockResolvedValueOnce({ ...draftGrn, receiptStatus: 'posted' });
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(null);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
    });
    vi.spyOn(Inventory, 'findOneAndUpdate').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 20,
      reservedQuantity: 0,
      availableQuantity: 20,
    });
    vi.spyOn(StockTransaction, 'create').mockRejectedValueOnce(new Error('Simulated ledger write failure'));
    const syncSpy = vi.spyOn(workflowSyncService, 'syncImpactedReadinessForMaterials');
    const auditCreateSpy = vi.spyOn(AuditLog, 'create').mockResolvedValue([]);

    await expect(postGoodsReceipt(String(grnId), {}, actor)).rejects.toThrow(
      'Simulated ledger write failure'
    );

    expect(rs.session.endSession).toHaveBeenCalledTimes(1);
    expect(syncSpy).not.toHaveBeenCalled();
    expect(auditCreateSpy).not.toHaveBeenCalled();
  });

  it('prevents concurrent inventory lost updates using optimistic CAS (409 INVENTORY_CONFLICT) without writing ledger entries', async () => {
    const admin = makeActor(USER_ROLES.ADMIN);
    const mat = makeMaterial();
    const balanceDoc = {
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 50,
      reservedQuantity: 10,
      availableQuantity: 40,
    };

    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balanceDoc);
    // Simulate concurrent request mutating balance before our conditional CAS executes
    const casSpy = vi.spyOn(Inventory, 'findOneAndUpdate').mockResolvedValueOnce(null);
    const txnCreateSpy = vi.spyOn(StockTransaction, 'create');

    await expect(
      createManualAdjustment(
        {
          material: String(mat._id),
          warehouseLocation: 'MAIN',
          transactionType: 'adjustment_out',
          quantity: 15,
          remarks: 'Cycle count variance adjustment',
          idempotencyKey: 'ADJ-RACE-001',
        },
        admin
      )
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVENTORY_CONFLICT' });

    expect(casSpy).toHaveBeenCalledWith(
      { _id: balanceDoc._id, totalQuantity: 50, reservedQuantity: 10 },
      expect.any(Object),
      expect.objectContaining({ new: true, runValidators: true })
    );
    expect(txnCreateSpy).not.toHaveBeenCalled();
  });

  it('prevents concurrent StockReservation release/consume races (409 RESERVATION_CONFLICT) and repeated idempotencyKey retries (409)', async () => {
    const pm = makeActor(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const mat = makeMaterial();
    const resId = new mongoose.Types.ObjectId();
    const reqId = new mongoose.Types.ObjectId();

    const activeReservation = {
      _id: resId,
      reservationNumber: 'RES-DB-001',
      material: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      unitOfMeasurement: mat.unitOfMeasurement,
      productionRequirement: reqId,
      warehouseLocation: 'MAIN',
      reservedQuantity: 40,
      consumedQuantity: 0,
      releasedQuantity: 0,
      reservationStatus: 'reserved',
      history: [],
    };
    const balanceDoc = {
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 100,
      reservedQuantity: 40,
      availableQuantity: 60,
    };

    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // 1. Repeated release retry blocked by forwarded idempotencyKey -> 409 DUPLICATE_TRANSACTION
    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(activeReservation);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce({ _id: new mongoose.Types.ObjectId() });
    const dupRelease = await request(app)
      .post(`/api/inventory/reservations/${resId}/release`)
      .set('Cookie', cookie)
      .send({ quantity: 10, idempotencyKey: 'REL-IDEMP-001' });
    expect(dupRelease.status).toBe(409);
    expect(dupRelease.body.code).toBe('DUPLICATE_TRANSACTION');

    // 2. Concurrent release & consume races (StockReservation.findOneAndUpdate returns null) -> 409 RESERVATION_CONFLICT
    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(activeReservation);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balanceDoc);
    vi.spyOn(Inventory, 'findOneAndUpdate').mockResolvedValueOnce({
      ...balanceDoc,
      totalQuantity: 100,
      reservedQuantity: 30,
      availableQuantity: 70,
    });
    vi.spyOn(StockTransaction, 'create').mockResolvedValueOnce([
      { _id: new mongoose.Types.ObjectId(), transactionNumber: 'TXN-RACE-REL' },
    ]);
    vi.spyOn(AuditLog, 'create').mockResolvedValue([]);
    vi.spyOn(StockReservation, 'findOneAndUpdate').mockResolvedValueOnce(null);

    await expect(
      releaseReservation(String(resId), { quantity: 10, idempotencyKey: 'REL-RACE-1' }, pm)
    ).rejects.toMatchObject({ statusCode: 409, code: 'RESERVATION_CONFLICT' });

    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(activeReservation);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balanceDoc);
    vi.spyOn(Inventory, 'findOneAndUpdate').mockResolvedValueOnce({
      ...balanceDoc,
      totalQuantity: 85,
      reservedQuantity: 25,
      availableQuantity: 60,
    });
    vi.spyOn(StockTransaction, 'create').mockResolvedValueOnce([
      { _id: new mongoose.Types.ObjectId(), transactionNumber: 'TXN-RACE-1' },
    ]);
    vi.spyOn(AuditLog, 'create').mockResolvedValue([]);
    vi.spyOn(StockReservation, 'findOneAndUpdate').mockResolvedValueOnce(null);

    await expect(
      consumeReservation(String(resId), { quantity: 15, idempotencyKey: 'CON-RACE-1' }, pm)
    ).rejects.toMatchObject({ statusCode: 409, code: 'RESERVATION_CONFLICT' });
  });

  it('prevents duplicate reservation creation on unique index conflict (11000) and blocks transfer abort side effects', async () => {
    const pm = makeActor(USER_ROLES.PRODUCTION_MANAGER);
    const mat = makeMaterial();
    const reqId = new mongoose.Types.ObjectId();

    // Reservation unique key error mapped cleanly to 409 DUPLICATE_RESERVATION
    vi.spyOn(AuditLog, 'create').mockResolvedValue([]);
    vi.spyOn(StockReservation, 'findOne').mockResolvedValue(null);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce({
      _id: reqId,
      requirementNumber: 'PR-DB-001',
    });
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      material: mat._id,
      warehouseLocation: 'MAIN',
      totalQuantity: 80,
      reservedQuantity: 10,
      availableQuantity: 70,
      save: vi.fn(async function save() {
        return this;
      }),
    });
    vi.spyOn(StockTransaction, 'create').mockResolvedValueOnce([
      { _id: new mongoose.Types.ObjectId(), transactionNumber: 'TXN-RES-1' },
    ]);
    vi.spyOn(StockReservation, 'create').mockRejectedValueOnce(
      Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    );

    await expect(
      createReservation(
        {
          reservationNumber: 'RES-DUP-999',
          material: String(mat._id),
          productionRequirement: String(reqId),
          reservedQuantity: 20,
          warehouseLocation: 'MAIN',
          idempotencyKey: 'RES-KEY-999',
        },
        pm
      )
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_RESERVATION' });

    // Transfer aborts transaction cleanly when destination balance update hits concurrent conflict
    const rs = mockReplicaSetSession();
    restoreClient = rs.restore;
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValue(null);
    vi.spyOn(Inventory, 'findOne')
      .mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        material: mat._id,
        warehouseLocation: 'MAIN',
        totalQuantity: 100,
        reservedQuantity: 20,
        availableQuantity: 80,
      })
      .mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        material: mat._id,
        warehouseLocation: 'WH2',
        totalQuantity: 10,
        reservedQuantity: 0,
        availableQuantity: 10,
      });
    vi.spyOn(Inventory, 'findOneAndUpdate')
      .mockResolvedValueOnce({
        _id: new mongoose.Types.ObjectId(),
        material: mat._id,
        warehouseLocation: 'MAIN',
        totalQuantity: 85,
        reservedQuantity: 20,
        availableQuantity: 65,
      })
      .mockResolvedValueOnce(null);
    vi.spyOn(StockTransaction, 'create').mockResolvedValueOnce([
      { _id: new mongoose.Types.ObjectId(), transactionNumber: 'TXN-TRF-OUT' },
    ]);
    const syncSpy = vi.spyOn(workflowSyncService, 'syncImpactedReadinessForMaterials');

    await expect(
      transferInventoryBetweenLocations(
        {
          material: String(mat._id),
          fromLocation: 'MAIN',
          toLocation: 'WH2',
          quantity: 15,
          remarks: 'Line transfer test',
          idempotencyKey: 'TRF-ABORT-01',
        },
        pm
      )
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVENTORY_CONFLICT' });
    expect(syncSpy).not.toHaveBeenCalled();
    expect(rs.session.endSession).toHaveBeenCalledTimes(1);
  });

  it('enforces schema-level Inventory negative bounds and StockTransaction ledger immutability hooks', async () => {
    // 1. Inventory schema invariant rejects reservedQuantity > totalQuantity
    const badInv = new Inventory({
      material: new mongoose.Types.ObjectId(),
      materialCodeSnapshot: 'MAT-01',
      materialNameSnapshot: 'Alloy Bar',
      unitOfMeasurement: 'KG',
      warehouseLocation: 'MAIN',
      totalQuantity: 10,
      reservedQuantity: 15,
    });
    await expect(badInv.validate()).rejects.toThrow(/negative/i);

    // 2. Direct applyStockMovement rejects zero/negative quantities
    await expect(
      applyStockMovement({
        materialId: new mongoose.Types.ObjectId(),
        materialCodeSnapshot: 'MAT-01',
        materialNameSnapshot: 'Alloy Bar',
        unitOfMeasurement: 'KG',
        transactionType: 'adjustment_in',
        referenceType: 'manual_adjustment',
        quantity: 0,
        actor: makeActor(USER_ROLES.ADMIN),
      })
    ).rejects.toMatchObject({ statusCode: 422, code: 'INVALID_QUANTITY' });

    // 3. StockTransaction pre-hooks reject all update, replace, and delete query mutations
    const id = new mongoose.Types.ObjectId();
    for (const op of [
      () => StockTransaction.updateOne({ _id: id }, { quantity: 999 }).exec(),
      () => StockTransaction.findOneAndUpdate({ _id: id }, { quantity: 999 }).exec(),
      () => StockTransaction.updateMany({}, { quantity: 999 }).exec(),
      () => StockTransaction.replaceOne({ _id: id }, { quantity: 999 }).exec(),
      () => StockTransaction.deleteOne({ _id: id }).exec(),
      () => StockTransaction.findOneAndDelete({ _id: id }).exec(),
      () => StockTransaction.deleteMany({}).exec(),
    ]) {
      await expect(op()).rejects.toThrow(/immutable/i);
    }
  });
});
