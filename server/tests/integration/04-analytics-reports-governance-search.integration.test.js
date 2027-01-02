import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../app.js';
import { AuditLog } from '../../models/AuditLog.js';
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase,
  seedAndLoginRoleUsers,
} from './setupTestDb.js';

describe('Integration Suite 04: Dashboards, Analytics, Reports/Exports, Notifications, Audit Logs, Settings & Search', () => {
  let actors;
  let supplierId;
  let materialId;
  let poId;
  let grnId;
  let reqId;

  beforeAll(async () => {
    await startTestDatabase();
  }, 30000);

  afterAll(async () => {
    vi.restoreAllMocks();
    await stopTestDatabase();
  }, 30000);

  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearTestDatabase();
    actors = await seedAndLoginRoleUsers(app);

    // Seed real cross-module data through APIs so notifications, audit logs, inventory, PO, GRN & search all exist naturally
    const sup = await request(app)
      .post('/api/suppliers')
      .set('Cookie', actors.pm.cookie)
      .send({
        supplierCode: 'SUP-RPT-99',
        companyName: 'Zenith Bearings Corp',
        contactPerson: 'Anil Kapoor',
        email: 'anil@zenith-test.local',
        phoneNumber: '+919844455566',
        supplierCategory: 'components',
      });
    supplierId = sup.body.data.supplier.id;

    const mat = await request(app)
      .post('/api/materials')
      .set('Cookie', actors.pm.cookie)
      .send({
        materialCode: 'MAT-BRG-6205',
        materialName: 'Deep Groove Bearing 6205',
        category: 'component',
        unitOfMeasurement: 'PCS',
        minimumStockLevel: 15,
        reorderLevel: 40,
        standardUnitPrice: 185,
        preferredSupplier: supplierId,
      });
    materialId = mat.body.data.material.id;

    const po = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-RPT-2026-099',
        supplier: supplierId,
        orderDate: '2026-04-01',
        expectedDeliveryDate: '2026-04-10',
        items: [{ material: materialId, orderedQuantity: 100, unitPrice: 185, taxPercentage: 18 }],
      });
    poId = po.body.data.purchaseOrder.id;
    await request(app).post(`/api/purchase-orders/${poId}/submit`).set('Cookie', actors.pm.cookie).send({});
    await request(app).post(`/api/purchase-orders/${poId}/approve`).set('Cookie', actors.plant.cookie).send({});

    const dsp = await request(app)
      .post('/api/dispatches')
      .set('Cookie', actors.pm.cookie)
      .send({
        dispatchNumber: 'DSP-RPT-099',
        purchaseOrder: poId,
        supplier: supplierId,
        dispatchDate: '2026-04-02',
        expectedArrivalDate: '2026-04-04',
        vehicleNumber: 'KA01MM7788',
        items: [{ material: materialId, dispatchedQuantity: 50 }],
      });
    const ga = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', actors.gate.cookie)
      .send({ gateEntryNumber: 'GE-RPT-099', dispatch: dsp.body.data.dispatch.id });
    const gaId = ga.body.data.gateArrival.id;
    await request(app)
      .post(`/api/gate-arrivals/${gaId}/verify`)
      .set('Cookie', actors.gate.cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        dispatchRefVerified: true,
        purchaseOrderRefVerified: true,
        driverDetailsVerified: true,
        arrivalDateTimeVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true, eWayBillApplicable: false },
        packageCount: 2,
        verificationStatus: 'verified',
      });
    await request(app)
      .post(`/api/gate-arrivals/${gaId}/forward-to-warehouse`)
      .set('Cookie', actors.gate.cookie)
      .send({});

    const grn = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', actors.wh.cookie)
      .send({
        grnNumber: 'GRN-RPT-099',
        gateArrival: gaId,
        items: [{ material: materialId, currentReceivedQuantity: 50, acceptedQuantity: 48, rejectedQuantity: 2 }],
      });
    grnId = grn.body.data.goodsReceipt.id;
    await request(app).post(`/api/goods-receipts/${grnId}/post`).set('Cookie', actors.wh.cookie).send({});

    const reqDoc = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', actors.prod.cookie)
      .send({
        requirementNumber: 'PR-RPT-099',
        productionOrderNumber: 'WO-RPT-099',
        productName: 'Drive Shaft Unit',
        plannedStartDate: '2026-04-11',
        plannedEndDate: '2026-04-16',
        plannedProductionQuantity: 20,
        priority: 'urgent',
        materialRequirements: [{ material: materialId, requiredQuantity: 80 }],
      });
    reqId = reqDoc.body.data.requirement.id;
    await request(app).post(`/api/production-requirements/${reqId}/submit`).set('Cookie', actors.prod.cookie).send({});
    await request(app).post(`/api/production-requirements/${reqId}/approve`).set('Cookie', actors.plant.cookie).send({});
    await request(app).post(`/api/shortages/sync/${reqId}`).set('Cookie', actors.prod.cookie);
  }, 30000);

  it('Module 14 & 15: serves role-scoped Dashboards, 7 Analytics endpoints, and CSV/Excel/PDF Reports securely', async () => {
    // Role-scoped GET /api/dashboard for all 6 roles
    for (const actorKey of ['admin', 'pm', 'gate', 'wh', 'prod', 'plant']) {
      const res = await request(app).get('/api/dashboard').set('Cookie', actors[actorKey].cookie);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.dashboard.role).toBe(actors[actorKey].role);
    }

    // Dedicated dashboard role boundaries
    expect(
      (await request(app).get('/api/dashboard/admin').set('Cookie', actors.gate.cookie)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/dashboard/gate-staff').set('Cookie', actors.gate.cookie)).status
    ).toBe(200);

    // 7 Analytics endpoints
    const analyticsChecks = [
      ['/api/analytics/procurement', actors.pm.cookie],
      ['/api/analytics/suppliers', actors.pm.cookie],
      ['/api/analytics/gate', actors.gate.cookie],
      ['/api/analytics/warehouse', actors.wh.cookie],
      ['/api/analytics/inventory', actors.wh.cookie],
      ['/api/analytics/production', actors.prod.cookie],
      ['/api/analytics/shortages', actors.prod.cookie],
    ];
    for (const [endpoint, cookie] of analyticsChecks) {
      const res = await request(app).get(endpoint).set('Cookie', cookie);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    }
    // Unauthorized analytics check (gate staff cannot read production analytics)
    expect(
      (await request(app).get('/api/analytics/production').set('Cookie', actors.gate.cookie)).status
    ).toBe(403);

    // Reports preview + RBAC + CSV / Excel (.xlsx) / PDF exports
    const invRpt = await request(app)
      .get('/api/reports/inventory?page=1&limit=10')
      .set('Cookie', actors.wh.cookie);
    expect(invRpt.status).toBe(200);
    expect(invRpt.body.data.rows.length).toBeGreaterThanOrEqual(1);
    expect(invRpt.body.data.rows[0].availableQuantity).toBe(48);

    // Gate staff blocked from purchase-orders report -> 403
    expect(
      (await request(app).get('/api/reports/purchase-orders').set('Cookie', actors.gate.cookie)).status
    ).toBe(403);

    // Invalid category -> 404 & invalid export format -> 400
    expect(
      (await request(app).get('/api/reports/nonexistent').set('Cookie', actors.admin.cookie)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get('/api/reports/inventory/export?format=docx')
          .set('Cookie', actors.wh.cookie)
      ).status
    ).toBe(400);

    // CSV export
    const csvRes = await request(app)
      .get('/api/reports/purchase-orders/export?format=csv')
      .set('Cookie', actors.pm.cookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toMatch(/text\/csv/);
    expect(csvRes.text).toContain('PO-RPT-2026-099');

    const parseBinary = (res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    // Excel (.xlsx) export (ZIP PK header)
    const xlsxRes = await request(app)
      .get('/api/reports/inventory/export?format=xlsx')
      .buffer(true)
      .parse(parseBinary)
      .set('Cookie', actors.wh.cookie);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toMatch(/spreadsheetml\.sheet/);
    expect(xlsxRes.body.subarray(0, 2).toString('ascii')).toBe('PK');

    // PDF export (%PDF header)
    const pdfRes = await request(app)
      .get('/api/reports/shortages/export?format=pdf')
      .buffer(true)
      .parse(parseBinary)
      .set('Cookie', actors.prod.cookie);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.subarray(0, 4).toString('ascii')).toBe('%PDF');
  });

  it('Module 16, 17, 18 & 19: manages Notifications, Audit Logs, Settings & permission-aware Global Search', async () => {
    // -------------------------------------------------------------------
    // MODULE 16: NOTIFICATIONS
    // -------------------------------------------------------------------
    const listNotif = await request(app)
      .get('/api/notifications?page=1&limit=20')
      .set('Cookie', actors.plant.cookie);
    expect(listNotif.status).toBe(200);
    expect(listNotif.body.data.notifications.length).toBeGreaterThanOrEqual(1);

    const unreadRes = await request(app)
      .get('/api/notifications/unread-count')
      .set('Cookie', actors.plant.cookie);
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.data.unreadCount).toBeGreaterThanOrEqual(1);

    const firstNotifId = listNotif.body.data.notifications[0].id;
    // Different user cannot mark another user's notification -> 403
    expect(
      (
        await request(app)
          .patch(`/api/notifications/${firstNotifId}/read`)
          .set('Cookie', actors.gate.cookie)
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/notifications/${firstNotifId}/read`)
          .set('Cookie', actors.plant.cookie)
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .patch('/api/notifications/read-all')
          .set('Cookie', actors.plant.cookie)
      ).status
    ).toBe(200);

    // -------------------------------------------------------------------
    // MODULE 17: AUDIT LOGS
    // -------------------------------------------------------------------
    // Non-admin/non-plant role rejected -> 403
    expect(
      (await request(app).get('/api/audit-logs').set('Cookie', actors.pm.cookie)).status
    ).toBe(403);

    const auditRes = await request(app)
      .get('/api/audit-logs?page=1&limit=20')
      .set('Cookie', actors.admin.cookie);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.auditLogs.length).toBeGreaterThanOrEqual(3);
    // Secrets never exposed
    expect(JSON.stringify(auditRes.body.data.auditLogs)).not.toContain('passwordHash');

    const auditId = auditRes.body.data.auditLogs[0].id;
    expect(
      (await request(app).get(`/api/audit-logs/${auditId}`).set('Cookie', actors.plant.cookie)).status
    ).toBe(200);
    expect(
      (await request(app).get('/api/audit-logs/bad-id').set('Cookie', actors.admin.cookie)).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .get(`/api/audit-logs/${new mongoose.Types.ObjectId()}`)
          .set('Cookie', actors.admin.cookie)
      ).status
    ).toBe(404);

    // Simulated DB failure on Audit Logs -> 500
    vi.spyOn(AuditLog, 'countDocuments').mockRejectedValueOnce(new Error('Audit query failure'));
    expect(
      (await request(app).get('/api/audit-logs').set('Cookie', actors.admin.cookie)).status
    ).toBe(500);

    // -------------------------------------------------------------------
    // MODULE 18: APPLICATION SETTINGS
    // -------------------------------------------------------------------
    // Gate staff denied settings read -> 403
    expect(
      (await request(app).get('/api/settings').set('Cookie', actors.gate.cookie)).status
    ).toBe(403);

    // Plant manager can read, but ONLY Admin can PATCH
    expect(
      (await request(app).get('/api/settings').set('Cookie', actors.plant.cookie)).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch('/api/settings')
          .set('Cookie', actors.plant.cookie)
          .send({ organisation: { plantName: 'Unauthorized Change' } })
      ).status
    ).toBe(403);

    // Invalid configuration rejected -> 400
    expect(
      (
        await request(app)
          .patch('/api/settings')
          .set('Cookie', actors.admin.cookie)
          .send({ application: { defaultPaginationSize: 999 } })
      ).status
    ).toBe(400);

    const patchSettings = await request(app)
      .patch('/api/settings')
      .set('Cookie', actors.admin.cookie)
      .send({
        organisation: { plantName: 'Pune Precision Plant II' },
        application: { defaultPaginationSize: 25 },
      });
    expect(patchSettings.status).toBe(200);
    expect(patchSettings.body.data.settings.organisation.plantName).toBe('Pune Precision Plant II');

    // -------------------------------------------------------------------
    // MODULE 19: GLOBAL SEARCH
    // -------------------------------------------------------------------
    // Empty query rejected -> 400; unauthenticated -> 401
    expect((await request(app).get('/api/search?q=RPT')).status).toBe(401);
    expect(
      (await request(app).get('/api/search?q=').set('Cookie', actors.admin.cookie)).status
    ).toBe(400);

    // Cross-module keyword match by Admin includes multiple operational groups
    const adminSearch = await request(app)
      .get('/api/search?q=RPT')
      .set('Cookie', actors.admin.cookie);
    expect(adminSearch.status).toBe(200);
    const groupKeys = (adminSearch.body.data.groups || []).map((g) => g.category);
    expect(groupKeys).toContain('purchase_orders');
    expect(groupKeys).toContain('goods_receipts');

    // RBAC on users search: Admin matches tester accounts, while Warehouse staff NEVER receives user records
    const adminUserSearch = await request(app)
      .get('/api/search?q=Tester&category=users')
      .set('Cookie', actors.admin.cookie);
    expect(adminUserSearch.status).toBe(200);
    expect(adminUserSearch.body.data.totalMatches).toBeGreaterThanOrEqual(1);

    // Explicit category=users is strictly forbidden (403) for non-admins; category=all excludes users cleanly
    const whUserCatDenied = await request(app)
      .get('/api/search?q=Tester&category=users')
      .set('Cookie', actors.wh.cookie);
    expect(whUserCatDenied.status).toBe(403);

    const whAllSearch = await request(app)
      .get('/api/search?q=Tester&category=all')
      .set('Cookie', actors.wh.cookie);
    expect(whAllSearch.status).toBe(200);
    expect(whAllSearch.body.data.permittedCategories).not.toContain('users');
    const whGroups = (whAllSearch.body.data.groups || []).map((g) => g.category);
    expect(whGroups).not.toContain('users');
  });
});
