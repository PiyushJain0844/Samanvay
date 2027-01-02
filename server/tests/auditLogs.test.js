import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { sanitizeAuditValue, recordAuditLog } from '../services/auditService.js';
import { loginUser, registerUser } from '../services/authService.js';
import { approvePurchaseOrder } from '../services/purchaseOrderService.js';
import { applyStockMovement } from '../services/inventoryService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';
import { hashPassword } from '../utils/password.js';

const TEST_SECRET = 'audit-logs-test-secret-key-32-chars';

function makeUser(role = USER_ROLES.ADMIN, id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    id: String(id),
    fullName: `${role} Auditor`,
    email: `${role}-${String(id).slice(-4)}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function mockFindChain(items) {
  return {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('Centralized Audit Logging & Activity Tracking', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('enforces append-only immutability on AuditLog schema hooks', () => {
    const schemaHooks = AuditLog.schema.s.hooks;
    expect(schemaHooks._pres.has('updateOne')).toBe(true);
    expect(schemaHooks._pres.has('updateMany')).toBe(true);
    expect(schemaHooks._pres.has('findOneAndUpdate')).toBe(true);
    expect(schemaHooks._pres.has('deleteOne')).toBe(true);
    expect(schemaHooks._pres.has('deleteMany')).toBe(true);
    expect(schemaHooks._pres.has('findOneAndDelete')).toBe(true);
  });

  it('strips passwords, hashes, JWTs, and secrets from audit snapshots', () => {
    const sanitized = sanitizeAuditValue({
      email: 'ops@samanvay.example',
      password: 'PlaintextPassword123!',
      passwordHash: '$2b$10$hash',
      token: 'jwt.token.here',
      nested: {
        currentPassword: 'old',
        newPassword: 'new',
        jwtSecret: 'secret',
        status: 'active',
      },
    });

    expect(sanitized).toEqual({
      email: 'ops@samanvay.example',
      nested: { status: 'active' },
    });
  });

  it('enforces RBAC so only Admin and Plant Manager can view audit logs (401/403)', async () => {
    const unauth = await request(app).get('/api/audit-logs');
    expect(unauth.status).toBe(401);

    for (const deniedRole of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
    ]) {
      const user = makeUser(deniedRole);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .get('/api/audit-logs')
        .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(user)}`]);
      expect(res.status).toBe(403);
    }

    for (const allowedRole of [USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER]) {
      const user = makeUser(allowedRole);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      vi.spyOn(AuditLog, 'find').mockReturnValueOnce(mockFindChain([]));
      vi.spyOn(AuditLog, 'countDocuments').mockResolvedValueOnce(0);

      const res = await request(app)
        .get('/api/audit-logs')
        .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(user)}`]);
      expect(res.status).toBe(200);
    }

    // Read-only API: audit records cannot be mutated via PATCH or DELETE
    const admin = makeUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    const patchRes = await request(app)
      .patch(`/api/audit-logs/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`])
      .send({ action: 'TAMPERED' });
    expect(patchRes.status).toBe(404);
  });

  it('supports filtering by module, action, actor, date range, entity search, and pagination', async () => {
    const admin = makeUser(USER_ROLES.ADMIN);
    const actorId = String(new mongoose.Types.ObjectId());
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    const sampleLog = {
      _id: new mongoose.Types.ObjectId(),
      eventType: 'procurement',
      module: 'purchase_orders',
      action: 'PO_APPROVED',
      performedBy: actorId,
      userRole: 'plant_manager',
      actorName: 'Plant Head',
      actorEmail: 'plant@samanvay.example',
      entityType: 'PurchaseOrder',
      entityId: String(new mongoose.Types.ObjectId()),
      entityReference: 'PO-2026-888',
      previousValues: { status: 'pending_approval' },
      newValues: { status: 'approved', token: 'should-be-stripped' },
      description: 'Purchase Order PO-2026-888 approved.',
      ipAddress: '127.0.0.1',
      userAgent: 'Vitest',
      timestamp: new Date('2026-03-08T12:00:00.000Z'),
    };

    const findSpy = vi.spyOn(AuditLog, 'find').mockReturnValueOnce(mockFindChain([sampleLog]));
    vi.spyOn(AuditLog, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get(
        `/api/audit-logs?module=purchase_orders&action=PO_APPROVED&performedBy=${actorId}&search=PO-2026-888&fromDate=2026-03-01&toDate=2026-03-10&page=1&limit=10`
      )
      .set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'purchase_orders',
        action: 'PO_APPROVED',
        performedBy: actorId,
      })
    );
    expect(res.body.data.auditLogs[0].entityReference).toBe('PO-2026-888');
    expect(res.body.data.auditLogs[0].newValues).toEqual({ status: 'approved' });
    expect(res.body.meta.pagination.total).toBe(1);

    vi.spyOn(AuditLog, 'findById').mockResolvedValueOnce(sampleLog);
    const detailRes = await request(app)
      .get(`/api/audit-logs/${sampleLog._id}`)
      .set('Cookie', cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.auditLog.id).toBe(String(sampleLog._id));
  });

  it('records sanitized LOGIN_SUCCESS, LOGIN_FAILURE, and USER_CREATED audit logs', async () => {
    const auditSpy = vi.spyOn(AuditLog, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));

    const hash = await hashPassword('CorrectPass123!');
    const mockUserDoc = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Aarav Sharma',
      email: 'aarav@samanvay.example',
      role: USER_ROLES.PURCHASE_MANAGER,
      passwordHash: hash,
      isActive: true,
      failedLoginAttempts: 0,
      lockUntil: null,
      tokenVersion: 0,
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(User, 'findOne').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(mockUserDoc),
    });

    await loginUser({ email: 'aarav@samanvay.example', password: 'CorrectPass123!' });
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'auth',
        action: 'LOGIN_SUCCESS',
        entityReference: 'aarav@samanvay.example',
      })
    );

    vi.spyOn(User, 'findOne').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(mockUserDoc),
    });

    await expect(
      loginUser({ email: 'aarav@samanvay.example', password: 'WrongPassword!' })
    ).rejects.toThrow();
    const failPayload = auditSpy.mock.calls.find((c) => c[0].action === 'LOGIN_FAILURE')?.[0];
    expect(failPayload).toBeTruthy();
    expect(JSON.stringify(failPayload)).not.toContain('WrongPassword!');

    // User registration creates USER_CREATED without leaking passwordHash
    const adminActor = makeUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.spyOn(User, 'create').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      fullName: 'New Operator',
      email: 'operator@samanvay.example',
      passwordHash: '$2b$10$hidden',
      role: USER_ROLES.GATE_STAFF,
      department: 'security_gate',
      isActive: true,
    });

    await registerUser(
      {
        fullName: 'New Operator',
        email: 'operator@samanvay.example',
        password: 'StrongPassword123!',
        role: USER_ROLES.GATE_STAFF,
        department: 'security_gate',
      },
      adminActor
    );
    const createdPayload = auditSpy.mock.calls.find((c) => c[0].action === 'USER_CREATED')?.[0];
    expect(createdPayload).toBeTruthy();
    expect(createdPayload.newValues.passwordHash).toBeUndefined();
    expect(createdPayload.performedBy).toBe(adminActor.id);
  });

  it('records transactional stock audit logs and PO approval state diffs', async () => {
    const auditSpy = vi.spyOn(AuditLog, 'create').mockImplementation(async (doc) =>
      Array.isArray(doc) ? doc.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d })) : { _id: new mongoose.Types.ObjectId(), ...doc }
    );

    const plantMgr = makeUser(USER_ROLES.PLANT_MANAGER);
    const poId = new mongoose.Types.ObjectId();

    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce({
      _id: poId,
      poNumber: 'PO-2026-700',
      status: 'pending_approval',
      createdBy: new mongoose.Types.ObjectId(),
    });
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValueOnce({
      _id: poId,
      poNumber: 'PO-2026-700',
      supplierNameSnapshot: 'Precision Forge',
      status: 'approved',
      approvedAt: new Date('2026-03-08T12:00:00.000Z'),
      items: [],
      history: [],
    });
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValueOnce({});

    await approvePurchaseOrder(String(poId), plantMgr, { comment: 'Approved for dispatch' });

    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'purchase_orders',
        action: 'PO_APPROVED',
        entityReference: 'PO-2026-700',
        previousValues: { status: 'pending_approval' },
        newValues: expect.objectContaining({ status: 'approved' }),
      })
    );

    // Stock movement inside explicit session uses transactional AuditLog.create([payload], { session })
    const matId = new mongoose.Types.ObjectId();
    const balanceDoc = {
      _id: new mongoose.Types.ObjectId(),
      material: matId,
      warehouseLocation: 'MAIN',
      totalQuantity: 100,
      reservedQuantity: 20,
      availableQuantity: 80,
      save: vi.fn().mockResolvedValue(true),
    };
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balanceDoc);
    vi.spyOn(StockTransaction, 'create').mockResolvedValueOnce([
      { _id: new mongoose.Types.ObjectId(), transactionNumber: 'TXN-01' },
    ]);

    const fakeSession = { id: 'mock-session' };
    await applyStockMovement(
      {
        materialId: matId,
        materialCodeSnapshot: 'MAT-100',
        materialNameSnapshot: 'Aluminum Rod',
        unitOfMeasurement: 'KG',
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_in',
        referenceType: 'manual_adjustment',
        quantity: 25,
        remarks: 'Cycle count adjustment',
        actor: plantMgr,
      },
      fakeSession
    );

    expect(auditSpy).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          module: 'inventory',
          action: 'MANUAL_STOCK_ADJUSTMENT',
          previousValues: { totalQuantity: 100, reservedQuantity: 20, availableQuantity: 80 },
          newValues: expect.objectContaining({
            totalQuantity: 125,
            reservedQuantity: 20,
            availableQuantity: 105,
            quantityDelta: 25,
          }),
        }),
      ],
      { session: fakeSession }
    );

    // Explicit direct call captures sanitized metadata
    const direct = await recordAuditLog({
      eventType: 'system',
      module: 'system',
      action: 'HEALTH_PING',
      actor: plantMgr,
      entityType: 'System',
      description: 'Health check audit test.',
    });
    expect(direct.action).toBe('HEALTH_PING');
  });
});
