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
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { Inventory } from '../models/Inventory.js';
import { StockReservation } from '../models/StockReservation.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'role-dashboard-test-secret-key-32-chars';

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

function mockRecentChain(items = []) {
  return {
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    select: vi.fn().mockResolvedValue(items),
  };
}

function mockAllModelsZero() {
  for (const M of [
    User,
    Supplier,
    Material,
    PurchaseOrder,
    SupplierDispatch,
    GateArrival,
    GoodsReceipt,
    QualityInspection,
    MaterialDiscrepancy,
    Inventory,
    StockReservation,
    StockTransaction,
    ProductionRequirement,
    MaterialShortage,
  ]) {
    vi.spyOn(M, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(M, 'aggregate').mockResolvedValue([]);
    vi.spyOn(M, 'find').mockImplementation(() => {
      const chain = mockRecentChain([]);
      // Also allow await Model.find(...) directly (used by evaluateAllReadiness)
      chain.then = (resolve) => Promise.resolve([]).then(resolve);
      return chain;
    });
  }
}

describe('Role-Based Operational Dashboard APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthenticated (401) and cross-role restricted dashboard access (403)', async () => {
    expect((await request(app).get('/api/dashboard')).status).toBe(401);

    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(gate);
    const gateCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;

    expect((await request(app).get('/api/dashboard/admin').set('Cookie', gateCookie)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/purchase-manager').set('Cookie', gateCookie)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/warehouse-staff').set('Cookie', gateCookie)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/production-manager').set('Cookie', gateCookie)).status).toBe(403);
    expect((await request(app).get('/api/dashboard/plant-manager').set('Cookie', gateCookie)).status).toBe(403);
  });

  it('returns clean zero-data dashboard payloads for all 6 roles via GET /api/dashboard', async () => {
    mockAllModelsZero();
    for (const role of Object.values(USER_ROLES)) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .get('/api/dashboard')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`);
      expect(res.status).toBe(200);
      expect(res.body.data.dashboard.role).toBe(role);
      expect(res.body.data.dashboard.recentActivities).toEqual([]);
      expect(res.body.data.dashboard.activitiesPagination.total).toBe(0);
    }
  });

  it('aggregates accurate admin metrics and paginated recent activities', async () => {
    mockAllModelsZero();
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(12);
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(8);
    vi.spyOn(Inventory, 'aggregate').mockResolvedValueOnce([
      { _id: null, skuCount: 5, totalQuantity: 200, reservedQuantity: 50, availableQuantity: 150 },
    ]);
    vi.spyOn(PurchaseOrder, 'find').mockReturnValueOnce(
      mockRecentChain([
        { poNumber: 'PO-1', status: 'approved', updatedAt: new Date('2026-03-08T10:00:00Z') },
        { poNumber: 'PO-2', status: 'draft', updatedAt: new Date('2026-03-08T09:00:00Z') },
      ])
    );

    const res = await request(app)
      .get('/api/dashboard/admin?page=1&limit=1')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.dashboard.metrics.totalActiveUsers).toBe(12);
    expect(res.body.data.dashboard.metrics.totalSuppliers).toBe(8);
    expect(res.body.data.dashboard.metrics.inventory.availableQuantity).toBe(150);
    expect(res.body.data.dashboard.recentActivities).toHaveLength(1);
    expect(res.body.data.dashboard.recentActivities[0].reference).toBe('PO-1');
    expect(res.body.data.dashboard.activitiesPagination.total).toBe(2);
    expect(res.body.data.dashboard.activitiesPagination.totalPages).toBe(2);
  });
});
