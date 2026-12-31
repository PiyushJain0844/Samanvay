import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { computeItemTotals, computeOrderTotals } from '../services/purchaseOrderService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'po-test-jwt-secret-key-at-least-32-chars-long';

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

function makeSupplier(overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    supplierCode: 'SUP-001',
    companyName: 'Bharat Steel Works',
    status: 'active',
    ...overrides,
  };
}

function makeMaterial(overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    materialCode: 'RM-STEEL-12',
    materialName: 'Mild Steel Rod 12mm',
    unitOfMeasurement: 'KG',
    status: 'active',
    ...overrides,
  };
}

function makePoDoc(supplier, material, overrides = {}) {
  const doc = {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    poNumber: 'PO-2026-0001',
    supplier: supplier._id,
    supplierCodeSnapshot: supplier.supplierCode,
    supplierNameSnapshot: supplier.companyName,
    orderDate: new Date('2026-03-01'),
    expectedDeliveryDate: new Date('2026-03-10'),
    deliveryAddress: 'Plant Gate 1',
    items: [
      {
        _id: new mongoose.Types.ObjectId(),
        material: material._id,
        materialCodeSnapshot: material.materialCode,
        materialNameSnapshot: material.materialName,
        description: '',
        orderedQuantity: 10,
        dispatchedQuantity: 0,
        receivedQuantity: 0,
        acceptedQuantity: 0,
        unitOfMeasurement: material.unitOfMeasurement,
        unitPrice: 100,
        taxPercentage: 18,
        lineSubtotal: 1000,
        lineTaxAmount: 180,
        lineTotal: 1180,
      },
    ],
    subtotal: 1000,
    taxAmount: 180,
    totalAmount: 1180,
    notes: '',
    termsAndConditions: '',
    status: 'draft',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    approvedBy: null,
    approvedAt: null,
    history: [
      {
        action: 'PO_CREATED',
        fromStatus: null,
        toStatus: 'draft',
        note: '',
        actor: new mongoose.Types.ObjectId(),
        actorName: 'Purchase Manager',
        actorRole: 'purchase_manager',
        timestamp: new Date('2026-03-01T10:00:00.000Z'),
      },
    ],
    createdAt: new Date('2026-03-01T10:00:00.000Z'),
    updatedAt: new Date('2026-03-01T10:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
  return doc;
}

describe('Purchase Order calculations & BR-01 inventory isolation', () => {
  it('computes accurate line and order totals with rounding', () => {
    const line1 = computeItemTotals({ orderedQuantity: 3, unitPrice: 33.33, taxPercentage: 18 });
    expect(line1).toEqual({ lineSubtotal: 99.99, lineTaxAmount: 18, lineTotal: 117.99 });

    const line2 = computeItemTotals({ orderedQuantity: 5, unitPrice: 20, taxPercentage: 5 });
    expect(line2).toEqual({ lineSubtotal: 100, lineTaxAmount: 5, lineTotal: 105 });

    expect(computeOrderTotals([line1, line2])).toEqual({
      subtotal: 199.99,
      taxAmount: 23,
      totalAmount: 222.99,
    });
  });

  it('never touches inventory models or collections inside purchaseOrderService (BR-01)', () => {
    const serviceSource = fs.readFileSync(
      path.resolve(process.cwd(), 'services/purchaseOrderService.js'),
      'utf8'
    );
    expect(serviceSource).not.toMatch(/inventoryBalance|stockTransaction|Inventory\.|StockTransaction/i);
  });
});

describe('Purchase Order APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('POST /api/purchase-orders blocks unauthenticated (401) and unauthorized roles (403)', async () => {
    const supId = new mongoose.Types.ObjectId().toString();
    const matId = new mongoose.Types.ObjectId().toString();
    const payload = {
      poNumber: 'PO-2026-0001',
      supplier: supId,
      orderDate: '2026-03-01',
      expectedDeliveryDate: '2026-03-10',
      items: [{ material: matId, orderedQuantity: 10, unitPrice: 100, taxPercentage: 18 }],
    };

    expect((await request(app).post('/api/purchase-orders').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/purchase-orders')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('POST /api/purchase-orders creates PO with snapshots & server-calculated totals', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const sup = makeSupplier();
    const mat = makeMaterial();

    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(sup);
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(PurchaseOrder, 'create').mockImplementationOnce(async (data) =>
      makePoDoc(sup, mat, { ...data, _id: new mongoose.Types.ObjectId() })
    );
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValueOnce({});

    const res = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({
        poNumber: 'po-2026-0001',
        supplier: String(sup._id),
        orderDate: '2026-03-01',
        expectedDeliveryDate: '2026-03-10',
        items: [{ material: String(mat._id), orderedQuantity: 10, unitPrice: 100, taxPercentage: 18 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.purchaseOrder.poNumber).toBe('PO-2026-0001');
    expect(res.body.data.purchaseOrder.subtotal).toBe(1000);
    expect(res.body.data.purchaseOrder.taxAmount).toBe(180);
    expect(res.body.data.purchaseOrder.totalAmount).toBe(1180);
    expect(res.body.data.purchaseOrder.items[0].materialCodeSnapshot).toBe('RM-STEEL-12');
    expect(res.body.data.purchaseOrder.supplierNameSnapshot).toBe('Bharat Steel Works');
  });

  it('rejects duplicate PO number (409), invalid/inactive supplier, invalid/inactive material', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    const sup = makeSupplier();
    const mat = makeMaterial();

    const basePayload = {
      poNumber: 'PO-2026-0001',
      supplier: String(sup._id),
      orderDate: '2026-03-01',
      expectedDeliveryDate: '2026-03-10',
      items: [{ material: String(mat._id), orderedQuantity: 10, unitPrice: 100, taxPercentage: 18 }],
    };

    // Duplicate PO number
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(makePoDoc(sup, mat));
    expect((await request(app).post('/api/purchase-orders').set('Cookie', cookie).send(basePayload)).status).toBe(409);

    // Invalid (missing) supplier
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(null);
    expect((await request(app).post('/api/purchase-orders').set('Cookie', cookie).send(basePayload)).status).toBe(404);

    // Inactive supplier
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(makeSupplier({ status: 'inactive' }));
    const inactSup = await request(app).post('/api/purchase-orders').set('Cookie', cookie).send(basePayload);
    expect(inactSup.status).toBe(422);
    expect(inactSup.body.code).toBe('SUPPLIER_INACTIVE');

    // Invalid (missing) material
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(sup);
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(null);
    expect((await request(app).post('/api/purchase-orders').set('Cookie', cookie).send(basePayload)).status).toBe(404);

    // Inactive material
    vi.spyOn(PurchaseOrder, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(sup);
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(makeMaterial({ status: 'inactive' }));
    const inactMat = await request(app).post('/api/purchase-orders').set('Cookie', cookie).send(basePayload);
    expect(inactMat.status).toBe(422);
    expect(inactMat.body.code).toBe('MATERIAL_INACTIVE');
  });

  it('rejects invalid qty, negative price, tax > 100, and expected date earlier than order date', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const supId = new mongoose.Types.ObjectId().toString();
    const matId = new mongoose.Types.ObjectId().toString();

    const badQty = await request(app).post('/api/purchase-orders').set('Cookie', cookie).send({
      poNumber: 'PO-2026-0099',
      supplier: supId,
      orderDate: '2026-03-10',
      expectedDeliveryDate: '2026-03-01',
      items: [{ material: matId, orderedQuantity: 0, unitPrice: -5, taxPercentage: 120 }],
    });
    expect(badQty.status).toBe(400);
    expect(badQty.body.code).toBe('VALIDATION_ERROR');
  });

  it('enforces controlled workflow endpoints, blocks editing approved PO, and returns history', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const plant = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const sup = makeSupplier();
    const mat = makeMaterial();
    const poDoc = makePoDoc(sup, mat, { status: 'draft', createdBy: pm._id });
    const submittedDoc = makePoDoc(sup, mat, {
      ...poDoc,
      status: 'pending_approval',
      submittedBy: pm._id,
    });
    const approvedDoc = makePoDoc(sup, mat, {
      ...submittedDoc,
      status: 'approved',
      approvedBy: plant._id,
    });

    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValue({});

    // Submit draft -> pending_approval
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(poDoc);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValueOnce(submittedDoc);
    const submitRes = await request(app)
      .post(`/api/purchase-orders/${poDoc._id}/submit`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({});
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.purchaseOrder.status).toBe('pending_approval');

    // purchase_manager cannot approve
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    const pmApprove = await request(app)
      .post(`/api/purchase-orders/${poDoc._id}/approve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({});
    expect(pmApprove.status).toBe(403);

    // plant_manager approves
    vi.spyOn(User, 'findById').mockResolvedValueOnce(plant);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(submittedDoc);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValueOnce(approvedDoc);
    const plantApprove = await request(app)
      .post(`/api/purchase-orders/${poDoc._id}/approve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(plant)}`)
      .send({});
    expect(plantApprove.status).toBe(200);
    expect(plantApprove.body.data.purchaseOrder.status).toBe('approved');

    // Editing approved PO is blocked
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(approvedDoc);
    const editApproved = await request(app)
      .patch(`/api/purchase-orders/${poDoc._id}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ notes: 'Sneaky edit' });
    expect(editApproved.status).toBe(422);
    expect(editApproved.body.code).toBe('PO_NOT_EDITABLE');

    // History endpoint falls back cleanly to embedded history when event collection empty
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(approvedDoc),
    });
    vi.spyOn(PurchaseOrderEvent, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValueOnce([]),
    });
    const histRes = await request(app)
      .get(`/api/purchase-orders/${poDoc._id}/history`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.history.length).toBeGreaterThanOrEqual(1);
  });

  it('masks pricing fields for gate_staff on GET /api/purchase-orders', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const sup = makeSupplier();
    const mat = makeMaterial();
    const poDoc = makePoDoc(sup, mat);

    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    vi.spyOn(PurchaseOrder, 'find').mockReturnValueOnce({
      populate: vi.fn().mockReturnThis(),
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([poDoc]),
    });
    vi.spyOn(PurchaseOrder, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get('/api/purchase-orders')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.purchaseOrders[0]).not.toHaveProperty('totalAmount');
    expect(res.body.data.purchaseOrders[0].items[0]).not.toHaveProperty('unitPrice');
  });
});
