import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Material } from '../models/Material.js';
import { Inventory } from '../models/Inventory.js';
import { WarehouseLocation } from '../models/WarehouseLocation.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { GateArrival } from '../models/GateArrival.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { applyStockMovement } from '../services/inventoryService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'inventory-ledger-test-secret-key-32-chars';

function makeAuthUser(role) {
  return {
    _id: new mongoose.Types.ObjectId(),
    id: String(new mongoose.Types.ObjectId()),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function makeMaterialDoc(overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    materialCode: 'MAT-STL-001',
    materialName: 'MS Steel Rod 12mm',
    unitOfMeasurement: 'KG',
    reorderLevel: 50,
    minimumStockLevel: 20,
    ...overrides,
  };
}

function makeInventoryDoc(material, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    material: material._id,
    materialCodeSnapshot: material.materialCode,
    materialNameSnapshot: material.materialName,
    unitOfMeasurement: material.unitOfMeasurement,
    warehouseLocation: 'MAIN',
    totalQuantity: 100,
    reservedQuantity: 30,
    availableQuantity: 70,
    lastTransactionAt: new Date('2026-03-08T10:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Inventory Foundation & Stock Transaction Ledger', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('posts ONLY accepted quantity from a posted GRN (excluding rejected and damaged) and creates a StockTransaction', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const mat = makeMaterialDoc();
    const grnId = new mongoose.Types.ObjectId();

    const draftGrn = {
      _id: grnId,
      grnNumber: 'GRN-2026-0050',
      gateArrival: new mongoose.Types.ObjectId(),
      purchaseOrder: new mongoose.Types.ObjectId(),
      receiptStatus: 'draft',
      items: [
        {
          material: mat._id,
          materialCodeSnapshot: mat.materialCode,
          materialNameSnapshot: mat.materialName,
          unitOfMeasurement: mat.unitOfMeasurement,
          currentReceivedQuantity: 50,
          acceptedQuantity: 45,
          rejectedQuantity: 3,
          damagedQuantity: 2,
        },
      ],
    };
    const postedGrn = { ...draftGrn, receiptStatus: 'posted', postedAt: new Date(), postedBy: wh._id };

    const balance = makeInventoryDoc(mat, { totalQuantity: 10, reservedQuantity: 0, availableQuantity: 10 });
    const createdTxns = [];

    vi.spyOn(User, 'findById').mockResolvedValueOnce(wh);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(draftGrn);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce({ _id: draftGrn.gateArrival, verificationStatus: 'verified' });
    vi.spyOn(GoodsReceipt, 'findOneAndUpdate').mockResolvedValueOnce(postedGrn);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(null);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balance);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) => {
      createdTxns.push(...docs);
      return docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }));
    });

    const res = await request(app)
      .post(`/api/goods-receipts/${grnId}/post`)
      .set('Cookie', cookie)
      .send({ warehouseLocation: 'MAIN' });

    expect(res.status).toBe(200);
    // Only acceptedQuantity (45) posted! 3 rejected + 2 damaged strictly excluded!
    expect(balance.totalQuantity).toBe(55);
    expect(balance.availableQuantity).toBe(55);
    expect(createdTxns).toHaveLength(1);
    expect(createdTxns[0].transactionType).toBe('goods_receipt_in');
    expect(createdTxns[0].quantity).toBe(45);
    expect(createdTxns[0].previousQuantity).toBe(10);
    expect(createdTxns[0].newQuantity).toBe(55);
    expect(createdTxns[0].idempotencyKey).toBe(`GRN:${grnId}:MAT:${mat._id}:LOC:MAIN`);

    // Repeated GRN posting blocked (409)
    vi.spyOn(User, 'findById').mockResolvedValueOnce(wh);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(postedGrn);
    const repeatRes = await request(app)
      .post(`/api/goods-receipts/${grnId}/post`)
      .set('Cookie', cookie)
      .send({});
    expect(repeatRes.status).toBe(409);
    expect(repeatRes.body.code).toBe('DUPLICATE_GRN_POSTING');
  });

  it('enforces reservation-aware availability and prevents negative inventory', async () => {
    const mat = makeMaterialDoc();
    const balance = makeInventoryDoc(mat, { totalQuantity: 100, reservedQuantity: 60, availableQuantity: 40 });
    const actor = makeAuthUser(USER_ROLES.ADMIN);

    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balance);
    await expect(
      applyStockMovement({
        materialId: mat._id,
        materialCodeSnapshot: mat.materialCode,
        materialNameSnapshot: mat.materialName,
        unitOfMeasurement: mat.unitOfMeasurement,
        transactionType: 'adjustment_out',
        referenceType: 'manual_adjustment',
        quantity: 50, // Available is only 40 (60 reserved!)
        remarks: 'Should fail',
        actor,
      })
    ).rejects.toMatchObject({ statusCode: 422, code: 'INSUFFICIENT_STOCK' });
    expect(balance.totalQuantity).toBe(100);
    expect(balance.reservedQuantity).toBe(60);

    // Reservation decreases available while preserving total
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balance);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );
    const res = await applyStockMovement({
      materialId: mat._id,
      materialCodeSnapshot: mat.materialCode,
      materialNameSnapshot: mat.materialName,
      unitOfMeasurement: mat.unitOfMeasurement,
      transactionType: 'reservation',
      referenceType: 'production_requirement',
      quantity: 25,
      remarks: 'Allocated to batch B-10',
      actor,
    });
    expect(res.balance.totalQuantity).toBe(100);
    expect(res.balance.reservedQuantity).toBe(85);
    expect(res.balance.availableQuantity).toBe(15);
  });

  it('prevents duplicate transactions via idempotencyKey (409)', async () => {
    const mat = makeMaterialDoc();
    const actor = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce({ _id: new mongoose.Types.ObjectId() });

    await expect(
      applyStockMovement({
        materialId: mat._id,
        materialCodeSnapshot: mat.materialCode,
        materialNameSnapshot: mat.materialName,
        unitOfMeasurement: mat.unitOfMeasurement,
        transactionType: 'adjustment_in',
        referenceType: 'manual_adjustment',
        quantity: 10,
        idempotencyKey: 'ADJ-DUP-001',
        actor,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_TRANSACTION' });
  });

  it('blocks unauthorized manual adjustments (401/403) and allows admin/plant_manager', async () => {
    const mat = makeMaterialDoc();
    const payload = {
      material: String(mat._id),
      warehouseLocation: 'MAIN',
      transactionType: 'adjustment_in',
      quantity: 15,
      remarks: 'Cycle count surplus verified',
    };

    expect((await request(app).post('/api/inventory/adjustments').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.GATE_STAFF,
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.PRODUCTION_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/inventory/adjustments')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }

    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const balance = makeInventoryDoc(mat, { totalQuantity: 20, reservedQuantity: 5, availableQuantity: 15 });
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balance);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );

    const okRes = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`)
      .send(payload);
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.inventory.totalQuantity).toBe(35);
    expect(okRes.body.data.inventory.availableQuantity).toBe(30);
    expect(okRes.body.data.transaction.transactionType).toBe('adjustment_in');
  });

  it('computes low-stock indicators on GET /api/inventory and blocks invalid adjustment reason (400)', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    const mat = makeMaterialDoc({ reorderLevel: 50 });
    const lowBalance = makeInventoryDoc(mat, { totalQuantity: 30, reservedQuantity: 10, availableQuantity: 20 });

    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    vi.spyOn(Inventory, 'find').mockReturnValueOnce({
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValueOnce([lowBalance]),
    });
    vi.spyOn(Inventory, 'countDocuments').mockResolvedValueOnce(1);
    vi.spyOn(Material, 'find').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce([mat]),
    });

    const listRes = await request(app).get('/api/inventory').set('Cookie', cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.inventory[0].isLowStock).toBe(true);
    expect(listRes.body.data.inventory[0].availableQuantity).toBe(20);

    // Missing/short reason blocked
    const badAdj = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', cookie)
      .send({
        material: String(mat._id),
        transactionType: 'adjustment_in',
        quantity: 5,
        remarks: 'ok',
      });
    expect(badAdj.status).toBe(400);
  });

  it('prevents direct mutations on StockTransaction schema middleware', () => {
    const schemaHooks = StockTransaction.schema.s.hooks;
    expect(schemaHooks._pres.has('updateOne')).toBe(true);
    expect(schemaHooks._pres.has('findOneAndUpdate')).toBe(true);
    expect(schemaHooks._pres.has('deleteOne')).toBe(true);
    expect(schemaHooks._pres.has('findOneAndDelete')).toBe(true);
  });

  it('creates structured WarehouseLocations, blocks duplicates (409) and unauthorized roles (403)', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);

    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    const denied = await request(app)
      .post('/api/inventory/locations')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
      .send({ warehouse: 'WH1', zone: 'ZA' });
    expect(denied.status).toBe(403);

    vi.spyOn(User, 'findById').mockResolvedValue(wh);
    const whCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;

    vi.spyOn(WarehouseLocation, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(WarehouseLocation, 'create').mockImplementationOnce(async (data) => ({
      _id: new mongoose.Types.ObjectId(),
      ...data,
    }));
    const okRes = await request(app)
      .post('/api/inventory/locations')
      .set('Cookie', whCookie)
      .send({ warehouse: 'wh1', zone: 'za', rack: 'r1', shelf: 's2', bin: 'b3', maxCapacity: 500 });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.location.locationCode).toBe('WH1-ZA-R1-S2-B3');

    vi.spyOn(WarehouseLocation, 'findOne').mockResolvedValueOnce({ _id: new mongoose.Types.ObjectId() });
    const dupRes = await request(app)
      .post('/api/inventory/locations')
      .set('Cookie', whCookie)
      .send({ warehouse: 'WH1', zone: 'ZA', rack: 'R1', shelf: 'S2', bin: 'B3' });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_LOCATION_CODE');
  });

  it('transfers available stock atomically across locations preserving total inventory and computes overstock summary', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const mat = makeMaterialDoc({ reorderLevel: 50 }); // overstockThreshold = 100
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    // Same location rejected
    const sameLoc = await request(app)
      .post('/api/inventory/transfers')
      .set('Cookie', cookie)
      .send({
        material: String(mat._id),
        fromLocation: 'MAIN',
        toLocation: 'MAIN',
        quantity: 10,
        remarks: 'Invalid same location',
      });
    expect(sameLoc.status).toBe(400);

    // Valid transfer MAIN (100 total, 20 reserved, 80 avail) -> WH1-ZA (10 total, 0 reserved)
    const srcBal = makeInventoryDoc(mat, { warehouseLocation: 'MAIN', totalQuantity: 100, reservedQuantity: 20, availableQuantity: 80 });
    const dstBal = makeInventoryDoc(mat, { warehouseLocation: 'WH1-ZA', totalQuantity: 10, reservedQuantity: 0, availableQuantity: 10 });
    const txns = [];

    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(srcBal).mockResolvedValueOnce(dstBal);
    vi.spyOn(StockTransaction, 'create').mockImplementation(async (docs) => {
      txns.push(...docs);
      return docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }));
    });

    const trfRes = await request(app)
      .post('/api/inventory/transfers')
      .set('Cookie', cookie)
      .send({
        material: String(mat._id),
        fromLocation: 'MAIN',
        toLocation: 'WH1-ZA',
        quantity: 25,
        remarks: 'Stage material for line 2',
      });
    expect(trfRes.status).toBe(201);
    expect(srcBal.totalQuantity).toBe(75);
    expect(srcBal.availableQuantity).toBe(55);
    expect(dstBal.totalQuantity).toBe(35);
    expect(srcBal.totalQuantity + dstBal.totalQuantity).toBe(110); // Conserved!
    expect(txns.map((t) => t.transactionType)).toEqual(['transfer_out', 'transfer_in']);

    // Warehouse summary identifies overstock (150 available > 100 threshold)
    const overBal = makeInventoryDoc(mat, { warehouseLocation: 'MAIN', totalQuantity: 150, reservedQuantity: 0, availableQuantity: 150 });
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([overBal]);
    vi.spyOn(Material, 'find').mockReturnValueOnce({ select: vi.fn().mockResolvedValueOnce([mat]) });
    const whRes = await request(app).get('/api/inventory/warehouses').set('Cookie', cookie);
    expect(whRes.status).toBe(200);
    expect(whRes.body.data.warehouses[0].overstockCount).toBe(1);
  });
});
