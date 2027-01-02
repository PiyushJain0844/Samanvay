import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Setting } from '../models/Setting.js';
import { AuditLog } from '../models/AuditLog.js';
import { DEFAULT_SETTINGS } from '../services/settingService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'settings-config-test-secret-key-32-chars';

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

describe('Application Settings & Configuration Management APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('returns sensible defaults without exposing secrets when no DB setting exists yet', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    vi.spyOn(Setting, 'findOne').mockResolvedValueOnce(null);

    const res = await request(app)
      .get('/api/settings')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`]);

    expect(res.status).toBe(200);
    expect(res.body.data.settings.organisation.organisationName).toBe(
      DEFAULT_SETTINGS.organisation.organisationName
    );
    expect(res.body.data.settings.operational.defaultWarehouse).toBe('MAIN');
    expect(res.body.data.settings.application.dateFormat).toBe('DD/MM/YYYY');

    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('JWT_SECRET');
    expect(serialized).not.toContain('MONGODB_URI');
    expect(serialized).not.toContain(TEST_SECRET);
  });

  it('allows Plant Manager to view settings (200) but blocks modifying global settings (403)', async () => {
    const plantMgr = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(plantMgr)}`;

    vi.spyOn(User, 'findById').mockResolvedValueOnce(plantMgr);
    vi.spyOn(Setting, 'findOne').mockResolvedValueOnce(null);
    const getRes = await request(app).get('/api/settings').set('Cookie', cookie);
    expect(getRes.status).toBe(200);

    vi.spyOn(User, 'findById').mockResolvedValueOnce(plantMgr);
    const patchRes = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({ application: { defaultPaginationSize: 25 } });
    expect(patchRes.status).toBe(403);
  });

  it('blocks unauthorized roles from viewing or updating settings (401/403)', async () => {
    expect((await request(app).get('/api/settings')).status).toBe(401);

    for (const deniedRole of [
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
    ]) {
      const user = makeAuthUser(deniedRole);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .get('/api/settings')
        .set('Cookie', [`${AUTH_COOKIE_NAME}=${signAuthToken(user)}`]);
      expect(res.status).toBe(403);
    }
  });

  it('rejects unsupported configuration values, empty unit list, and unknown/secret fields (400)', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(admin);

    const invalidUnits = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({ operational: { supportedMaterialUnits: [] } });
    expect(invalidUnits.status).toBe(400);

    const invalidUnitCode = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({ operational: { supportedMaterialUnits: ['TONNE_UNSUPPORTED'] } });
    expect(invalidUnitCode.status).toBe(400);

    const invalidSecretField = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({ jwtSecret: 'should-fail' });
    expect(invalidSecretField.status).toBe(400);

    const invalidDateFmt = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({ application: { dateFormat: 'INVALID_FMT' } });
    expect(invalidDateFmt.status).toBe(400);
  });

  it('updates global settings by Admin and writes SETTINGS_UPDATED audit log with before/after values', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);

    const settingDoc = {
      _id: new mongoose.Types.ObjectId(),
      key: 'global',
      organisation: { ...DEFAULT_SETTINGS.organisation },
      operational: {
        ...DEFAULT_SETTINGS.operational,
        supportedMaterialUnits: [...DEFAULT_SETTINGS.operational.supportedMaterialUnits],
        purchaseOrderNumbering: { ...DEFAULT_SETTINGS.operational.purchaseOrderNumbering },
        goodsReceiptNumbering: { ...DEFAULT_SETTINGS.operational.goodsReceiptNumbering },
      },
      notifications: {
        ...DEFAULT_SETTINGS.notifications,
        enabledCategories: [...DEFAULT_SETTINGS.notifications.enabledCategories],
      },
      application: { ...DEFAULT_SETTINGS.application },
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(Setting, 'findOne').mockResolvedValueOnce(settingDoc);
    const auditSpy = vi.spyOn(AuditLog, 'create').mockResolvedValueOnce({});

    const res = await request(app)
      .patch('/api/settings')
      .set('Cookie', cookie)
      .send({
        organisation: { plantName: 'Pune Precision Unit II' },
        operational: { defaultWarehouse: 'WH-NORTH' },
        application: { defaultPaginationSize: 50, timeZone: 'UTC' },
      });

    expect(res.status).toBe(200);
    expect(settingDoc.save).toHaveBeenCalledTimes(1);
    expect(res.body.data.settings.organisation.plantName).toBe('Pune Precision Unit II');
    expect(res.body.data.settings.operational.defaultWarehouse).toBe('WH-NORTH');
    expect(res.body.data.settings.application.defaultPaginationSize).toBe(50);

    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        module: 'settings',
        action: 'SETTINGS_UPDATED',
        entityReference: 'global',
        previousValues: expect.objectContaining({
          organisation: expect.objectContaining({ plantName: DEFAULT_SETTINGS.organisation.plantName }),
          operational: expect.objectContaining({ defaultWarehouse: 'MAIN' }),
        }),
        newValues: expect.objectContaining({
          organisation: { plantName: 'Pune Precision Unit II' },
          operational: { defaultWarehouse: 'WH-NORTH' },
        }),
      })
    );
  });
});
