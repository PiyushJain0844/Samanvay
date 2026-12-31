import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { User } from '../models/User.js';
import { USER_ROLE_VALUES, DEPARTMENT_VALUES } from '../config/roles.js';
import { serializeUser, serializeUsers } from '../utils/userSerializer.js';
import { requestIdMiddleware, errorHandler } from '../middleware/errorHandler.js';

const FAKE_HASH = '$2b$12$exampleHashValueForUnitTestsOnly012345678901234567890';

function makeValidUser(overrides = {}) {
  return {
    fullName: 'Aarav Kulkarni',
    email: 'aarav.kulkarni@samanvay.example',
    passwordHash: FAKE_HASH,
    employeeId: 'EMP-1001',
    phoneNumber: '+91 98765 43210',
    role: 'warehouse_staff',
    department: 'warehouse',
    ...overrides,
  };
}

describe('User Mongoose model', () => {
  it('accepts valid user data for all six controlled roles and normalizes fields', () => {
    expect(USER_ROLE_VALUES).toEqual([
      'admin',
      'purchase_manager',
      'gate_staff',
      'warehouse_staff',
      'production_manager',
      'plant_manager',
    ]);

    for (const role of USER_ROLE_VALUES) {
      const user = new User(
        makeValidUser({
          role,
          email: '  Aarav.Kulkarni@Samanvay.EXAMPLE  ',
          employeeId: '  emp-1001  ',
        })
      );

      expect(user.validateSync()).toBeUndefined();
      expect(user.email).toBe('aarav.kulkarni@samanvay.example');
      expect(user.employeeId).toBe('EMP-1001');
      expect(user.isActive).toBe(true);
      expect(user.lastLoginAt).toBeNull();
    }
  });

  it('rejects invalid email formats', () => {
    const user = new User(makeValidUser({ email: 'not-a-valid-email' }));
    const err = user.validateSync();
    expect(err?.errors?.email).toBeDefined();
  });

  it('rejects missing required fields and never defaults role to admin', () => {
    const user = new User({});
    const err = user.validateSync();

    expect(err?.errors?.fullName).toBeDefined();
    expect(err?.errors?.email).toBeDefined();
    expect(err?.errors?.passwordHash).toBeDefined();
    expect(err?.errors?.role).toBeDefined();
    expect(user.role).toBeUndefined();
  });

  it('rejects short/plaintext-like passwordHash values', () => {
    const user = new User(makeValidUser({ passwordHash: 'plain123' }));
    const err = user.validateSync();
    expect(err?.errors?.passwordHash).toBeDefined();
  });

  it('rejects invalid role and department values', () => {
    const user = new User(
      makeValidUser({ role: 'super_admin', department: 'unsupported_dept' })
    );
    const err = user.validateSync();

    expect(err?.errors?.role).toBeDefined();
    expect(err?.errors?.department).toBeDefined();
    expect(DEPARTMENT_VALUES).toContain('warehouse');
  });

  it('validates phoneNumber and employeeId formats when supplied', () => {
    const invalid = new User(makeValidUser({ phoneNumber: 'abc123', employeeId: 'bad id!' }));
    const err = invalid.validateSync();
    expect(err?.errors?.phoneNumber).toBeDefined();
    expect(err?.errors?.employeeId).toBeDefined();

    const optionalOmitted = new User(makeValidUser({ phoneNumber: '', employeeId: '' }));
    expect(optionalOmitted.validateSync()).toBeUndefined();
    expect(optionalOmitted.employeeId).toBeUndefined();
    expect(optionalOmitted.phoneNumber).toBeUndefined();
  });

  it('excludes passwordHash and internal auth fields from queries and serialization', () => {
    expect(User.schema.path('passwordHash').options.select).toBe(false);
    expect(User.schema.path('failedLoginAttempts').options.select).toBe(false);
    expect(User.schema.path('lockUntil').options.select).toBe(false);

    const user = new User(makeValidUser({ failedLoginAttempts: 3 }));
    const jsonOutput = JSON.parse(JSON.stringify(user));
    const safeOutput = user.toSafeObject();
    const listOutput = serializeUsers([user]);

    for (const payload of [jsonOutput, safeOutput, listOutput[0], serializeUser(user)]) {
      expect(payload).not.toHaveProperty('passwordHash');
      expect(payload).not.toHaveProperty('failedLoginAttempts');
      expect(payload).not.toHaveProperty('lockUntil');
      expect(payload).not.toHaveProperty('__v');
      expect(payload.email).toBe('aarav.kulkarni@samanvay.example');
      expect(payload.role).toBe('warehouse_staff');
      expect(payload.isActive).toBe(true);
    }
  });

  it('configures timestamps, collection name, and unique email / sparse employeeId indexes', () => {
    expect(User.collection.collectionName).toBe('users');
    expect(User.schema.options.timestamps).toBe(true);

    const indexes = User.schema.indexes();
    const emailIdx = indexes.find(([fields]) => fields.email === 1);
    const employeeIdx = indexes.find(([fields]) => fields.employeeId === 1);
    const roleIdx = indexes.find(([fields]) => fields.role === 1 && fields.isActive === 1);

    expect(emailIdx?.[1]?.unique).toBe(true);
    expect(employeeIdx?.[1]?.unique).toBe(true);
    expect(employeeIdx?.[1]?.sparse).toBe(true);
    expect(roleIdx).toBeDefined();
  });

  it('maps duplicate email E11000 database errors to 409 CONFLICT without leaking email', async () => {
    const testApp = express();
    testApp.use(requestIdMiddleware);
    testApp.post('/users', (_req, _res, next) => {
      const dupErr = new Error('E11000 duplicate key error collection: samanvay.users');
      dupErr.code = 11000;
      dupErr.keyPattern = { email: 1 };
      dupErr.keyValue = { email: 'aarav.kulkarni@samanvay.example' };
      next(dupErr);
    });
    testApp.use(errorHandler);

    const res = await request(testApp).post('/users');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(res.body.errors[0].field).toBe('email');
    expect(JSON.stringify(res.body)).not.toContain('aarav.kulkarni@samanvay.example');
  });
});
