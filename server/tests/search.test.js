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
import { Inventory } from '../models/Inventory.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'global-search-test-secret-key-32-chars';

function makeAuthUser(role = USER_ROLES.ADMIN, id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    id: String(id),
    fullName: `${role} User`,
    email: `${role}-${String(id).slice(-4)}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function mockFindChain(items) {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('Global Search & Cross-Module Navigation APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('rejects unauthenticated requests (401) and empty or invalid queries (400)', async () => {
    expect((await request(app).get('/api/search?q=PO')).status).toBe(401);

    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    expect((await request(app).get('/api/search').set('Cookie', cookie)).status).toBe(400);
    expect((await request(app).get('/api/search?q=%20%20%20').set('Cookie', cookie)).status).toBe(
      400
    );
    expect(
      (await request(app).get('/api/search?q=steel&category=nonexistent').set('Cookie', cookie))
        .status
    ).toBe(400);
  });

  it('searches across all supported modules with partial matches and returns safe navigable routes', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    const supId = new mongoose.Types.ObjectId();
    const matId = new mongoose.Types.ObjectId();
    const poId = new mongoose.Types.ObjectId();
    const dspId = new mongoose.Types.ObjectId();
    const gaId = new mongoose.Types.ObjectId();
    const grnId = new mongoose.Types.ObjectId();
    const invId = new mongoose.Types.ObjectId();
    const prId = new mongoose.Types.ObjectId();
    const shgId = new mongoose.Types.ObjectId();
    const usrId = new mongoose.Types.ObjectId();

    vi.spyOn(Supplier, 'find').mockReturnValueOnce(
      mockFindChain([
        { _id: supId, supplierCode: 'SUP-ST-01', companyName: 'Bharat Steel', status: 'active' },
      ])
    );
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(Material, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: matId,
          materialCode: 'MAT-ST-01',
          materialName: 'Steel Coil',
          unitOfMeasurement: 'KG',
          status: 'active',
        },
      ])
    );
    vi.spyOn(Material, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(PurchaseOrder, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: poId,
          poNumber: 'PO-2026-ST1',
          supplierNameSnapshot: 'Bharat Steel',
          status: 'approved',
        },
      ])
    );
    vi.spyOn(PurchaseOrder, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(SupplierDispatch, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: dspId,
          dispatchNumber: 'DSP-ST-1',
          supplierNameSnapshot: 'Bharat Steel',
          vehicleNumber: 'MH12AB1111',
          dispatchStatus: 'in_transit',
        },
      ])
    );
    vi.spyOn(SupplierDispatch, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(GateArrival, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: gaId,
          gateEntryNumber: 'GE-ST-1',
          supplierNameSnapshot: 'Bharat Steel',
          vehicleNumber: 'MH12AB1111',
          arrivalStatus: 'arrived',
        },
      ])
    );
    vi.spyOn(GateArrival, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(GoodsReceipt, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: grnId,
          grnNumber: 'GRN-ST-1',
          supplierNameSnapshot: 'Bharat Steel',
          receiptStatus: 'posted',
        },
      ])
    );
    vi.spyOn(GoodsReceipt, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(Inventory, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: invId,
          materialCodeSnapshot: 'MAT-ST-01',
          materialNameSnapshot: 'Steel Coil',
          warehouseLocation: 'MAIN',
          availableQuantity: 50,
          unitOfMeasurement: 'KG',
        },
      ])
    );
    vi.spyOn(Inventory, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(ProductionRequirement, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: prId,
          requirementNumber: 'PR-ST-1',
          productName: 'Steel Frame',
          status: 'approved',
        },
      ])
    );
    vi.spyOn(ProductionRequirement, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(MaterialShortage, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: shgId,
          shortageNumber: 'SHG-ST-1',
          materialNameSnapshot: 'Steel Coil',
          shortageQuantity: 10,
          unitOfMeasurement: 'KG',
          shortageStatus: 'open',
        },
      ])
    );
    vi.spyOn(MaterialShortage, 'countDocuments').mockResolvedValueOnce(1);

    vi.spyOn(User, 'find').mockReturnValueOnce(
      mockFindChain([
        {
          _id: usrId,
          fullName: 'Stanley Thomas',
          email: 'stanley@samanvay.example',
          employeeId: 'EMP-ST1',
          role: 'warehouse_staff',
          isActive: true,
        },
      ])
    );
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app).get('/api/search?q=st').set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body.data.totalMatches).toBe(10);
    expect(res.body.data.groups).toHaveLength(10);

    const routesByCategory = Object.fromEntries(
      res.body.data.groups.map((g) => [g.category, g.items[0].route])
    );
    expect(routesByCategory.purchase_orders).toBe(`/purchase-orders/${poId}`);
    expect(routesByCategory.materials).toBe(`/materials/${matId}`);
    expect(routesByCategory.dispatches).toBe(`/dispatches/${dspId}`);
    expect(routesByCategory.gate_arrivals).toBe(`/gate-arrivals/${gaId}`);
    expect(routesByCategory.goods_receipts).toBe(`/goods-receipts/${grnId}`);
    expect(routesByCategory.production_requirements).toBe(`/production/${prId}`);
    expect(routesByCategory.shortages).toBe(`/production/shortages/${shgId}`);
    expect(routesByCategory.users).toBe('/users');

    // Never expose passwordHash in user search results
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('passwordHash');
  });

  it('enforces RBAC so restricted users cannot search unauthorized categories or users', async () => {
    const gateStaff = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(gateStaff);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gateStaff)}`;

    // Explicit restricted category -> 403
    const usersRes = await request(app)
      .get('/api/search?q=vikram&category=users')
      .set('Cookie', cookie);
    expect(usersRes.status).toBe(403);

    const shortagesRes = await request(app)
      .get('/api/search?q=SHG&category=shortages')
      .set('Cookie', cookie);
    expect(shortagesRes.status).toBe(403);

    // Search with category=all silently skips Users / Inventory / Shortages / Production
    const userFindSpy = vi.spyOn(User, 'find').mockReturnValue(mockFindChain([]));
    const allRes = await request(app).get('/api/search?q=test').set('Cookie', cookie);
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.permittedCategories).not.toContain('users');
    expect(allRes.body.data.permittedCategories).not.toContain('inventory');
    expect(userFindSpy).not.toHaveBeenCalled();
  });

  it('supports pagination parameters when narrowing search results', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;

    const chain = mockFindChain([]);
    vi.spyOn(PurchaseOrder, 'find').mockReturnValueOnce(chain);
    vi.spyOn(PurchaseOrder, 'countDocuments').mockResolvedValueOnce(22);

    const res = await request(app)
      .get('/api/search?q=PO&category=purchase_orders&page=2&limit=10')
      .set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(chain.skip).toHaveBeenCalledWith(10);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(res.body.data.pagination).toEqual({ page: 2, limit: 10 });
  });
});
