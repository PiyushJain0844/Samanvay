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
import { GateVerification } from '../models/GateVerification.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'gate-verification-test-secret-key-32-chars-min';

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

function makeArrivalDoc(overrides = {}) {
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
    driverName: 'Ramesh',
    driverPhone: '9876543210',
    expectedPackages: 10,
    arrivalTime: new Date('2026-03-08T08:00:00.000Z'),
    dockAssigned: 'Dock 1',
    status: 'arrived',
    verificationStatus: 'pending',
    latestVerification: null,
    forwardedToWarehouseAt: null,
    forwardedBy: null,
    remarks: '',
    createdAt: new Date('2026-03-08T08:00:00.000Z'),
    updatedAt: new Date('2026-03-08T08:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeVerificationDoc(arrivalId, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    gateArrival: arrivalId,
    verifiedBy: new mongoose.Types.ObjectId(),
    verifierName: 'Gate Staff',
    verifierRole: 'gate_staff',
    verificationDate: new Date('2026-03-08T08:30:00.000Z'),
    vehicleNumberVerified: true,
    supplierVerified: true,
    dispatchRefVerified: true,
    purchaseOrderRefVerified: true,
    driverDetailsVerified: true,
    documentsVerified: {
      invoiceAvailable: true,
      challanAvailable: true,
      eWayBillApplicable: false,
      eWayBillAvailable: false,
    },
    packageCount: 10,
    conditionRemarks: 'All intact',
    discrepancies: [],
    verificationStatus: 'verified',
    rejectionReason: '',
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Gate Verification BR-03 inventory isolation', () => {
  it('never touches inventory models or collections inside gateVerificationService (BR-03)', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/gateVerificationService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/inventoryBalance|stockTransaction|Inventory\.|StockTransaction/i);
  });
});

describe('Gate Verification APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthenticated (401) and unauthorized roles (403) from verifying', async () => {
    const arrivalId = new mongoose.Types.ObjectId();
    const payload = {
      vehicleNumberVerified: true,
      supplierVerified: true,
      documentsVerified: {
        invoiceAvailable: true,
        challanAvailable: true,
        eWayBillApplicable: false,
        eWayBillAvailable: false,
      },
      packageCount: 10,
      verificationStatus: 'verified',
    };

    expect((await request(app).post(`/api/gate-arrivals/${arrivalId}/verify`).send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post(`/api/gate-arrivals/${arrivalId}/verify`)
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('blocks marking verified when required documents are missing (422)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const arrival = makeArrivalDoc();
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);

    const res = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: {
          invoiceAvailable: false,
          challanAvailable: true,
          eWayBillApplicable: true,
          eWayBillAvailable: false,
        },
        packageCount: 10,
        verificationStatus: 'verified',
      });

    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VERIFICATION_INCOMPLETE');
  });

  it('auto-records missing documents as discrepancies when status is discrepancy_found', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const arrival = makeArrivalDoc();
    const updatedArrival = makeArrivalDoc({
      ...arrival,
      status: 'discrepancy_found',
      verificationStatus: 'discrepancy_found',
    });

    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);
    vi.spyOn(GateArrival, 'findOneAndUpdate').mockResolvedValueOnce(updatedArrival);

    let capturedVerif;
    vi.spyOn(GateVerification, 'create').mockImplementationOnce(async (data) => {
      capturedVerif = makeVerificationDoc(arrival._id, data);
      return capturedVerif;
    });

    const res = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: {
          invoiceAvailable: false,
          challanAvailable: true,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        packageCount: 9,
        conditionRemarks: 'Invoice missing',
        verificationStatus: 'discrepancy_found',
      });

    expect(res.status).toBe(201);
    expect(capturedVerif.discrepancies.some((d) => d.type === 'missing_document')).toBe(true);
  });

  it('rejects rejection without reason (400) and duplicate verification (409)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    const arrival = makeArrivalDoc();
    const noReason = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: false,
        supplierVerified: true,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        packageCount: 0,
        verificationStatus: 'rejected',
      });
    expect(noReason.status).toBe(400);

    // Duplicate verification
    const alreadyVerified = makeArrivalDoc({
      status: 'verified',
      verificationStatus: 'verified',
      latestVerification: new mongoose.Types.ObjectId(),
    });
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(alreadyVerified);
    const dupRes = await request(app)
      .post(`/api/gate-arrivals/${alreadyVerified._id}/verify`)
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        packageCount: 10,
        verificationStatus: 'verified',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('GATE_ALREADY_VERIFIED');
  });

  it('allows forwarding ONLY verified arrivals to warehouse and preserves history', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    // Pending/discrepancy cannot forward
    const pendingArrival = makeArrivalDoc({ status: 'discrepancy_found', verificationStatus: 'discrepancy_found' });
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(pendingArrival);
    const blocked = await request(app)
      .post(`/api/gate-arrivals/${pendingArrival._id}/forward-to-warehouse`)
      .set('Cookie', cookie)
      .send({});
    expect(blocked.status).toBe(422);
    expect(blocked.body.code).toBe('ARRIVAL_NOT_VERIFIED');

    // Verified arrival forwards cleanly
    const verifiedArrival = makeArrivalDoc({ status: 'verified', verificationStatus: 'verified' });
    const forwardedArrival = makeArrivalDoc({
      ...verifiedArrival,
      status: 'forwarded_to_warehouse',
      forwardedToWarehouseAt: new Date(),
    });
    const verifDoc = makeVerificationDoc(verifiedArrival._id);

    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(verifiedArrival);
    vi.spyOn(GateArrival, 'findOneAndUpdate').mockResolvedValueOnce(forwardedArrival);
    vi.spyOn(GateVerification, 'findOne').mockResolvedValueOnce(verifDoc);

    const okRes = await request(app)
      .post(`/api/gate-arrivals/${verifiedArrival._id}/forward-to-warehouse`)
      .set('Cookie', cookie)
      .send({ dockAssigned: 'Dock 2' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.gateArrival.status).toBe('forwarded_to_warehouse');
    expect(verifDoc.history.length).toBe(1);
    expect(verifDoc.history[0].action).toBe('FORWARDED_TO_WAREHOUSE');
  });
});
