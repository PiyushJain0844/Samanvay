import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GateVerification } from '../models/GateVerification.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'gate-arrivals-test-secret-key-32-chars-min';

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

function makeDispatchDoc(overrides = {}) {
  const supplierId = overrides.supplier || new mongoose.Types.ObjectId();
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    dispatchNumber: 'DSP-2026-0001',
    purchaseOrder: new mongoose.Types.ObjectId(),
    poNumberSnapshot: 'PO-2026-0001',
    supplier: supplierId,
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    vehicleNumber: 'MH12AB1234',
    driverName: 'Ramesh Kumar',
    driverPhone: '9876543210',
    transporterName: 'SafeFreight Logistics',
    expectedArrivalDate: new Date('2026-03-08T09:00:00.000Z'),
    invoiceNumber: 'INV-1001',
    eWayBillNumber: 'EWB-5551',
    trackingNumber: 'TRK-8899',
    totalPackages: 12,
    dispatchStatus: 'in_transit',
    items: [
      {
        materialCodeSnapshot: 'MAT-STL-001',
        materialNameSnapshot: 'MS Steel Rod 12mm',
        dispatchedQuantity: 100,
        unitOfMeasurement: 'kg',
      },
    ],
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeArrivalDoc(overrides = {}) {
  const now = new Date('2026-03-08T08:00:00.000Z');
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    gateEntryNumber: 'GE-2026-0001',
    dispatch: new mongoose.Types.ObjectId(),
    dispatchNumberSnapshot: 'DSP-2026-0001',
    purchaseOrder: new mongoose.Types.ObjectId(),
    poNumberSnapshot: 'PO-2026-0001',
    supplier: new mongoose.Types.ObjectId(),
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    vehicleNumber: 'MH12AB1234',
    driverName: 'Ramesh Kumar',
    driverPhone: '9876543210',
    expectedPackages: 12,
    arrivalTime: now,
    arrivalDateTime: now,
    gateStaff: new mongoose.Types.ObjectId(),
    dockAssigned: 'Dock 1',
    securityRemarks: 'Seal intact',
    vehicleCondition: 'good',
    documentReferences: {
      invoiceNumber: 'INV-1001',
      challanNumber: 'CH-2001',
      eWayBillNumber: 'EWB-5551',
      lrNumber: 'TRK-8899',
    },
    isPartialDelivery: false,
    arrivalStatus: 'arrived',
    status: 'arrived',
    verificationStatus: 'pending',
    latestVerification: null,
    forwardedToWarehouseAt: null,
    forwardedBy: null,
    remarks: '',
    history: [],
    createdAt: now,
    updatedAt: now,
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeListQueryChain(items) {
  return {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('Gate Arrival BR-03 inventory isolation', () => {
  it('never references inventory models or stock transactions in gateVerificationService (BR-03)', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/gateVerificationService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/inventoryBalance|stockTransaction|Inventory\.|StockTransaction/i);
  });
});

describe('Vehicle Gate Arrival Management APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('registers a valid gate arrival for gate_staff and admin, linking dispatch/PO/supplier and updating dispatch status', async () => {
    for (const role of [USER_ROLES.GATE_STAFF, USER_ROLES.ADMIN]) {
      const user = makeAuthUser(role);
      const dispatch = makeDispatchDoc({ dispatchStatus: 'in_transit' });
      const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`;

      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(null);
      vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(dispatch);

      let createdPayload;
      vi.spyOn(GateArrival, 'create').mockImplementationOnce(async (data) => {
        createdPayload = data;
        return makeArrivalDoc(data);
      });

      const res = await request(app)
        .post('/api/gate-arrivals')
        .set('Cookie', cookie)
        .send({
          gateEntryNumber: 'ge-2026-0101',
          dispatch: String(dispatch._id),
          supplier: String(dispatch.supplier),
          vehicleNumber: 'mh12ab1234',
          driverName: 'Suresh',
          driverPhone: '9988776655',
          arrivalDateTime: '2026-03-08T08:15:00.000Z',
          dockAssigned: 'Dock 2',
          vehicleCondition: 'good',
          securityRemarks: 'Seal verified at main gate',
          documentReferences: {
            invoiceNumber: 'INV-1001',
            challanNumber: 'CH-9001',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.gateArrival.gateEntryNumber).toBe('GE-2026-0101');
      expect(res.body.data.gateArrival.arrivalStatus).toBe('arrived');
      expect(res.body.data.gateArrival.gateStaff).toBe(String(user._id));
      expect(res.body.data.gateArrival.documentReferences.challanNumber).toBe('CH-9001');
      expect(res.body.data.gateArrival.expectedDispatch.dispatchNumber).toBe('DSP-2026-0001');
      expect(createdPayload.history[0].action).toBe('ARRIVAL_REGISTERED');
      expect(dispatch.dispatchStatus).toBe('arrived_at_gate');
      expect(dispatch.save).toHaveBeenCalledTimes(1);
    }
  });

  it('blocks unauthenticated (401) and unauthorized roles (403) from registering arrivals', async () => {
    const dispatchId = new mongoose.Types.ObjectId();
    const payload = {
      gateEntryNumber: 'GE-2026-0099',
      dispatch: String(dispatchId),
      vehicleNumber: 'MH12AB1234',
    };

    expect((await request(app).post('/api/gate-arrivals').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/gate-arrivals')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('rejects missing dispatch (404) and supplier mismatch (422)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;

    vi.spyOn(User, 'findById').mockResolvedValue(gate);
    vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(null);

    const missing = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', cookie)
      .send({
        gateEntryNumber: 'GE-2026-0201',
        dispatch: String(new mongoose.Types.ObjectId()),
        vehicleNumber: 'MH12AB1234',
      });
    expect(missing.status).toBe(404);

    const dispatch = makeDispatchDoc();
    const wrongSupplierId = new mongoose.Types.ObjectId();
    vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(dispatch);

    const mismatch = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', cookie)
      .send({
        gateEntryNumber: 'GE-2026-0202',
        dispatch: String(dispatch._id),
        supplier: String(wrongSupplierId),
        vehicleNumber: 'MH12AB1234',
      });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.code).toBe('SUPPLIER_MISMATCH');
  });

  it('prevents duplicate gateEntryNumber (409) and duplicate dispatch arrival unless partial delivery (409 -> 201)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    // Duplicate gate entry number
    vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(makeArrivalDoc());
    const dupEntry = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', cookie)
      .send({
        gateEntryNumber: 'GE-2026-0001',
        dispatch: String(new mongoose.Types.ObjectId()),
        vehicleNumber: 'MH12AB1234',
      });
    expect(dupEntry.status).toBe(409);
    expect(dupEntry.body.code).toBe('DUPLICATE_GATE_ENTRY');

    // Duplicate arrival for same dispatch without partial delivery flag
    const arrivedDispatch = makeDispatchDoc({ dispatchStatus: 'arrived_at_gate' });
    vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(arrivedDispatch);

    const dupDispatch = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', cookie)
      .send({
        gateEntryNumber: 'GE-2026-0002',
        dispatch: String(arrivedDispatch._id),
        vehicleNumber: 'MH12CD5678',
      });
    expect(dupDispatch.status).toBe(409);
    expect(dupDispatch.body.code).toBe('DUPLICATE_DISPATCH_ARRIVAL');

    // Second vehicle allowed when explicitly marked as partial delivery
    vi.spyOn(GateArrival, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(arrivedDispatch);
    let partialPayload;
    vi.spyOn(GateArrival, 'create').mockImplementationOnce(async (data) => {
      partialPayload = data;
      return makeArrivalDoc(data);
    });

    const partialRes = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', cookie)
      .send({
        gateEntryNumber: 'GE-2026-0003',
        dispatch: String(arrivedDispatch._id),
        vehicleNumber: 'MH12CD5678',
        isPartialDelivery: true,
      });
    expect(partialRes.status).toBe(201);
    expect(partialRes.body.data.gateArrival.isPartialDelivery).toBe(true);
    expect(partialPayload.history[0].action).toBe('PARTIAL_ARRIVAL_REGISTERED');
  });

  it('updates arrival details pre-forward, blocks status/warehouse-verified overrides (400), and locks post-forward (422)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    const arrival = makeArrivalDoc({ status: 'arrived', arrivalStatus: 'arrived' });

    // Strictly reject status / arrivalStatus / verificationStatus overrides
    for (const forbiddenBody of [
      { status: 'verified' },
      { arrivalStatus: 'sent_to_warehouse' },
      { verificationStatus: 'verified' },
      { warehouseVerified: true },
    ]) {
      const blocked = await request(app)
        .patch(`/api/gate-arrivals/${arrival._id}`)
        .set('Cookie', cookie)
        .send(forbiddenBody);
      expect(blocked.status).toBe(400);
    }

    // Valid edit appends history
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);
    const updated = await request(app)
      .patch(`/api/gate-arrivals/${arrival._id}`)
      .set('Cookie', cookie)
      .send({
        dockAssigned: 'Dock 4',
        securityRemarks: 'Moved to unloading dock 4',
        documentReferences: { challanNumber: 'CH-7777' },
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data.gateArrival.dockAssigned).toBe('Dock 4');
    expect(updated.body.data.gateArrival.documentReferences.challanNumber).toBe('CH-7777');
    expect(arrival.history[0].action).toBe('ARRIVAL_UPDATED');

    // Locked after forwarding to warehouse
    const forwarded = makeArrivalDoc({
      status: 'forwarded_to_warehouse',
      arrivalStatus: 'sent_to_warehouse',
    });
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(forwarded);
    const lockedRes = await request(app)
      .patch(`/api/gate-arrivals/${forwarded._id}`)
      .set('Cookie', cookie)
      .send({ dockAssigned: 'Dock 5' });
    expect(lockedRes.status).toBe(422);
    expect(lockedRes.body.code).toBe('GATE_ARRIVAL_LOCKED');
  });

  it('returns expectedDispatch on GET /:id, merged history on GET /:id/history, and filters list by arrivalStatus and dates', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    const dispatch = makeDispatchDoc();
    const arrival = makeArrivalDoc({
      dispatch: dispatch._id,
      history: [
        {
          action: 'ARRIVAL_REGISTERED',
          previousStatus: null,
          newStatus: 'arrived',
          performedBy: gate._id,
          actorName: gate.fullName,
          actorRole: gate.role,
          timestamp: new Date('2026-03-08T08:00:00.000Z'),
        },
      ],
    });

    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValueOnce(dispatch);
    const detailRes = await request(app)
      .get(`/api/gate-arrivals/${arrival._id}`)
      .set('Cookie', cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.gateArrival.expectedDispatch.vehicleNumber).toBe('MH12AB1234');

    // History merges arrival + verification history
    vi.spyOn(GateArrival, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(arrival),
    });
    vi.spyOn(GateVerification, 'findOne').mockResolvedValueOnce({
      history: [
        {
          action: 'GATE_VERIFIED',
          previousStatus: 'pending',
          newStatus: 'verified',
          performedBy: gate._id,
          actorName: gate.fullName,
          actorRole: gate.role,
          timestamp: new Date('2026-03-08T08:30:00.000Z'),
        },
      ],
    });
    const histRes = await request(app)
      .get(`/api/gate-arrivals/${arrival._id}/history`)
      .set('Cookie', cookie);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.history).toHaveLength(2);
    expect(histRes.body.data.history[0].action).toBe('GATE_VERIFIED');
    expect(histRes.body.data.history[1].action).toBe('ARRIVAL_REGISTERED');

    // Date & arrivalStatus filters
    let capturedFilter;
    vi.spyOn(GateArrival, 'find').mockImplementationOnce((filter) => {
      capturedFilter = filter;
      return makeListQueryChain([arrival]);
    });
    vi.spyOn(GateArrival, 'countDocuments').mockResolvedValueOnce(1);

    const listRes = await request(app)
      .get('/api/gate-arrivals?arrivalStatus=arrived&fromDate=2026-03-01&toDate=2026-03-10')
      .set('Cookie', cookie);
    expect(listRes.status).toBe(200);
    expect(capturedFilter.arrivalStatus).toBe('arrived');
    expect(capturedFilter.arrivalTime.$gte).toBeInstanceOf(Date);
    expect(capturedFilter.arrivalTime.$lte).toBeInstanceOf(Date);
  });
});
