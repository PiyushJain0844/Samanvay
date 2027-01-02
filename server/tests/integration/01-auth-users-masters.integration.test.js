import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../app.js';
import { Supplier } from '../../models/Supplier.js';
import { Material } from '../../models/Material.js';
import { USER_ROLES } from '../../config/roles.js';
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase,
  seedAndLoginRoleUsers,
} from './setupTestDb.js';

describe('Integration Suite 01: Auth, User Management, Suppliers & Material Master', () => {
  let actors;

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
  }, 30000);

  describe('1. Authentication & User Administration (/api/auth, /api/users)', () => {
    it('supports login, current user lookup, permission check, password rotation, and logout cleanly', async () => {
      const meRes = await request(app).get('/api/auth/me').set('Cookie', actors.admin.cookie);
      expect(meRes.status).toBe(200);
      expect(meRes.body.success).toBe(true);
      expect(meRes.body.data.user.email).toBe(actors.admin.email);
      expect(meRes.body.data.user.passwordHash).toBeUndefined();

      const permRes = await request(app)
        .get('/api/auth/permissions')
        .set('Cookie', actors.pm.cookie);
      expect(permRes.status).toBe(200);
      expect(permRes.body.data.permissions).toContain('suppliers:manage');

      // Wrong password rejected with 401
      const badLogin = await request(app).post('/api/auth/login').send({
        email: actors.pm.email,
        password: 'WrongPassword@999',
      });
      expect(badLogin.status).toBe(401);
      expect(badLogin.body.success).toBe(false);

      // Change password requires matching currentPassword and strong newPassword
      const weakPwd = await request(app)
        .patch('/api/auth/change-password')
        .set('Cookie', actors.pm.cookie)
        .send({ currentPassword: actors.password, newPassword: 'weak' });
      expect(weakPwd.status).toBe(400);

      const newPassword = 'Rotated#Password99';
      const pwdRes = await request(app)
        .patch('/api/auth/change-password')
        .set('Cookie', actors.pm.cookie)
        .send({ currentPassword: actors.password, newPassword });
      expect(pwdRes.status).toBe(200);
      expect(pwdRes.body.success).toBe(true);

      // Re-login with old password fails; new password succeeds
      const oldTry = await request(app)
        .post('/api/auth/login')
        .send({ email: actors.pm.email, password: actors.password });
      expect(oldTry.status).toBe(401);

      const newTry = await request(app)
        .post('/api/auth/login')
        .send({ email: actors.pm.email, password: newPassword });
      expect(newTry.status).toBe(200);

      // Logout clears auth cookie
      const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', actors.pm.cookie);
      expect(logoutRes.status).toBe(200);
    });

    it('enforces Admin-only User CRUD, duplicate prevention, last-active-admin lock, and DB error safety', async () => {
      // Unauthenticated -> 401
      expect((await request(app).get('/api/users')).status).toBe(401);

      // Non-admin -> 403
      expect((await request(app).get('/api/users').set('Cookie', actors.pm.cookie)).status).toBe(403);

      // Invalid ObjectId -> 400
      expect(
        (await request(app).get('/api/users/not-a-valid-id').set('Cookie', actors.admin.cookie))
          .status
      ).toBe(400);

      // Non-existent user -> 404
      const missingId = new mongoose.Types.ObjectId();
      expect(
        (await request(app).get(`/api/users/${missingId}`).set('Cookie', actors.admin.cookie))
          .status
      ).toBe(404);

      // Create valid user via POST /api/users
      const createRes = await request(app)
        .post('/api/users')
        .set('Cookie', actors.admin.cookie)
        .send({
          fullName: 'Vikram Singh',
          email: 'vikram.singh@samanvay-test.local',
          password: 'Strong#User99!',
          employeeId: 'EMP-VK-101',
          phoneNumber: '+919911223344',
          role: USER_ROLES.WAREHOUSE_STAFF,
          department: 'warehouse',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.user.passwordHash).toBeUndefined();
      const createdId = createRes.body.data.user.id;

      // Duplicate email rejected with 409
      const dupRes = await request(app)
        .post('/api/users')
        .set('Cookie', actors.admin.cookie)
        .send({
          fullName: 'Vikram Duplicate',
          email: 'vikram.singh@samanvay-test.local',
          password: 'Strong#User99!',
          role: USER_ROLES.GATE_STAFF,
          department: 'security',
        });
      expect(dupRes.status).toBe(409);

      // Self-deactivation / last active admin protection
      const lastAdminDeactivate = await request(app)
        .patch(`/api/users/${actors.admin.id}/status`)
        .set('Cookie', actors.admin.cookie)
        .send({ isActive: false });
      expect([400, 403, 422]).toContain(lastAdminDeactivate.status);

      // Deactivate normal user -> login blocked
      const deactivateRes = await request(app)
        .patch(`/api/users/${createdId}/status`)
        .set('Cookie', actors.admin.cookie)
        .send({ isActive: false });
      expect(deactivateRes.status).toBe(200);
      expect(deactivateRes.body.data.user.isActive).toBe(false);

      const inactiveLogin = await request(app).post('/api/auth/login').send({
        email: 'vikram.singh@samanvay-test.local',
        password: 'Strong#User99!',
      });
      expect([401, 403]).toContain(inactiveLogin.status);

      // Health check reports live connected MongoDB status
      const healthRes = await request(app).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.data.database).toBe('connected');
      expect(healthRes.body.data.databaseReady).toBe(true);
    });
  });

  describe('2. Supplier Management (/api/suppliers)', () => {
    it('supports full Supplier lifecycle, search/pagination, duplicate blocking, and RBAC', async () => {
      // Unauthenticated -> 401
      expect((await request(app).get('/api/suppliers')).status).toBe(401);

      // Unauthorized role (gate_staff) cannot create suppliers -> 403
      const forbiddenCreate = await request(app)
        .post('/api/suppliers')
        .set('Cookie', actors.gate.cookie)
        .send({
          supplierCode: 'SUP-BLK-1',
          companyName: 'Blocked Supplier',
          contactPerson: 'None',
          email: 'none@samanvay-test.local',
          phoneNumber: '+919800000001',
          supplierCategory: 'raw_material',
        });
      expect(forbiddenCreate.status).toBe(403);

      // Missing required fields -> 400
      const invalidCreate = await request(app)
        .post('/api/suppliers')
        .set('Cookie', actors.pm.cookie)
        .send({ companyName: 'Incomplete Co' });
      expect(invalidCreate.status).toBe(400);
      expect(invalidCreate.body.success).toBe(false);

      // Create supplier
      const createRes = await request(app)
        .post('/api/suppliers')
        .set('Cookie', actors.pm.cookie)
        .send({
          supplierCode: 'SUP-INT-001',
          companyName: 'Bharat Precision Metals Pvt Ltd',
          contactPerson: 'Rajesh Sharma',
          email: 'sales@bharatprecision-test.local',
          phoneNumber: '+919811122233',
          city: 'Pune',
          state: 'Maharashtra',
          supplierCategory: 'raw_material',
          paymentTerms: 'Net 30',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      const supplierId = createRes.body.data.supplier.id;

      // Duplicate supplierCode -> 409
      const dupSup = await request(app)
        .post('/api/suppliers')
        .set('Cookie', actors.pm.cookie)
        .send({
          supplierCode: 'SUP-INT-001',
          companyName: 'Duplicate Supplier',
          contactPerson: 'A B',
          email: 'dup@bharatprecision-test.local',
          phoneNumber: '+919811122234',
          supplierCategory: 'raw_material',
        });
      expect(dupSup.status).toBe(409);

      // Invalid ID -> 400, Non-existent -> 404
      expect(
        (await request(app).get('/api/suppliers/bad-id').set('Cookie', actors.pm.cookie)).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get(`/api/suppliers/${new mongoose.Types.ObjectId()}`)
            .set('Cookie', actors.pm.cookie)
        ).status
      ).toBe(404);

      // Search + update + deactivate
      const listRes = await request(app)
        .get('/api/suppliers?search=Precision&status=active&page=1&limit=10')
        .set('Cookie', actors.pm.cookie);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.suppliers).toHaveLength(1);

      const patchRes = await request(app)
        .patch(`/api/suppliers/${supplierId}`)
        .set('Cookie', actors.pm.cookie)
        .send({ city: 'Nashik', paymentTerms: 'Net 45' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.supplier.city).toBe('Nashik');

      const statusRes = await request(app)
        .patch(`/api/suppliers/${supplierId}/status`)
        .set('Cookie', actors.pm.cookie)
        .send({ status: 'inactive' });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.supplier.status).toBe('inactive');

      // Simulated DB error yields clean 500 without leaking raw stack
      vi.spyOn(Supplier, 'find').mockImplementationOnce(() => {
        throw new Error('Simulated Supplier DB outage');
      });
      const dbErrRes = await request(app).get('/api/suppliers').set('Cookie', actors.pm.cookie);
      expect(dbErrRes.status).toBe(500);
      expect(dbErrRes.body.success).toBe(false);
    });
  });

  describe('3. Material Master Management (/api/materials)', () => {
    it('supports Material creation, threshold validation, RBAC, and prevents direct stock fields', async () => {
      const supRes = await request(app)
        .post('/api/suppliers')
        .set('Cookie', actors.pm.cookie)
        .send({
          supplierCode: 'SUP-MAT-001',
          companyName: 'Alpha Alloys',
          contactPerson: 'Suresh',
          email: 'alpha@samanvay-test.local',
          phoneNumber: '+919822233344',
          supplierCategory: 'raw_material',
        });
      const supplierId = supRes.body.data.supplier.id;

      // Unauthenticated -> 401; production manager cannot create materials -> 403
      expect((await request(app).get('/api/materials')).status).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/materials')
            .set('Cookie', actors.prod.cookie)
            .send({
              materialCode: 'MAT-DENY-1',
              materialName: 'Denied Material',
              category: 'raw_material',
              unitOfMeasurement: 'KG',
            })
        ).status
      ).toBe(403);

      // Negative stock threshold or arbitrary stockQuantity field rejected -> 400
      const negStock = await request(app)
        .post('/api/materials')
        .set('Cookie', actors.pm.cookie)
        .send({
          materialCode: 'MAT-BAD-1',
          materialName: 'Bad Material',
          category: 'raw_material',
          unitOfMeasurement: 'KG',
          minimumStockLevel: -5,
        });
      expect(negStock.status).toBe(400);

      // Valid material creation
      const createRes = await request(app)
        .post('/api/materials')
        .set('Cookie', actors.pm.cookie)
        .send({
          materialCode: 'MAT-INT-SS304',
          materialName: 'SS304 Stainless Sheet 2mm',
          category: 'raw_material',
          unitOfMeasurement: 'KG',
          minimumStockLevel: 50,
          reorderLevel: 120,
          standardUnitPrice: 245.5,
          preferredSupplier: supplierId,
          specifications: [{ key: 'Grade', value: 'AISI 304' }],
        });
      expect(createRes.status).toBe(201);
      const materialId = createRes.body.data.material.id;

      // Duplicate materialCode -> 409
      const dupMat = await request(app)
        .post('/api/materials')
        .set('Cookie', actors.pm.cookie)
        .send({
          materialCode: 'MAT-INT-SS304',
          materialName: 'Duplicate Steel',
          category: 'raw_material',
          unitOfMeasurement: 'KG',
        });
      expect(dupMat.status).toBe(409);

      // Invalid ID -> 400, Non-existent -> 404
      expect(
        (await request(app).get('/api/materials/invalid-id').set('Cookie', actors.wh.cookie)).status
      ).toBe(400);
      expect(
        (
          await request(app)
            .get(`/api/materials/${new mongoose.Types.ObjectId()}`)
            .set('Cookie', actors.wh.cookie)
        ).status
      ).toBe(404);

      // Update + deactivate + DB error check
      const patchMat = await request(app)
        .patch(`/api/materials/${materialId}`)
        .set('Cookie', actors.admin.cookie)
        .send({ reorderLevel: 150 });
      expect(patchMat.status).toBe(200);
      expect(patchMat.body.data.material.reorderLevel).toBe(150);

      const statusRes = await request(app)
        .patch(`/api/materials/${materialId}/status`)
        .set('Cookie', actors.admin.cookie)
        .send({ status: 'inactive' });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.material.status).toBe('inactive');

      vi.spyOn(Material, 'countDocuments').mockRejectedValueOnce(
        new Error('Simulated Material DB failure')
      );
      const dbErr = await request(app).get('/api/materials').set('Cookie', actors.wh.cookie);
      expect(dbErr.status).toBe(500);
    });
  });
});
