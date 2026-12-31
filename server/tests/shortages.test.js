import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { Inventory } from '../models/Inventory.js';
import { StockReservation } from '../models/StockReservation.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'material-shortages-test-secret-32-chars';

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

function makeReqDoc(matId) {
  return {
    _id: new mongoose.Types.ObjectId(),
    requirementNumber: 'PR-2026-0001',
    productionOrderNumber: 'PRO-2026-0001',
    productName: 'Valve Body',
    plannedStartDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // 2 days away -> urgent!
    plannedEndDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    plannedProductionQuantity: 10,
    status: 'approved',
    priority: 'medium',
    materialRequirements: [
      {
        material: matId,
        materialCodeSnapshot: 'MAT-A',
        materialNameSnapshot: 'Alloy Rod',
        requiredQuantity: 100,
        unitOfMeasurement: 'KG',
      },
    ],
  };
}

function makeShortageDoc(reqDoc, matId, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    shortageNumber: 'SHG-260308-ABCD',
    productionRequirement: reqDoc._id,
    requirementNumberSnapshot: reqDoc.requirementNumber,
    material: matId,
    materialCodeSnapshot: 'MAT-A',
    materialNameSnapshot: 'Alloy Rod',
    unitOfMeasurement: 'KG',
    requiredQuantity: 100,
    availableQuantity: 40,
    shortageQuantity: 60,
    priority: 'urgent',
    shortageStatus: 'open',
    assignedTo: null,
    targetResolutionDate: null,
    resolutionAction: '',
    linkedPurchaseOrder: null,
    linkedPoNumberSnapshot: '',
    remarks: '',
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Material Shortage & Action Management APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('syncs shortage from live readiness (creating once, updating without duplicates, escalating urgent priority, auto-resolving when stock arrives)', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const matId = new mongoose.Types.ObjectId();
    const reqDoc = makeReqDoc(matId);
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // 1. Sync creates open shortage (40 available of 100 -> shortage 60, urgent because <=3 days away)
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matId, warehouseLocation: 'MAIN', totalQuantity: 40, reservedQuantity: 0, availableQuantity: 40 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);
    vi.spyOn(MaterialShortage, 'findOne').mockResolvedValueOnce(null);
    let createdDoc;
    vi.spyOn(MaterialShortage, 'create').mockImplementationOnce(async (data) => {
      createdDoc = makeShortageDoc(reqDoc, matId, data);
      return createdDoc;
    });

    const sync1 = await request(app).post(`/api/shortages/sync/${reqDoc._id}`).set('Cookie', cookie);
    expect(sync1.status).toBe(200);
    expect(sync1.body.data.shortages[0].shortageQuantity).toBe(60);
    expect(sync1.body.data.shortages[0].priority).toBe('urgent');

    // 2. Partial stock arrives (70 available -> shortage shrinks to 30, updates existing -> partially_resolved, NO duplicate!)
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matId, warehouseLocation: 'MAIN', totalQuantity: 70, reservedQuantity: 0, availableQuantity: 70 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);
    vi.spyOn(MaterialShortage, 'findOne').mockResolvedValueOnce(createdDoc);

    const sync2 = await request(app).post(`/api/shortages/sync/${reqDoc._id}`).set('Cookie', cookie);
    expect(sync2.status).toBe(200);
    expect(createdDoc.shortageQuantity).toBe(30);
    expect(createdDoc.shortageStatus).toBe('partially_resolved');

    // 3. Full stock arrives (100 available -> auto-resolved!)
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matId, warehouseLocation: 'MAIN', totalQuantity: 100, reservedQuantity: 0, availableQuantity: 100 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);
    vi.spyOn(MaterialShortage, 'findOne').mockResolvedValueOnce(createdDoc);

    const sync3 = await request(app).post(`/api/shortages/sync/${reqDoc._id}`).set('Cookie', cookie);
    expect(sync3.status).toBe(200);
    expect(createdDoc.shortageQuantity).toBe(0);
    expect(createdDoc.shortageStatus).toBe('resolved');
  });

  it('enforces PO linking for procurement_initiated, blocks resolving while shortage persists, and enforces RBAC', async () => {
    const matId = new mongoose.Types.ObjectId();
    const reqDoc = makeReqDoc(matId);
    const shortage = makeShortageDoc(reqDoc, matId);

    // Unauthorized roles blocked (403)
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    expect(
      (
        await request(app)
          .patch(`/api/shortages/${shortage._id}/status`)
          .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
          .send({ shortageStatus: 'under_review' })
      ).status
    ).toBe(403);

    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // Procurement initiated without linked PO -> 422
    vi.spyOn(MaterialShortage, 'findById').mockResolvedValueOnce(shortage);
    const noPo = await request(app)
      .patch(`/api/shortages/${shortage._id}/status`)
      .set('Cookie', cookie)
      .send({ shortageStatus: 'procurement_initiated', resolutionAction: 'create_new_po' });
    expect(noPo.status).toBe(422);
    expect(noPo.body.code).toBe('PO_REQUIRED');

    // Valid PO link succeeds
    const poId = new mongoose.Types.ObjectId();
    vi.spyOn(MaterialShortage, 'findById').mockResolvedValueOnce(shortage);
    vi.spyOn(PurchaseOrder, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce({ _id: poId, poNumber: 'PO-2026-0099' }),
    });
    const linked = await request(app)
      .patch(`/api/shortages/${shortage._id}/status`)
      .set('Cookie', cookie)
      .send({
        shortageStatus: 'procurement_initiated',
        resolutionAction: 'follow_up_existing_po',
        linkedPurchaseOrder: String(poId),
      });
    expect(linked.status).toBe(200);
    expect(shortage.linkedPoNumberSnapshot).toBe('PO-2026-0099');

    // Cannot resolve via PO/dispatch while actual inventory still short (422)
    vi.spyOn(MaterialShortage, 'findById').mockResolvedValueOnce(shortage);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matId, warehouseLocation: 'MAIN', totalQuantity: 40, reservedQuantity: 0, availableQuantity: 40 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);
    const fakeResolve = await request(app)
      .post(`/api/shortages/${shortage._id}/resolve`)
      .set('Cookie', cookie)
      .send({
        resolutionAction: 'track_incoming_dispatch',
        remarks: 'Truck is in transit so trying to close early',
      });
    expect(fakeResolve.status).toBe(422);
    expect(fakeResolve.body.code).toBe('SHORTAGE_STILL_EXISTS');
  });
});
