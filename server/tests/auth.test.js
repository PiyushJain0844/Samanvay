import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AUTH_COOKIE_NAME, signAuthToken, parseDurationToMs } from '../utils/jwt.js';

const TEST_JWT_SECRET = 'test-only-jwt-secret-key-at-least-32-chars-long';
const TEST_PASSWORD = 'Str0ng!Password';
const NEW_PASSWORD = 'N3w!Str0ngPassword';

let testPasswordHash;

function makeUserDoc(overrides = {}) {
  const _id = overrides._id || new mongoose.Types.ObjectId();
  const doc = {
    _id,
    fullName: 'Priya Nair',
    email: 'priya.nair@samanvay.example',
    passwordHash: testPasswordHash,
    employeeId: 'EMP-2001',
    phoneNumber: '+91 9876543210',
    role: 'warehouse_staff',
    department: 'warehouse',
    isActive: true,
    lastLoginAt: null,
    failedLoginAttempts: 0,
    lockUntil: null,
    mustChangePassword: false,
    tokenVersion: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
  return doc;
}

function mockQueryResult(value) {
  return {
    select: vi.fn().mockResolvedValue(value),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
}

function extractCookieValue(setCookieHeader, name) {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  const target = cookies.find((cookie) => cookie?.startsWith(`${name}=`));
  if (!target) return null;
  return target.split(';')[0];
}

describe('Backend Authentication APIs', () => {
  const originalSecret = env.JWT_SECRET;
  const originalRounds = env.BCRYPT_SALT_ROUNDS;

  beforeAll(async () => {
    env.JWT_SECRET = TEST_JWT_SECRET;
    env.BCRYPT_SALT_ROUNDS = 4;
    testPasswordHash = await bcrypt.hash(TEST_PASSWORD, 4);
  });

  beforeEach(() => {
    env.JWT_SECRET = TEST_JWT_SECRET;
    env.BCRYPT_SALT_ROUNDS = 4;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
    env.BCRYPT_SALT_ROUNDS = originalRounds;
  });

  it('parses duration strings accurately for cookie expiry', () => {
    expect(parseDurationToMs('15m')).toBe(15 * 60 * 1000);
    expect(parseDurationToMs('2h')).toBe(2 * 60 * 60 * 1000);
    expect(parseDurationToMs('7d')).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it('POST /api/auth/login succeeds, sets HttpOnly cookie, updates lastLoginAt, hides passwordHash & raw token', async () => {
    const userDoc = makeUserDoc({ failedLoginAttempts: 2 });
    vi.spyOn(User, 'findOne').mockReturnValueOnce(mockQueryResult(userDoc));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: '  Priya.Nair@Samanvay.EXAMPLE ', password: TEST_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('priya.nair@samanvay.example');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data).not.toHaveProperty('token');
    expect(userDoc.lastLoginAt).toBeInstanceOf(Date);
    expect(userDoc.failedLoginAttempts).toBe(0);
    expect(userDoc.save).toHaveBeenCalledTimes(1);

    const setCookie = res.headers['set-cookie']?.join('; ') || '';
    expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=`);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Strict/i);
  });

  it('POST /api/auth/login rejects incorrect password with generic 401 and locks after 5 attempts', async () => {
    const userDoc = makeUserDoc({ failedLoginAttempts: 4 });
    vi.spyOn(User, 'findOne').mockReturnValueOnce(mockQueryResult(userDoc));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: userDoc.email, password: 'WrongPassword!1' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.message).toBe('Invalid email or password.');
    expect(userDoc.failedLoginAttempts).toBe(5);
    expect(userDoc.lockUntil).toBeInstanceOf(Date);
  });

  it('POST /api/auth/login rejects non-existent account with generic 401', async () => {
    vi.spyOn(User, 'findOne').mockReturnValueOnce(mockQueryResult(null));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@samanvay.example', password: TEST_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.message).toBe('Invalid email or password.');
  });

  it('POST /api/auth/login rejects inactive account with 403', async () => {
    const userDoc = makeUserDoc({ isActive: false });
    vi.spyOn(User, 'findOne').mockReturnValueOnce(mockQueryResult(userDoc));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: userDoc.email, password: TEST_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_INACTIVE');
  });

  it('POST /api/auth/login rejects locked account with 403', async () => {
    const userDoc = makeUserDoc({ lockUntil: new Date(Date.now() + 60_000) });
    vi.spyOn(User, 'findOne').mockReturnValueOnce(mockQueryResult(userDoc));

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: userDoc.email, password: TEST_PASSWORD });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('POST /api/auth/register blocks unauthenticated (401) and non-admin (403) callers', async () => {
    const payload = {
      fullName: 'New User',
      email: 'new.user@samanvay.example',
      password: TEST_PASSWORD,
      role: 'gate_staff',
    };

    const unauth = await request(app).post('/api/auth/register').send(payload);
    expect(unauth.status).toBe(401);

    const nonAdmin = makeUserDoc({ role: 'warehouse_staff' });
    const nonAdminToken = signAuthToken(nonAdmin);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(nonAdmin);

    const forbidden = await request(app)
      .post('/api/auth/register')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${nonAdminToken}`)
      .send(payload);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
  });

  it('POST /api/auth/register allows authorized admin to create user with bcrypt hash and rejects duplicates', async () => {
    const adminDoc = makeUserDoc({ role: 'admin', email: 'admin@samanvay.example' });
    const adminToken = signAuthToken(adminDoc);

    vi.spyOn(User, 'findById').mockResolvedValue(adminDoc);
    vi.spyOn(User, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);

    let persistedDoc;
    vi.spyOn(User, 'create').mockImplementationOnce(async (data) => {
      persistedDoc = makeUserDoc({ ...data, _id: new mongoose.Types.ObjectId() });
      return persistedDoc;
    });

    const res = await request(app)
      .post('/api/auth/register')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${adminToken}`)
      .send({
        fullName: 'Rohan Mehta',
        email: 'rohan.mehta@samanvay.example',
        password: TEST_PASSWORD,
        employeeId: 'emp-3001',
        role: 'purchase_manager',
        department: 'procurement',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('rohan.mehta@samanvay.example');
    expect(res.body.data.user.employeeId).toBe('EMP-3001');
    expect(res.body.data.user.role).toBe('purchase_manager');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(persistedDoc.passwordHash).not.toBe(TEST_PASSWORD);
    expect(await bcrypt.compare(TEST_PASSWORD, persistedDoc.passwordHash)).toBe(true);

    // Duplicate email rejected with 409
    vi.spyOn(User, 'findOne').mockResolvedValueOnce(persistedDoc);
    const dupRes = await request(app)
      .post('/api/auth/register')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${adminToken}`)
      .send({
        fullName: 'Rohan Duplicate',
        email: 'rohan.mehta@samanvay.example',
        password: TEST_PASSWORD,
        role: 'gate_staff',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_EMAIL');
  });

  it('GET /api/auth/me (and /api/v1/auth/me) returns authenticated user and rejects expired tokens', async () => {
    const userDoc = makeUserDoc();
    const validToken = signAuthToken(userDoc);
    vi.spyOn(User, 'findById').mockResolvedValue(userDoc);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${validToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(userDoc.email);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const v1Res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${validToken}`);
    expect(v1Res.status).toBe(200);

    const expiredToken = jwt.sign(
      { sub: String(userDoc._id), role: userDoc.role, tv: 0 },
      TEST_JWT_SECRET,
      { expiresIn: -10, issuer: 'samanvay-api', audience: 'samanvay-client' }
    );
    const expRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${expiredToken}`);
    expect(expRes.status).toBe(401);
    expect(expRes.body.code).toBe('TOKEN_EXPIRED');
  });

  it('POST /api/auth/logout clears authentication cookie', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const setCookie = res.headers['set-cookie']?.join('; ') || '';
    expect(setCookie).toContain(`${AUTH_COOKIE_NAME}=;`);
    expect(setCookie).toMatch(/HttpOnly/i);
  });

  it('PATCH /api/auth/change-password validates current password, updates hash, and revokes old tokens', async () => {
    const userDoc = makeUserDoc({ tokenVersion: 0 });
    const oldToken = signAuthToken(userDoc);
    vi.spyOn(User, 'findById').mockImplementation(() => mockQueryResult(userDoc));

    // Wrong current password
    const wrongCurrent = await request(app)
      .patch('/api/auth/change-password')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${oldToken}`)
      .send({ currentPassword: 'Wrong!Password1', newPassword: NEW_PASSWORD });
    expect(wrongCurrent.status).toBe(401);
    expect(wrongCurrent.body.code).toBe('INVALID_CURRENT_PASSWORD');

    // Valid password change
    const changed = await request(app)
      .patch('/api/auth/change-password')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${oldToken}`)
      .send({ currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD });
    expect(changed.status).toBe(200);
    expect(userDoc.tokenVersion).toBe(1);
    expect(await bcrypt.compare(NEW_PASSWORD, userDoc.passwordHash)).toBe(true);

    // Old token must now be rejected due to tokenVersion mismatch
    const staleAttempt = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${oldToken}`);
    expect(staleAttempt.status).toBe(401);
    expect(staleAttempt.body.code).toBe('TOKEN_REVOKED');

    // Newly rotated cookie continues to work
    const newCookie = extractCookieValue(changed.headers['set-cookie'], AUTH_COOKIE_NAME);
    const freshAttempt = await request(app).get('/api/auth/me').set('Cookie', newCookie);
    expect(freshAttempt.status).toBe(200);
  });

  it('rejects missing and invalid login / change-password payloads with 400 VALIDATION_ERROR', async () => {
    const badLogin = await request(app).post('/api/auth/login').send({ email: 'bad' });
    expect(badLogin.status).toBe(400);
    expect(badLogin.body.code).toBe('VALIDATION_ERROR');

    const userDoc = makeUserDoc();
    const token = signAuthToken(userDoc);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(userDoc);

    const weakPwd = await request(app)
      .patch('/api/auth/change-password')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${token}`)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'weak' });
    expect(weakPwd.status).toBe(400);
    expect(weakPwd.body.code).toBe('VALIDATION_ERROR');
  });
});
