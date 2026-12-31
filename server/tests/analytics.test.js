import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { Inventory } from '../models/Inventory.js';
import { Material } from '../models/Material.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockReservation } from '../models/StockReservation.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'operational-analytics-test-secret-32-ch';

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

function mockEmptyAll() {
  for (const M of [
    PurchaseOrder,
    SupplierDispatch,
    GateArrival,
    GoodsReceipt,
    QualityInspection,
    MaterialDiscrepancy,
    Inventory,
    Material,
    StockTransaction,
    StockReservation,
    ProductionRequirement,
    MaterialShortage,
  ]) {
    vi.spyOn(M, 'aggregate').mockResolvedValue([]);
    vi.spyOn(M, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(M, 'find').mockImplementation(() => {
      const chain = {
        sort: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        select: vi.fn().mockResolvedValue([]),
      };
      chain.then = (resolve) => Promise.resolve([]).then(resolve);
      return chain;
    });
  }
}

describe('Operational Analytics APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('enforces RBAC (401/403) across analytics endpoints', async () => {
    expect((await request(app).get('/api/analytics/procurement')).status).toBe(401);

    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(gate);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;

    expect((await request(app).get('/api/analytics/procurement').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).get('/api/analytics/production').set('Cookie', cookie)).status).toBe(403);
  });

  it('returns clean zero-data states without NaN for empty datasets', async () => {
    mockEmptyAll();
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    for (const ep of ['procurement', 'suppliers', 'gate', 'warehouse', 'inventory', 'production', 'shortages']) {
      const res = await request(app).get(`/api/analytics/${ep}`).set('Cookie', cookie);
      expect(res.status).toBe(200);
      expect(res.body.data.analytics.module).toBe(ep);
      for (const v of Object.values(res.body.data.analytics.metrics)) {
        expect(Number.isNaN(v)).toBe(false);
      }
    }
  });

  it('computes accurate procurement, supplier, and inventory valuation analytics with date filtering', async () => {
    mockEmptyAll();
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    // Procurement with date filter
    let capturedPipeline;
    vi.spyOn(PurchaseOrder, 'aggregate')
      .mockImplementationOnce(async (p) => {
        capturedPipeline = p;
        return [{ _id: 'approved', count: 3, value: 15000 }];
      })
      .mockResolvedValueOnce([{ _id: null, totalOrders: 3, totalOrderedValue: 15000, pendingApprovalValue: 2000 }])
      .mockResolvedValueOnce([{ _id: null, avgMs: 7200000 }]); // 2 hours

    const poRes = await request(app)
      .get('/api/analytics/procurement?fromDate=2026-03-01&toDate=2026-03-31')
      .set('Cookie', cookie);
    expect(poRes.status).toBe(200);
    expect(capturedPipeline[0].$match.orderDate.$gte).toBeInstanceOf(Date);
    expect(poRes.body.data.analytics.metrics.avgApprovalDurationHours).toBe(2);
    expect(poRes.body.data.analytics.metrics.totalOrderedValue).toBe(15000);

    // Supplier on-time & rejection %
    vi.spyOn(SupplierDispatch, 'aggregate')
      .mockResolvedValueOnce([{ _id: null, totalDispatches: 10, delayedDispatches: 2, onTimeDispatches: 8 }])
      .mockResolvedValueOnce([{ _id: 'Bharat Steel', totalDispatches: 10, delayedDispatches: 2 }]);
    vi.spyOn(GoodsReceipt, 'aggregate').mockResolvedValueOnce([{ _id: null, received: 100, rejected: 5 }]);

    const supRes = await request(app).get('/api/analytics/suppliers').set('Cookie', cookie);
    expect(supRes.status).toBe(200);
    expect(supRes.body.data.analytics.metrics.onTimeDispatchPct).toBe(80);
    expect(supRes.body.data.analytics.metrics.rejectionFrequencyPct).toBe(5);

    // Inventory valuation counts ONLY priced materials
    const matPriced = new mongoose.Types.ObjectId();
    const matUnpriced = new mongoose.Types.ObjectId();
    vi.spyOn(Inventory, 'find').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce([
        { material: matPriced, totalQuantity: 10, reservedQuantity: 2, availableQuantity: 8 },
        { material: matUnpriced, totalQuantity: 50, reservedQuantity: 0, availableQuantity: 50 },
      ]),
    });
    vi.spyOn(Material, 'find').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce([
        { _id: matPriced, standardUnitPrice: 200, reorderLevel: 10, minimumStockLevel: 5 },
        { _id: matUnpriced, standardUnitPrice: 0, reorderLevel: 10, minimumStockLevel: 5 },
      ]),
    });

    const invRes = await request(app).get('/api/analytics/inventory').set('Cookie', cookie);
    expect(invRes.status).toBe(200);
    expect(invRes.body.data.analytics.metrics.totalInventoryValue).toBe(2000);
    expect(invRes.body.data.analytics.metrics.valuedSkuCount).toBe(1);
    expect(invRes.body.data.analytics.metrics.totalSkuCount).toBe(2);
    expect(invRes.body.data.analytics.metrics.lowStockCount).toBe(1);
    expect(invRes.body.data.analytics.metrics.overstockCount).toBe(1);
  });
});
