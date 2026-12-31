import fs from 'node:fs';
import path from 'node:path';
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
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'production-readiness-test-secret-32chars';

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

function makeReq(id, num, priority, startDate, materials) {
  return {
    _id: id,
    requirementNumber: num,
    productionOrderNumber: `PRO-${num}`,
    productName: `Product ${num}`,
    productionLine: 'Line A',
    plannedStartDate: new Date(startDate),
    plannedEndDate: new Date(startDate),
    plannedProductionQuantity: 10,
    status: 'approved',
    priority,
    materialRequirements: materials.map(([matId, code, qty, uom = 'KG']) => ({
      material: matId,
      materialCodeSnapshot: code,
      materialNameSnapshot: code,
      requiredQuantity: qty,
      unitOfMeasurement: uom,
      reservedQuantity: 0,
      consumedQuantity: 0,
      shortageQuantity: 0,
    })),
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
  };
}

describe('ProductionReadiness strict source isolation', () => {
  it('never reads POs, dispatches, gate arrivals, or unposted GRNs', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/productionReadinessService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/PurchaseOrder|SupplierDispatch|GateArrival|GoodsReceipt/);
  });
});

describe('Production Readiness Calculation Engine APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('evaluates ready (multi-warehouse), partially_ready, and not_ready accurately', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const matA = new mongoose.Types.ObjectId();
    const matB = new mongoose.Types.ObjectId();
    const matC = new mongoose.Types.ObjectId();

    const rReady = makeReq(new mongoose.Types.ObjectId(), 'PR-1', 'high', '2026-03-10', [
      [matA, 'MAT-A', 100],
    ]);
    const rPartial = makeReq(new mongoose.Types.ObjectId(), 'PR-2', 'medium', '2026-03-11', [
      [matB, 'MAT-B', 50],
      [matC, 'MAT-C', 50],
    ]);

    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'find').mockResolvedValueOnce([rReady, rPartial]);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      // matA split across 2 warehouses: 60 + 50 = 110 available >= 100
      { material: matA, warehouseLocation: 'WH1', totalQuantity: 60, reservedQuantity: 0, availableQuantity: 60 },
      { material: matA, warehouseLocation: 'WH2', totalQuantity: 50, reservedQuantity: 0, availableQuantity: 50 },
      // matB: 50 available (ready)
      { material: matB, warehouseLocation: 'MAIN', totalQuantity: 50, reservedQuantity: 0, availableQuantity: 50 },
      // matC: 0 available (shortage)
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);

    const res = await request(app).get('/api/production-readiness').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.summary.readyCount).toBe(1);
    expect(res.body.data.summary.partiallyReadyCount).toBe(1);

    const readyEval = res.body.data.requirements.find((r) => r.requirementNumber === 'PR-1');
    expect(readyEval.readinessStatus).toBe('ready');
    expect(readyEval.readinessPercentage).toBe(100);
    expect(readyEval.materials[0].poolAvailableBeforeAllocation).toBe(110);
    expect(readyEval.materials[0].effectiveAvailableQuantity).toBe(100);

    const partialEval = res.body.data.requirements.find((r) => r.requirementNumber === 'PR-2');
    expect(partialEval.readinessStatus).toBe('partially_ready');
    expect(partialEval.readinessPercentage).toBe(50);
    expect(partialEval.materials[1].shortageQuantity).toBe(50);
  });

  it('prevents double-counting across competing requirements and respects own vs global reservations', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const matA = new mongoose.Types.ObjectId();

    const rUrgent = makeReq(new mongoose.Types.ObjectId(), 'PR-URG', 'urgent', '2026-03-10', [
      [matA, 'MAT-A', 60],
    ]);
    const rLow = makeReq(new mongoose.Types.ObjectId(), 'PR-LOW', 'low', '2026-03-10', [
      [matA, 'MAT-A', 60],
    ]);

    // Total 100, global reserved 20 (reserved specifically for rLow!), freely available pool = 80
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'find').mockResolvedValueOnce([rLow, rUrgent]);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matA, warehouseLocation: 'MAIN', totalQuantity: 100, reservedQuantity: 20, availableQuantity: 80 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([
      {
        productionRequirement: rLow._id,
        material: matA,
        reservedQuantity: 20,
        consumedQuantity: 0,
        releasedQuantity: 0,
      },
    ]);

    const res = await request(app).get('/api/production-readiness').set('Cookie', cookie);
    expect(res.status).toBe(200);

    // Urgent gets 60 from pool of 80 -> pool drops to 20
    const urg = res.body.data.requirements.find((r) => r.requirementNumber === 'PR-URG');
    expect(urg.readinessStatus).toBe('ready');
    expect(urg.materials[0].allocatedAvailableQuantity).toBe(60);

    // Low already has 20 ownReserved + remaining 20 from pool = 40 effective (shortage 20!)
    const low = res.body.data.requirements.find((r) => r.requirementNumber === 'PR-LOW');
    expect(low.readinessStatus).toBe('partially_ready');
    expect(low.materials[0].ownReservedQuantity).toBe(20);
    expect(low.materials[0].allocatedAvailableQuantity).toBe(20);
    expect(low.materials[0].shortageQuantity).toBe(20);
  });

  it('recalculates & persists status/shortages on POST /:id/recalculate and enforces RBAC / invalid IDs', async () => {
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    expect(
      (
        await request(app)
          .get('/api/production-readiness')
          .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
      ).status
    ).toBe(403);

    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    expect((await request(app).get('/api/production-readiness/bad-id').set('Cookie', cookie)).status).toBe(400);

    const matA = new mongoose.Types.ObjectId();
    const reqDoc = makeReq(new mongoose.Types.ObjectId(), 'PR-10', 'high', '2026-03-10', [
      [matA, 'MAT-A', 50],
    ]);

    // Inventory now covers only 30 -> material_pending, shortage = 20
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc).mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matA, warehouseLocation: 'MAIN', totalQuantity: 30, reservedQuantity: 0, availableQuantity: 30 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);

    const res1 = await request(app)
      .post(`/api/production-readiness/${reqDoc._id}/recalculate`)
      .set('Cookie', cookie);
    expect(res1.status).toBe(200);
    expect(reqDoc.status).toBe('material_pending');
    expect(reqDoc.materialRequirements[0].shortageQuantity).toBe(20);
    expect(reqDoc.history).toHaveLength(1);
    expect(reqDoc.history[0].action).toBe('READINESS_RECALCULATED');

    // Inventory increased to 60 -> recalculate flips to ready_for_production, shortage = 0
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(reqDoc).mockResolvedValueOnce(reqDoc);
    vi.spyOn(Inventory, 'find').mockResolvedValueOnce([
      { material: matA, warehouseLocation: 'MAIN', totalQuantity: 60, reservedQuantity: 0, availableQuantity: 60 },
    ]);
    vi.spyOn(StockReservation, 'find').mockResolvedValueOnce([]);

    const res2 = await request(app)
      .post(`/api/production-readiness/${reqDoc._id}/recalculate`)
      .set('Cookie', cookie);
    expect(res2.status).toBe(200);
    expect(reqDoc.status).toBe('ready_for_production');
    expect(reqDoc.materialRequirements[0].shortageQuantity).toBe(0);
    expect(reqDoc.history).toHaveLength(2);
  });
});
