import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { env } from '../config/env.js';
import { USER_ROLES, USER_ROLE_VALUES } from '../config/roles.js';
import { PERMISSIONS, getPermissionsForRole } from '../config/permissions.js';
import { User } from '../models/User.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';
import { authenticate } from '../middleware/authMiddleware.js';
import {
  requireRoles,
  requirePermission,
  requireAnyPermission,
  preventSelfRoleEscalation,
} from '../middleware/rbacMiddleware.js';
import { prepareAuditContext } from '../middleware/auditMiddleware.js';
import { requestIdMiddleware, errorHandler } from '../middleware/errorHandler.js';
import mainApp from '../app.js';

const TEST_SECRET = 'rbac-test-jwt-secret-key-at-least-32-chars-long';

function makeUser(role, overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    passwordHash: '$2b$12$hiddenHashShouldNeverAppearInReqUser000000000000000000',
    role,
    isActive: true,
    tokenVersion: 0,
    ...overrides,
  };
}

function buildProtectedTestApp() {
  const testApp = express();
  testApp.use(requestIdMiddleware);
  testApp.use(express.json());
  testApp.use(cookieParser());

  testApp.get('/protected', authenticate, (req, res) => {
    res.json({ success: true, user: req.user, role: req.auth.role });
  });

  testApp.get('/admin-only', authenticate, requireRoles(USER_ROLES.ADMIN), (_req, res) => {
    res.json({ success: true, scope: 'admin' });
  });

  testApp.get(
    '/inbound-readers',
    authenticate,
    requireRoles(USER_ROLES.GATE_STAFF, USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.PURCHASE_MANAGER),
    (_req, res) => res.json({ success: true, scope: 'inbound' })
  );

  testApp.post(
    '/grn-post',
    authenticate,
    requirePermission(PERMISSIONS.GOODS_RECEIPTS_POST),
    prepareAuditContext('GRN_POSTED', 'goodsReceipts'),
    (req, res) => res.json({ success: true, audit: req.auditContext })
  );

  testApp.get(
    '/reports-any',
    authenticate,
    requireAnyPermission(PERMISSIONS.REPORTS_PROCUREMENT, PERMISSIONS.REPORTS_PRODUCTION),
    (_req, res) => res.json({ success: true })
  );

  testApp.patch('/profile', authenticate, preventSelfRoleEscalation(), (_req, res) => {
    res.json({ success: true });
  });

  testApp.use(errorHandler);
  return testApp;
}

describe('Authentication and RBAC middleware', () => {
  const testApp = buildProtectedTestApp();
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('rejects unauthenticated access with 401', async () => {
    const res = await request(testApp).get('/protected');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_REQUIRED');
  });

  it('allows valid authenticated access and attaches safe req.user without passwordHash', async () => {
    const user = makeUser(USER_ROLES.WAREHOUSE_STAFF);
    const token = signAuthToken(user);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(user);

    const res = await request(testApp)
      .get('/protected')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);

    expect(res.status).toBe(200);
    expect(res.body.role).toBe(USER_ROLES.WAREHOUSE_STAFF);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('rejects invalid, expired, and revoked tokens with 401', async () => {
    const invalidRes = await request(testApp)
      .get('/protected')
      .set('Cookie', `${AUTH_COOKIE_NAME}=not.a.valid.jwt`);
    expect(invalidRes.status).toBe(401);

    const user = makeUser(USER_ROLES.GATE_STAFF, { tokenVersion: 2 });
    const expired = jwt.sign({ sub: String(user._id), role: user.role, tv: 2 }, TEST_SECRET, {
      expiresIn: -5,
      issuer: 'samanvay-api',
      audience: 'samanvay-client',
    });
    const expRes = await request(testApp)
      .get('/protected')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${expired}`);
    expect(expRes.status).toBe(401);
    expect(expRes.body.code).toBe('TOKEN_EXPIRED');

    const revokedToken = jwt.sign({ sub: String(user._id), role: user.role, tv: 1 }, TEST_SECRET, {
      expiresIn: '15m',
      issuer: 'samanvay-api',
      audience: 'samanvay-client',
    });
    vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
    const revRes = await request(testApp)
      .get('/protected')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${revokedToken}`);
    expect(revRes.status).toBe(401);
    expect(revRes.body.code).toBe('TOKEN_REVOKED');
  });

  it('blocks inactive user accounts with 403 ACCOUNT_INACTIVE', async () => {
    const inactive = makeUser(USER_ROLES.PRODUCTION_MANAGER, { isActive: false });
    const token = signAuthToken(inactive);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(inactive);

    const res = await request(testApp)
      .get('/protected')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_INACTIVE');
  });

  it('enforces admin-only route across all six roles', async () => {
    for (const role of USER_ROLE_VALUES) {
      const user = makeUser(role);
      const token = signAuthToken(user);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);

      const res = await request(testApp)
        .get('/admin-only')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);

      if (role === USER_ROLES.ADMIN) {
        expect(res.status).toBe(200);
      } else {
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('FORBIDDEN');
      }
    }
  });

  it('supports multiple-role authorization checks via requireRoles', async () => {
    const allowed = [USER_ROLES.GATE_STAFF, USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.PURCHASE_MANAGER];
    for (const role of USER_ROLE_VALUES) {
      const user = makeUser(role);
      const token = signAuthToken(user);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);

      const res = await request(testApp)
        .get('/inbound-readers')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);

      expect(res.status).toBe(allowed.includes(role) ? 200 : 403);
    }
  });

  it('enforces permission-based checks and attaches sanitized audit context', async () => {
    const warehouse = makeUser(USER_ROLES.WAREHOUSE_STAFF);
    const whToken = signAuthToken(warehouse);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(warehouse);

    const okRes = await request(testApp)
      .post('/grn-post')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${whToken}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.audit).toMatchObject({
      action: 'GRN_POSTED',
      module: 'goodsReceipts',
      actorRole: USER_ROLES.WAREHOUSE_STAFF,
      actorId: String(warehouse._id),
    });
    expect(JSON.stringify(okRes.body.audit)).not.toContain('password');
    expect(JSON.stringify(okRes.body.audit)).not.toContain(whToken);

    const purchase = makeUser(USER_ROLES.PURCHASE_MANAGER);
    const pmToken = signAuthToken(purchase);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(purchase);

    const deniedRes = await request(testApp)
      .post('/grn-post')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${pmToken}`);
    expect(deniedRes.status).toBe(403);
  });

  it('supports requireAnyPermission checks', async () => {
    const prod = makeUser(USER_ROLES.PRODUCTION_MANAGER);
    const gate = makeUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(prod).mockResolvedValueOnce(gate);

    const prodRes = await request(testApp)
      .get('/reports-any')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(prod)}`);
    expect(prodRes.status).toBe(200);

    const gateRes = await request(testApp)
      .get('/reports-any')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`);
    expect(gateRes.status).toBe(403);
  });

  it('blocks non-admin role escalation attempts', async () => {
    const staff = makeUser(USER_ROLES.WAREHOUSE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(staff);

    const res = await request(testApp)
      .patch('/profile')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(staff)}`)
      .send({ fullName: 'Updated', role: USER_ROLES.ADMIN });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ROLE_ESCALATION_DENIED');
  });

  it('GET /api/auth/permissions returns centralized permissions for authenticated role', async () => {
    const gate = makeUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);

    const res = await request(mainApp)
      .get('/api/auth/permissions')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe(USER_ROLES.GATE_STAFF);
    expect(res.body.data.permissions).toEqual(getPermissionsForRole(USER_ROLES.GATE_STAFF));
  });
});
