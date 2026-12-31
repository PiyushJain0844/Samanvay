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
    arrivalDateTimeVerified: true,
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

    // Repeated forward is blocked (409)
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(forwardedArrival);
    const repeatRes = await request(app)
      .post(`/api/gate-arrivals/${verifiedArrival._id}/forward-to-warehouse`)
      .set('Cookie', cookie)
      .send({});
    expect(repeatRes.status).toBe(409);
    expect(repeatRes.body.code).toBe('ALREADY_FORWARDED');
  });

  it('rejects invalid verification data (negative packages, short remarks, invalid ID) and unverified arrivalDateTime (422)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    const arrival = makeArrivalDoc();
    const badId = await request(app)
      .post('/api/gate-arrivals/not-an-id/verify')
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true },
        packageCount: 5,
        verificationStatus: 'verified',
      });
    expect(badId.status).toBe(400);

    const negPkg = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true },
        packageCount: -1,
        verificationStatus: 'verified',
      });
    expect(negPkg.status).toBe(400);

    const shortDiscrepancy = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true },
        packageCount: 10,
        discrepancies: [{ type: 'physical_damage', description: 'bad', severity: 'high' }],
        verificationStatus: 'discrepancy_found',
      });
    expect(shortDiscrepancy.status).toBe(400);

    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);
    const unverifiedTime = await request(app)
      .post(`/api/gate-arrivals/${arrival._id}/verify`)
      .set('Cookie', cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        arrivalDateTimeVerified: false,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        packageCount: 10,
        verificationStatus: 'verified',
      });
    expect(unverifiedTime.status).toBe(422);
    expect(unverifiedTime.body.code).toBe('VERIFICATION_INCOMPLETE');
  });

  it('updates verification preserving history, auto-records newly missing docs, blocks revert to pending (400), and locks after forward (422)', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(gate);

    const arrival = makeArrivalDoc({ status: 'discrepancy_found', verificationStatus: 'discrepancy_found' });
    const verifDoc = makeVerificationDoc(arrival._id, {
      verificationStatus: 'discrepancy_found',
      history: [
        {
          action: 'GATE_DISCREPANCY_FOUND',
          previousStatus: 'pending',
          newStatus: 'discrepancy_found',
          performedBy: gate._id,
          timestamp: new Date('2026-03-08T08:10:00.000Z'),
        },
      ],
    });

    // Cannot revert verificationStatus back to pending
    const revertRes = await request(app)
      .patch(`/api/gate-arrivals/${arrival._id}/verification`)
      .set('Cookie', cookie)
      .send({ verificationStatus: 'pending' });
    expect(revertRes.status).toBe(400);

    // Updating documentsVerified to missing challan auto-records discrepancy and preserves history
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(arrival);
    vi.spyOn(GateVerification, 'findOne').mockResolvedValueOnce(verifDoc);
    const patchRes = await request(app)
      .patch(`/api/gate-arrivals/${arrival._id}/verification`)
      .set('Cookie', cookie)
      .send({
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: false,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        verificationStatus: 'discrepancy_found',
        comment: 'Challan found missing on re-check',
      });
    expect(patchRes.status).toBe(200);
    expect(verifDoc.discrepancies.some((d) => d.type === 'missing_document')).toBe(true);
    expect(verifDoc.history).toHaveLength(2);
    expect(verifDoc.history[0].action).toBe('GATE_DISCREPANCY_FOUND');
    expect(verifDoc.history[1].action).toBe('GATE_VERIFICATION_UPDATED');

    // Locked after forwarding to warehouse
    const forwarded = makeArrivalDoc({
      status: 'forwarded_to_warehouse',
      arrivalStatus: 'sent_to_warehouse',
      verificationStatus: 'verified',
    });
    vi.spyOn(GateArrival, 'findById').mockResolvedValueOnce(forwarded);
    const lockedRes = await request(app)
      .patch(`/api/gate-arrivals/${forwarded._id}/verification`)
      .set('Cookie', cookie)
      .send({ conditionRemarks: 'Attempt edit after forward' });
    expect(lockedRes.status).toBe(422);
    expect(lockedRes.body.code).toBe('GATE_ARRIVAL_LOCKED');
  });
});
