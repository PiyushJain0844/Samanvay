import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'dispatch-test-jwt-secret-key-at-least-32-chars';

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

function makePoDoc(overrides = {}) {
  const supplierId = overrides.supplier || new mongoose.Types.ObjectId();
  const materialId = overrides.materialId || new mongoose.Types.ObjectId();
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    poNumber: 'PO-2026-0001',
    supplier: supplierId,
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    status: 'approved',
    items: overrides.items || [
      {
        _id: new mongoose.Types.ObjectId(),
        material: materialId,
        materialCodeSnapshot: 'RM-STEEL-12',
        materialNameSnapshot: 'Mild Steel Rod 12mm',
        orderedQuantity: 100,
        dispatchedQuantity: 0,
        receivedQuantity: 0,
        acceptedQuantity: 0,
        unitOfMeasurement: 'KG',
      },
    ],
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeDispatchDoc(po, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    dispatchNumber: 'DSP-2026-0001',
    purchaseOrder: po._id,
    poNumberSnapshot: po.poNumber,
    supplier: po.supplier,
    supplierCodeSnapshot: po.supplierCodeSnapshot,
    supplierNameSnapshot: po.supplierNameSnapshot,
    dispatchDate: new Date('2026-03-05'),
    expectedArrivalDate: new Date('2026-03-08'),
    transporterName: 'SafeFreight Logistics',
    vehicleNumber: 'MH12AB1234',
    driverName: 'Ramesh',
    driverPhone: '9876543210',
    trackingNumber: 'LR-1001',
    invoiceNumber: 'INV-9001',
    eWayBillNumber: '',
    items: [
      {
        _id: new mongoose.Types.ObjectId(),
        material: po.items[0].material,
        materialCodeSnapshot: 'RM-STEEL-12',
        materialNameSnapshot: 'Mild Steel Rod 12mm',
        dispatchedQuantity: 40,
        unitOfMeasurement: 'KG',
        packageCount: 4,
        batchNumber: 'B-01',
      },
    ],
    totalPackages: 4,
    dispatchStatus: 'prepared',
    excessDispatchAuthorized: false,
    excessDispatchReason: '',
    notes: '',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Supplier Dispatch BR-02 inventory isolation', () => {
  it('never touches inventory models or collections inside dispatchService (BR-02)', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/dispatchService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/inventoryBalance|stockTransaction|Inventory\.|StockTransaction/i);
  });
});

describe('Supplier Dispatch APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthenticated (401) and unauthorized roles (403) from creating dispatch', async () => {
    const payload = {
      dispatchNumber: 'DSP-2026-0001',
      purchaseOrder: new mongoose.Types.ObjectId().toString(),
      supplier: new mongoose.Types.ObjectId().toString(),
      dispatchDate: '2026-03-05',
      expectedArrivalDate: '2026-03-08',
      vehicleNumber: 'MH12AB1234',
      items: [{ material: new mongoose.Types.ObjectId().toString(), dispatchedQuantity: 10 }],
    };

    expect((await request(app).post('/api/dispatches').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/dispatches')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('supports multiple partial dispatches and updates PO status partially_dispatched -> dispatched', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const po = makePoDoc();
    const matId = String(po.items[0].material);

    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValue({});

    // Dispatch #1: 40 / 100 KG -> partially_dispatched
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    vi.spyOn(SupplierDispatch, 'create').mockImplementationOnce(async (data) =>
      makeDispatchDoc(po, { ...data, _id: new mongoose.Types.ObjectId() })
    );

    const first = await request(app).post('/api/dispatches').set('Cookie', cookie).send({
      dispatchNumber: 'DSP-2026-0001',
      purchaseOrder: String(po._id),
      supplier: String(po.supplier),
      dispatchDate: '2026-03-05',
      expectedArrivalDate: '2026-03-08',
      vehicleNumber: 'MH12AB1234',
      items: [{ material: matId, dispatchedQuantity: 40 }],
    });
    expect(first.status).toBe(201);
    expect(po.items[0].dispatchedQuantity).toBe(40);
    expect(po.status).toBe('partially_dispatched');

    // Dispatch #2: 60 / 60 remaining -> dispatched
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    vi.spyOn(SupplierDispatch, 'create').mockImplementationOnce(async (data) =>
      makeDispatchDoc(po, { ...data, _id: new mongoose.Types.ObjectId() })
    );

    const second = await request(app).post('/api/dispatches').set('Cookie', cookie).send({
      dispatchNumber: 'DSP-2026-0002',
      purchaseOrder: String(po._id),
      supplier: String(po.supplier),
      dispatchDate: '2026-03-06',
      expectedArrivalDate: '2026-03-09',
      vehicleNumber: 'MH12CD5678',
      items: [{ material: matId, dispatchedQuantity: 60 }],
    });
    expect(second.status).toBe(201);
    expect(po.items[0].dispatchedQuantity).toBe(100);
    expect(po.status).toBe('dispatched');
  });

  it('rejects invalid PO, unapproved PO, supplier mismatch, material mismatch, excess qty, and duplicate number', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    const po = makePoDoc();
    const basePayload = {
      dispatchNumber: 'DSP-2026-0010',
      purchaseOrder: String(po._id),
      supplier: String(po.supplier),
      dispatchDate: '2026-03-05',
      expectedArrivalDate: '2026-03-08',
      vehicleNumber: 'MH12AB1234',
      items: [{ material: String(po.items[0].material), dispatchedQuantity: 20 }],
    };

    // Duplicate dispatch number
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(makeDispatchDoc(po));
    expect((await request(app).post('/api/dispatches').set('Cookie', cookie).send(basePayload)).status).toBe(409);

    // Invalid (missing) PO
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(null);
    expect((await request(app).post('/api/dispatches').set('Cookie', cookie).send(basePayload)).status).toBe(404);

    // Unapproved PO
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(makePoDoc({ status: 'pending_approval' }));
    const unapproved = await request(app).post('/api/dispatches').set('Cookie', cookie).send(basePayload);
    expect(unapproved.status).toBe(422);
    expect(unapproved.body.code).toBe('PO_NOT_DISPATCHABLE');

    // Supplier mismatch
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    const supMismatch = await request(app)
      .post('/api/dispatches')
      .set('Cookie', cookie)
      .send({ ...basePayload, supplier: new mongoose.Types.ObjectId().toString() });
    expect(supMismatch.status).toBe(422);
    expect(supMismatch.body.code).toBe('SUPPLIER_MISMATCH');

    // Material mismatch
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    const matMismatch = await request(app)
      .post('/api/dispatches')
      .set('Cookie', cookie)
      .send({
        ...basePayload,
        items: [{ material: new mongoose.Types.ObjectId().toString(), dispatchedQuantity: 10 }],
      });
    expect(matMismatch.status).toBe(422);
    expect(matMismatch.body.code).toBe('MATERIAL_NOT_IN_PO');

    // Excess quantity without exception
    vi.spyOn(SupplierDispatch, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    const excessRes = await request(app)
      .post('/api/dispatches')
      .set('Cookie', cookie)
      .send({
        ...basePayload,
        items: [{ material: String(po.items[0].material), dispatchedQuantity: 150 }],
      });
    expect(excessRes.status).toBe(422);
    expect(excessRes.body.code).toBe('EXCESS_DISPATCH_NOT_ALLOWED');
  });

  it('marks prepared dispatch in transit and locks modifications after gate arrival', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const po = makePoDoc();
    const prepared = makeDispatchDoc(po, { dispatchStatus: 'prepared' });
    const inTransit = makeDispatchDoc(po, { dispatchStatus: 'in_transit' });

    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(prepared);
    vi.spyOn(SupplierDispatch, 'findOneAndUpdate').mockResolvedValueOnce(inTransit);

    const transitRes = await request(app)
      .post(`/api/dispatches/${prepared._id}/mark-in-transit`)
      .set('Cookie', cookie)
      .send({ comment: 'Left factory' });
    expect(transitRes.status).toBe(200);
    expect(transitRes.body.data.dispatch.dispatchStatus).toBe('in_transit');

    // Locked after gate arrival
    const arrived = makeDispatchDoc(po, { dispatchStatus: 'arrived_at_gate' });
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(arrived);
    const lockedEdit = await request(app)
      .patch(`/api/dispatches/${arrived._id}`)
      .set('Cookie', cookie)
      .send({ vehicleNumber: 'MH14XX0000' });
    expect(lockedEdit.status).toBe(422);
    expect(lockedEdit.body.code).toBe('DISPATCH_LOCKED');
  });
});
