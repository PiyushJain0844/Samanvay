import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase,
} from './integration/setupTestDb.js';
import { seedDemoData, cleanupDemoData, DEMO_USERS_SPEC } from '../seeds/demoSeed.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { Notification } from '../models/Notification.js';
import { AuditLog } from '../models/AuditLog.js';
import { evaluateAllReadiness } from '../services/productionReadinessService.js';
import {
  getAdminDashboard,
  getPurchaseManagerDashboard,
  getProductionManagerDashboard,
} from '../services/dashboardService.js';
import { hashPassword } from '../utils/password.js';

describe('Demonstration Data Seed & Business Consistency Verification', () => {
  beforeAll(async () => {
    await startTestDatabase();
  }, 30000);

  afterAll(async () => {
    await stopTestDatabase();
  }, 30000);

  beforeEach(async () => {
    await clearTestDatabase();
  });

  it('refuses execution when NODE_ENV=production', async () => {
    await expect(
      seedDemoData({ nodeEnv: 'production', password: 'DemoTest#Password9!' })
    ).rejects.toThrow(/NODE_ENV=production/i);
  });

  it('creates idempotent relationship-consistent demo records without deleting existing users/suppliers', async () => {
    const existingPasswordHash = await hashPassword('Existing#UserPass99!');
    const existingUser = await User.create({
      fullName: 'Real Preexisting Operator',
      email: 'real.operator@company.local',
      passwordHash: existingPasswordHash,
      role: 'purchase_manager',
      department: 'procurement',
      isActive: true,
    });
    await Supplier.create({
      supplierCode: 'SUP-REAL-001',
      companyName: 'Real Preexisting Vendor',
      contactPerson: 'Real Contact',
      email: 'real@vendor.local',
      phoneNumber: '+91 9800000000',
      supplierCategory: 'raw_material',
      status: 'active',
      createdBy: existingUser._id,
      updatedBy: existingUser._id,
    });

    const first = await seedDemoData({
      nodeEnv: 'test',
      password: 'DemoEval#Password99!',
      logger: () => {},
    });

    expect(first.usersCreated).toBe(DEMO_USERS_SPEC.length);
    expect(first.counts).toMatchObject({
      suppliers: 4,
      materials: 5,
      purchaseOrders: 5,
      dispatches: 4,
      gateArrivals: 4,
      goodsReceipts: 3,
      inspections: 3,
      discrepancies: 2,
      reservations: 1,
      productionRequirements: 2,
      shortages: 2,
    });

    // Verify password hashes are stored securely & existing non-demo data stays intact
    const adminDoc = await User.findOne({ email: 'admin.demo@samanvay.local' }).select('+passwordHash');
    expect(adminDoc).toBeTruthy();
    expect(adminDoc.passwordHash).not.toBe('DemoEval#Password99!');
    expect(await User.findOne({ email: 'real.operator@company.local' })).toBeTruthy();
    expect(await Supplier.findOne({ supplierCode: 'SUP-REAL-001' })).toBeTruthy();

    // Verify Inventory math matches strictly posted GRNs + adjustments/transfers, excluding unposted GRN-DEMO-003
    const steelBalances = await Inventory.find({ materialCodeSnapshot: 'MAT-DEMO-STL01' });
    const steelMain = steelBalances.find((b) => b.warehouseLocation === 'MAIN');
    const steelWhB = steelBalances.find((b) => b.warehouseLocation === 'WH-B');
    expect(steelMain.totalQuantity).toBe(450);
    expect(steelMain.reservedQuantity).toBe(120);
    expect(steelMain.availableQuantity).toBe(330);
    expect(steelWhB.availableQuantity).toBe(50);

    // Unposted GRN-DEMO-003 material (MAT-DEMO-BOX04) MUST NOT have any inventory record
    expect(await Inventory.find({ materialCodeSnapshot: 'MAT-DEMO-BOX04' })).toHaveLength(0);

    // Verify Production Readiness reflects real available inventory
    const readiness = await evaluateAllReadiness({});
    const readyReq = readiness.requirements.find((r) => r.requirementNumber === 'PR-DEMO-2026-001');
    const partialReq = readiness.requirements.find((r) => r.requirementNumber === 'PR-DEMO-2026-002');
    expect(readyReq.readinessStatus).toBe('ready');
    expect(partialReq.readinessStatus).toBe('partially_ready');

    // Verify Shortages reflect live gap (120 PCS bearings, 80 BOX cartons) linked to real POs
    const shortages = await MaterialShortage.find({ requirementNumberSnapshot: 'PR-DEMO-2026-002' });
    expect(shortages).toHaveLength(2);
    expect(shortages.every((s) => s.shortageStatus === 'procurement_initiated' && s.linkedPurchaseOrder)).toBe(true);

    // Verify Notifications, AuditLogs, StockTransactions & Role Dashboards populate consistently
    expect(await StockTransaction.countDocuments({ materialCodeSnapshot: /^MAT-DEMO-/ })).toBeGreaterThanOrEqual(6);
    expect(await Notification.countDocuments({})).toBeGreaterThan(0);
    expect(await AuditLog.countDocuments({})).toBeGreaterThan(0);

    const [adminDash, pmDash, prodDash] = await Promise.all([
      getAdminDashboard({}),
      getPurchaseManagerDashboard({}),
      getProductionManagerDashboard({}),
    ]);
    expect(adminDash.metrics.totalSuppliers).toBe(5); // 4 demo + 1 preexisting
    expect(adminDash.metrics.totalPurchaseOrders).toBe(5);
    expect(pmDash.metrics.pendingApprovals).toBe(1);
    expect(prodDash.metrics.readyRequirements).toBe(1);

    // Verify safe idempotent rerun without duplicating records
    const second = await seedDemoData({
      nodeEnv: 'test',
      password: 'DemoEval#Password99!',
      logger: () => {},
    });
    expect(second.usersCreated).toBe(0);
    expect(second.counts).toEqual(first.counts);

    // Verify cleanup deletes ONLY demo records and preserves existing user/supplier
    await cleanupDemoData({ nodeEnv: 'test', logger: () => {} });
    expect(await Supplier.findOne({ supplierCode: 'SUP-REAL-001' })).toBeTruthy();
    expect(await Supplier.countDocuments({ supplierCode: /^SUP-DEMO-/ })).toBe(0);
    expect(await ProductionRequirement.countDocuments({ requirementNumber: /^PR-DEMO-/ })).toBe(0);
  }, 20000);
});
