import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { GateArrival } from '../models/GateArrival.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import * as inventoryService from '../services/inventoryService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'goods-receipts-test-secret-key-32-chars-min';

function makeAuthUser(role) {
  return {
    _id: new mongoose.Types.ObjectId(),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function makeFixture() {
  const supplierId = new mongoose.Types.ObjectId();
  const materialId = new mongoose.Types.ObjectId();
  const poId = new mongoose.Types.ObjectId();
  const dispatchId = new mongoose.Types.ObjectId();
  const gateArrivalId = new mongoose.Types.ObjectId();

  const po = {
    _id: poId,
    poNumber: 'PO-2026-0001',
    supplier: supplierId,
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    status: 'dispatched',
    items: [
      {
        material: materialId,
        materialCodeSnapshot: 'MAT-STL-001',
        materialNameSnapshot: 'MS Steel Rod 12mm',
        orderedQuantity: 100,
        receivedQuantity: 0,
        acceptedQuantity: 0,
        unitOfMeasurement: 'KG',
      },
    ],
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
  };

  const dispatch = {
    _id: dispatchId,
    dispatchNumber: 'DSP-2026-0001',
    purchaseOrder: poId,
    supplier: supplierId,
    items: [
      {
        material: materialId,
        materialCodeSnapshot: 'MAT-STL-001',
        materialNameSnapshot: 'MS Steel Rod 12mm',
        dispatchedQuantity: 60,
        unitOfMeasurement: 'KG',
      },
    ],
  };

  const gateArrival = {
    _id: gateArrivalId,
    gateEntryNumber: 'GE-2026-0001',
    dispatch: dispatchId,
    purchaseOrder: poId,
    supplier: supplierId,
    verificationStatus: 'verified',
    status: 'forwarded_to_warehouse',
    arrivalStatus: 'sent_to_warehouse',
  };

  return { supplierId, materialId, po, dispatch, gateArrival };
}

function makeGrnDoc(fixture, overrides = {}) {
  const now = new Date('2026-03-08T10:00:00.000Z');
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    grnNumber: 'GRN-2026-0001',
    gateArrival: fixture.gateArrival._id,
    gateEntryNumberSnapshot: 'GE-2026-0001',
    dispatch: fixture.dispatch._id,
    dispatchNumberSnapshot: 'DSP-2026-0001',
    purchaseOrder: fixture.po._id,
    poNumberSnapshot: 'PO-2026-0001',
    supplier: fixture.supplierId,
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    receivedDate: now,
    warehouseStaff: new mongoose.Types.ObjectId(),
    items: [
      {
        material: fixture.materialId,
        materialCodeSnapshot: 'MAT-STL-001',
        materialNameSnapshot: 'MS Steel Rod 12mm',
        orderedQuantity: 100,
        dispatchedQuantity: 60,
        previouslyReceivedQuantity: 0,
        currentReceivedQuantity: 50,
        acceptedQuantity: 45,
        rejectedQuantity: 3,
        damagedQuantity: 2,
        shortQuantity: 10,
        excessQuantity: 0,
        unitOfMeasurement: 'KG',
        remarks: '',
      },
    ],
    receiptStatus: 'draft',
    remarks: '',
    postedAt: null,
    postedBy: null,
    history: [],
    createdAt: now,
    updatedAt: now,
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Goods Receipt BR-04 / BR-09 / BR-10 inventory isolation', () => {
  it('never writes inventoryBalances or stockTransactions inside goodsReceiptService', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/goodsReceiptService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/InventoryBalance\.|StockTransaction\.|stockTransactions\.insert/i);
  });
});

describe('Goods Receipt Management APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthenticated (401) and unauthorized roles (403) from creating or posting GRNs', async () => {
    const f = makeFixture();
    const payload = {
      grnNumber: 'GRN-2026-0001',
      gateArrival: String(f.gateArrival._id),
      items: [
        {
          material: String(f.materialId),
          currentReceivedQuantity: 50,
          acceptedQuantity: 50,
        },
      ],
    };

    expect((await request(app).post('/api/goods-receipts').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.GATE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/goods-receipts')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('rejects unverified gate arrival (422), missing gate arrival (404), and duplicate GRN number (409)', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const f = makeFixture();
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    const payload = {
      grnNumber: 'GRN-2026-0001',
      gateArrival: String(f.gateArrival._id),
      items: [{ material: String(f.materialId), currentReceivedQuantity: 10, acceptedQuantity: 10 }],
    };

    // Duplicate GRN number
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(makeGrnDoc(f));
    const dupRes = await request(app).post('/api/goods-receipts').set('Cookie', cookie).send(payload);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_GRN_NUMBER');

    // Missing gate arrival
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(null);
    const missRes = await request(app).post('/api/goods-receipts').set('Cookie', cookie).send(payload);
    expect(missRes.status).toBe(404);

    // Unverified gate arrival
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce({
      ...f.gateArrival,
      verificationStatus: 'discrepancy_found',
    });
    const unverifiedRes = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', cookie)
      .send(payload);
    expect(unverifiedRes.status).toBe(422);
    expect(unverifiedRes.body.code).toBe('GATE_NOT_VERIFIED');
  });

  it('rejects invalid references (PO/dispatch mismatch) and unbalanced quantities (422)', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const f = makeFixture();
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    // Material not on PO
    const otherMaterialId = new mongoose.Types.ObjectId();
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(f.gateArrival);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(f.dispatch);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(f.po);
    vi.spyOn(GoodsReceipt, 'find').mockResolvedValueOnce([]);

    const poMismatch = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', cookie)
      .send({
        grnNumber: 'GRN-2026-0002',
        gateArrival: String(f.gateArrival._id),
        items: [{ material: String(otherMaterialId), currentReceivedQuantity: 10, acceptedQuantity: 10 }],
      });
    expect(poMismatch.status).toBe(422);
    expect(poMismatch.body.code).toBe('MATERIAL_PO_MISMATCH');

    // Accepted + rejected + damaged != physically received
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(f.gateArrival);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(f.dispatch);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(f.po);
    vi.spyOn(GoodsReceipt, 'find').mockResolvedValueOnce([]);

    const unbalanced = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', cookie)
      .send({
        grnNumber: 'GRN-2026-0003',
        gateArrival: String(f.gateArrival._id),
        items: [
          {
            material: String(f.materialId),
            currentReceivedQuantity: 50,
            acceptedQuantity: 45,
            rejectedQuantity: 2,
            damagedQuantity: 1,
          },
        ],
      });
    expect(unbalanced.status).toBe(422);
    expect(unbalanced.body.code).toBe('QUANTITY_RECONCILIATION_ERROR');
  });

  it('creates partial receipt with rejected/damaged/short quantities and excess receipt cleanly', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const f = makeFixture();
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    // Partial receipt: dispatched 60, received 50 (45 accepted, 3 rejected, 2 damaged -> short 10)
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(f.gateArrival);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(f.dispatch);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(f.po);
    vi.spyOn(GoodsReceipt, 'find').mockResolvedValueOnce([]);
    vi.spyOn(GoodsReceipt, 'create').mockImplementationOnce(async (data) => makeGrnDoc(f, data));

    const partialRes = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', cookie)
      .send({
        grnNumber: 'GRN-2026-0010',
        gateArrival: String(f.gateArrival._id),
        items: [
          {
            material: String(f.materialId),
            currentReceivedQuantity: 50,
            acceptedQuantity: 45,
            rejectedQuantity: 3,
            damagedQuantity: 2,
          },
        ],
      });

    expect(partialRes.status).toBe(201);
    expect(partialRes.body.data.goodsReceipt.receiptStatus).toBe('draft');
    const item = partialRes.body.data.goodsReceipt.items[0];
    expect(item.shortQuantity).toBe(10);
    expect(item.excessQuantity).toBe(0);
    expect(item.rejectedQuantity).toBe(3);
    expect(item.damagedQuantity).toBe(2);

    // Excess receipt: previously received 50 for same dispatch, now received 15 -> remaining expected 10 -> excess 5
    const prevPosted = makeGrnDoc(f, { receiptStatus: 'posted' });
    vi.spyOn(GoodsReceipt, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(f.gateArrival);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(f.dispatch);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(f.po);
    vi.spyOn(GoodsReceipt, 'find').mockResolvedValueOnce([prevPosted]);
    vi.spyOn(GoodsReceipt, 'create').mockImplementationOnce(async (data) => makeGrnDoc(f, data));

    const excessRes = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', cookie)
      .send({
        grnNumber: 'GRN-2026-0011',
        gateArrival: String(f.gateArrival._id),
        items: [
          {
            material: String(f.materialId),
            currentReceivedQuantity: 15,
            acceptedQuantity: 15,
          },
        ],
      });

    expect(excessRes.status).toBe(201);
    expect(excessRes.body.data.goodsReceipt.items[0].previouslyReceivedQuantity).toBe(50);
    expect(excessRes.body.data.goodsReceipt.items[0].excessQuantity).toBe(5);
    expect(excessRes.body.data.goodsReceipt.items[0].shortQuantity).toBe(0);
  });

  it('posts GRN idempotently, blocks duplicate posting (409), blocks PATCH to posted (400), and updates PO status', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const f = makeFixture();
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    const draftGrn = makeGrnDoc(f, { receiptStatus: 'draft' });
    const postedGrn = makeGrnDoc(f, {
      ...draftGrn,
      receiptStatus: 'posted',
      postedAt: new Date(),
      postedBy: wh._id,
    });

    // Cannot bypass /post via PATCH
    const patchPosted = await request(app)
      .patch(`/api/goods-receipts/${draftGrn._id}`)
      .set('Cookie', cookie)
      .send({ receiptStatus: 'posted' });
    expect(patchPosted.status).toBe(400);

    // First post succeeds & updates PO to partially_received (50 < 100)
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(draftGrn);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(f.gateArrival);
    vi.spyOn(GoodsReceipt, 'findOneAndUpdate').mockResolvedValueOnce(postedGrn);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(f.po);
    vi.spyOn(inventoryService, 'postAcceptedGrnToInventory').mockResolvedValueOnce({
      warehouseLocation: 'MAIN',
      postedTransactions: [],
    });

    const postRes = await request(app)
      .post(`/api/goods-receipts/${draftGrn._id}/post`)
      .set('Cookie', cookie)
      .send({ comment: 'Verified dock count' });
    expect(postRes.status).toBe(200);
    expect(postRes.body.data.goodsReceipt.receiptStatus).toBe('posted');
    expect(f.po.status).toBe('partially_received');
    expect(f.po.items[0].receivedQuantity).toBe(50);
    expect(f.po.items[0].acceptedQuantity).toBe(45);
    expect(f.po.save).toHaveBeenCalledTimes(1);

    // Duplicate posting rejected (409)
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(postedGrn);
    const dupPost = await request(app)
      .post(`/api/goods-receipts/${postedGrn._id}/post`)
      .set('Cookie', cookie)
      .send({});
    expect(dupPost.status).toBe(409);
    expect(dupPost.body.code).toBe('DUPLICATE_GRN_POSTING');

    // Editing posted GRN blocked (422)
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(postedGrn);
    const editPosted = await request(app)
      .patch(`/api/goods-receipts/${postedGrn._id}`)
      .set('Cookie', cookie)
      .send({ remarks: 'Should fail' });
    expect(editPosted.status).toBe(422);
    expect(editPosted.body.code).toBe('GRN_LOCKED');
  });

  it('returns sorted history on GET /api/goods-receipts/:id/history', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const f = makeFixture();
    const grn = makeGrnDoc(f, {
      history: [
        {
          action: 'GRN_CREATED',
          previousStatus: null,
          newStatus: 'draft',
          performedBy: wh._id,
          timestamp: new Date('2026-03-08T10:00:00.000Z'),
        },
        {
          action: 'GRN_POSTED',
          previousStatus: 'draft',
          newStatus: 'posted',
          performedBy: wh._id,
          timestamp: new Date('2026-03-08T11:00:00.000Z'),
        },
      ],
    });

    vi.spyOn(User, 'findById').mockResolvedValueOnce(wh);
    vi.spyOn(GoodsReceipt, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(grn),
    });

    const res = await request(app)
      .get(`/api/goods-receipts/${grn._id}/history`)
      .set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.history[0].action).toBe('GRN_POSTED');
    expect(res.body.data.history[1].action).toBe('GRN_CREATED');
  });
});
