import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env, validateEnv } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';
import { sanitizeValue, sanitizeQuery } from '../middleware/sanitizeRequest.js';
import { createRateLimiter } from '../middleware/rateLimiters.js';

const TEST_SECRET = 'backend-security-hardening-secret-32c';

function makeAuthUser(role, id = new mongoose.Types.ObjectId(), tokenVersion = 0) {
  return {
    _id: id,
    id: String(id),
    fullName: `${role} Security Tester`,
    email: `${role}-${String(id).slice(-4)}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion,
  };
}

describe('Backend Security Hardening & Validation Review', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('rejects unauthenticated requests, expired JWTs, revoked tokens, and alg:none tokens (401)', async () => {
    expect((await request(app).get('/api/users')).status).toBe(401);
    expect((await request(app).get('/api/settings')).status).toBe(401);
    expect((await request(app).get('/api/audit-logs')).status).toBe(401);

    // Expired JWT -> 401 TOKEN_EXPIRED
    const user = makeAuthUser(USER_ROLES.ADMIN);
    const expiredToken = jwt.sign({ sub: user.id, role: user.role, tv: 0 }, TEST_SECRET, {
      algorithm: 'HS256',
      expiresIn: '-5s',
      issuer: 'samanvay-api',
      audience: 'samanvay-client',
    });
    const expRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${expiredToken}`]);
    expect(expRes.status).toBe(401);
    expect(expRes.body.code).toBe('TOKEN_EXPIRED');

    // Unsigned alg:none JWT -> 401 AUTH_REQUIRED
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const nonePayload = Buffer.from(JSON.stringify({ sub: user.id, role: 'admin', tv: 0 })).toString('base64url');
    const noneRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${noneHeader}.${nonePayload}.`);
    expect(noneRes.status).toBe(401);

    // Revoked tokenVersion -> 401 TOKEN_REVOKED
    vi.spyOn(User, 'findById').mockResolvedValueOnce(makeAuthUser(USER_ROLES.ADMIN, user._id, 2));
    const staleToken = signAuthToken(makeAuthUser(USER_ROLES.ADMIN, user._id, 0));
    const revokedRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${staleToken}`]);
    expect(revokedRes.status).toBe(401);
    expect(revokedRes.body.code).toBe('TOKEN_REVOKED');
  });

  it('enforces cross-role RBAC restrictions strictly on backend endpoints (403)', async () => {
    // Purchase Manager cannot post GRNs or adjust inventory or manage users
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    const pmCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    expect((await request(app).post(`/api/goods-receipts/${new mongoose.Types.ObjectId()}/post`).set('Cookie', pmCookie)).status).toBe(403);
    expect((await request(app).post('/api/inventory/adjustments').set('Cookie', pmCookie).send({})).status).toBe(403);
    expect((await request(app).get('/api/users').set('Cookie', pmCookie)).status).toBe(403);

    // Gate Staff cannot post inventory or create purchase orders
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(gate);
    const gateCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;
    expect((await request(app).post('/api/inventory/adjustments').set('Cookie', gateCookie).send({})).status).toBe(403);
    expect((await request(app).post('/api/purchase-orders').set('Cookie', gateCookie).send({})).status).toBe(403);

    // Warehouse Staff cannot approve POs or update global settings
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(wh);
    const whCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    expect((await request(app).post(`/api/purchase-orders/${new mongoose.Types.ObjectId()}/approve`).set('Cookie', whCookie)).status).toBe(403);
    expect((await request(app).patch('/api/settings').set('Cookie', whCookie).send({})).status).toBe(403);

    // Production Manager cannot manage suppliers or post goods receipts
    const prod = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(prod);
    const prodCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(prod)}`;
    expect((await request(app).post('/api/suppliers').set('Cookie', prodCookie).send({})).status).toBe(403);

    // Plant Manager can view settings (200) but cannot modify Admin settings (403)
    const plant = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(plant);
    const plantCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(plant)}`;
    expect((await request(app).patch('/api/settings').set('Cookie', plantCookie).send({ application: { defaultPaginationSize: 25 } })).status).toBe(403);
  });

  it('sanitizes MongoDB $ operators, dotted keys, prototype keys, null bytes, and HPP query arrays', () => {
    const dirtyBody = {
      email: 'ops@samanvay.example\0',
      $where: '1 == 1',
      nested: { $gt: '', 'field.sub': 'bad', safe: 'ok' },
      ['__proto__']: { polluted: true },
      constructor: { prototype: { admin: true } },
    };
    const cleanedBody = sanitizeValue(dirtyBody);
    expect(cleanedBody).toEqual({
      email: 'ops@samanvay.example',
      nested: { safe: 'ok' },
    });

    const cleanedQuery = sanitizeQuery({
      status: ['draft', 'approved'],
      $ne: 'null',
      search: 'steel\0',
    });
    expect(cleanedQuery).toEqual({ status: 'approved', search: 'steel' });
  });

  it('enforces Helmet security headers, CORS allowlist, safe X-Request-Id, and JSON error hygiene', async () => {
    // Disallowed Origin -> 403 CORS_FORBIDDEN without stack trace
    const corsRes = await request(app).get('/api/health').set('Origin', 'https://evil.example.com');
    expect(corsRes.status).toBe(403);
    expect(corsRes.body.code).toBe('CORS_FORBIDDEN');
    expect(corsRes.body.stack).toBeUndefined();

    // Malicious / invalid X-Request-Id is replaced rather than echoed
    const healthRes = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'bad space header!injection');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-request-id']).not.toContain('bad');
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(healthRes.headers['x-powered-by']).toBeUndefined();
  });

  it('enforces rate limiter JSON contract (429 RATE_LIMITED)', async () => {
    const testApp = express();
    testApp.use(
      '/limited',
      createRateLimiter({ windowMs: 60000, max: 2, skip: () => false }),
      (_req, res) => res.json({ ok: true })
    );

    expect((await request(testApp).get('/limited')).status).toBe(200);
    expect((await request(testApp).get('/limited')).status).toBe(200);
    const blocked = await request(testApp).get('/limited');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      success: false,
      message: 'Too many requests. Please try again later.',
      errors: [],
      code: 'RATE_LIMITED',
    });
  });

  it('validates production environment secrets and rejects placeholder JWT secrets', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://samanvay.example.com',
        MONGODB_URI: 'mongodb+srv://cluster.example.net/samanvay',
        JWT_SECRET: 'replace_with_strong_jwt_secret_min_32_chars',
      })
    ).toThrow(/placeholder/i);

    const validProd = validateEnv({
      NODE_ENV: 'production',
      CLIENT_URL: 'https://samanvay.example.com',
      MONGODB_URI: 'mongodb+srv://cluster.example.net/samanvay',
      JWT_SECRET: 'a-very-strong-random-32-character-secret-value',
    });
    expect(validProd.COOKIE_SECURE).toBe(true);
    expect(validProd.BCRYPT_SALT_ROUNDS).toBe(12);
  });
});
