import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'user-admin-test-secret-key-32-chars';

function makeAuthUser(role = USER_ROLES.ADMIN, id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    id: String(id),
    fullName: `${role} Admin`,
    email: `${role}-${String(id).slice(-4)}@samanvay.example`,
    role,
    department: 'administration',
    isActive: true,
    tokenVersion: 0,
  };
}

function mockUserQueryChain(items) {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('User Administration & Account Lifecycle APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('enforces strictly Admin-only access across /api/users endpoints (401/403)', async () => {
    expect((await request(app).get('/api/users')).status).toBe(401);

    for (const nonAdminRole of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const actor = makeAuthUser(nonAdminRole);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(actor);

      const res = await request(app)
        .get('/api/users')
        .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(actor)}`]);
      expect(res.status).toBe(403);
    }
  });

  it('lists users with search/filters/pagination and never exposes passwordHash', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);

    const userDoc = {
      _id: new mongoose.Types.ObjectId(),
      fullName: 'Rohan Kulkarni',
      email: 'rohan@samanvay.example',
      employeeId: 'EMP-201',
      phoneNumber: '+91 9876543210',
      role: USER_ROLES.WAREHOUSE_STAFF,
      department: 'warehouse',
      isActive: true,
      passwordHash: '$2b$10$secretshouldneverappear',
      lastLoginAt: null,
      createdAt: new Date('2026-03-08T10:00:00.000Z'),
    };

    const findSpy = vi.spyOn(User, 'find').mockReturnValueOnce(mockUserQueryChain([userDoc]));
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get('/api/users?search=rohan&role=warehouse_staff&department=warehouse&isActive=true')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`]);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'warehouse_staff',
        department: 'warehouse',
        isActive: true,
      })
    );
    expect(res.body.data.users).toHaveLength(1);
    expect(res.body.data.users[0].passwordHash).toBeUndefined();
    expect(res.body.meta.pagination.total).toBe(1);
  });

  it('creates user with hashed password, prevents duplicate email, and records USER_CREATED audit log', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(admin);

    // Duplicate email -> 409
    vi.spyOn(User, 'findOne').mockResolvedValueOnce({ _id: new mongoose.Types.ObjectId() });
    const dupRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({
        fullName: 'Duplicate User',
        email: 'dup@samanvay.example',
        password: 'StrongPassword123!',
        role: USER_ROLES.GATE_STAFF,
        department: 'security',
      });
    expect(dupRes.status).toBe(409);

    // Weak password -> 400 validation error
    const weakRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({
        fullName: 'Weak Pass User',
        email: 'weak@samanvay.example',
        password: 'short',
        role: USER_ROLES.GATE_STAFF,
      });
    expect(weakRes.status).toBe(400);

    // Valid creation -> 201 + audit log + password hashed
    vi.spyOn(User, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const createSpy = vi.spyOn(User, 'create').mockImplementationOnce(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
      createdAt: new Date(),
    }));
    const auditSpy = vi.spyOn(AuditLog, 'create').mockResolvedValueOnce({});

    const createRes = await request(app)
      .post('/api/users')
      .set('Cookie', cookie)
      .send({
        fullName: 'Meera Joshi',
        email: 'meera@samanvay.example',
        password: 'StrongPassword123!',
        employeeId: 'EMP-900',
        phoneNumber: '+91 9811122233',
        role: USER_ROLES.PLANT_MANAGER,
        department: 'management',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.user.passwordHash).toBeUndefined();
    expect(createRes.body.data.user.role).toBe('plant_manager');
    expect(createSpy.mock.calls[0][0].passwordHash).not.toBe('StrongPassword123!');
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'users',
        action: 'USER_CREATED',
        entityReference: 'meera@samanvay.example',
      })
    );
  });

  it('prevents self role modification (403) and blocks downgrading the last active Admin (422)', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const otherAdminId = new mongoose.Types.ObjectId();
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    // Self role change blocked
    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin) // authenticate
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce({ ...admin }),
      });

    const selfRoleRes = await request(app)
      .patch(`/api/users/${admin.id}`)
      .set('Cookie', cookie)
      .send({ role: USER_ROLES.PLANT_MANAGER });
    expect(selfRoleRes.status).toBe(403);

    // Last active admin downgrade blocked
    const lastAdminDoc = makeAuthUser(USER_ROLES.ADMIN, otherAdminId);
    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin) // authenticate
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(lastAdminDoc),
      });
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(0);

    const lastAdminRes = await request(app)
      .patch(`/api/users/${otherAdminId}`)
      .set('Cookie', cookie)
      .send({ role: USER_ROLES.PURCHASE_MANAGER });
    expect(lastAdminRes.status).toBe(422);
    expect(lastAdminRes.body.message).toMatch(/last active Admin/i);
  });

  it('updates user details/role and increments tokenVersion + records USER_ROLE_CHANGED audit log', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const targetId = new mongoose.Types.ObjectId();
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    const targetDoc = {
      _id: targetId,
      fullName: 'Vikram Nair',
      email: 'vikram.nair@samanvay.example',
      role: USER_ROLES.GATE_STAFF,
      department: 'security',
      isActive: true,
      tokenVersion: 1,
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin)
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(targetDoc),
      });
    const auditSpy = vi.spyOn(AuditLog, 'create').mockResolvedValueOnce({});

    const res = await request(app)
      .patch(`/api/users/${targetId}`)
      .set('Cookie', cookie)
      .send({ role: USER_ROLES.PRODUCTION_MANAGER, department: 'production' });

    expect(res.status).toBe(200);
    expect(targetDoc.role).toBe('production_manager');
    expect(targetDoc.tokenVersion).toBe(2);
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'USER_ROLE_CHANGED',
        previousValues: expect.objectContaining({ role: 'gate_staff' }),
        newValues: expect.objectContaining({ role: 'production_manager' }),
      })
    );
  });

  it('protects last active Admin & self deactivation, and handles activation/deactivation with audit logs', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const targetId = new mongoose.Types.ObjectId();
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    // Self deactivation blocked (403)
    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin)
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce({ ...admin }),
      });

    const selfDeactRes = await request(app)
      .patch(`/api/users/${admin.id}/status`)
      .set('Cookie', cookie)
      .send({ isActive: false });
    expect(selfDeactRes.status).toBe(403);

    // Last active admin deactivation blocked (422)
    const lastAdminDoc = makeAuthUser(USER_ROLES.ADMIN, targetId);
    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin)
      .mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(lastAdminDoc),
      });
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(0);

    const lastDeactRes = await request(app)
      .patch(`/api/users/${targetId}/status`)
      .set('Cookie', cookie)
      .send({ isActive: false });
    expect(lastDeactRes.status).toBe(422);

    // Regular deactivation & reactivation succeed with token invalidation + audit entries
    const staffDoc = {
      _id: targetId,
      fullName: 'Kiran Patel',
      email: 'kiran@samanvay.example',
      role: USER_ROLES.PURCHASE_MANAGER,
      isActive: true,
      tokenVersion: 0,
      failedLoginAttempts: 3,
      lockUntil: new Date(Date.now() + 60000),
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin)
      .mockReturnValueOnce({ select: vi.fn().mockResolvedValueOnce(staffDoc) });
    const auditSpy = vi.spyOn(AuditLog, 'create').mockResolvedValue({});

    const deactRes = await request(app)
      .patch(`/api/users/${targetId}/status`)
      .set('Cookie', cookie)
      .send({ isActive: false, reason: 'Employee resigned' });
    expect(deactRes.status).toBe(200);
    expect(staffDoc.isActive).toBe(false);
    expect(staffDoc.tokenVersion).toBe(1);
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({ action: 'USER_DEACTIVATED' }));

    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(admin)
      .mockReturnValueOnce({ select: vi.fn().mockResolvedValueOnce(staffDoc) });

    const actRes = await request(app)
      .patch(`/api/users/${targetId}/status`)
      .set('Cookie', cookie)
      .send({ isActive: true, reason: 'Rehired contractor' });
    expect(actRes.status).toBe(200);
    expect(staffDoc.isActive).toBe(true);
    expect(staffDoc.failedLoginAttempts).toBe(0);
    expect(staffDoc.lockUntil).toBeNull();
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({ action: 'USER_ACTIVATED' }));
  });
});
