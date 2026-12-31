import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { describe, it, expect } from 'vitest';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requestIdMiddleware, errorHandler } from '../middleware/errorHandler.js';

function buildTestApp() {
  const testApp = express();
  testApp.use(requestIdMiddleware);

  testApp.get('/unauthorized', (_req, _res, next) => next(AppError.unauthorized()));
  testApp.get('/forbidden', (_req, _res, next) => next(AppError.forbidden()));
  testApp.get('/not-found', (_req, _res, next) => next(AppError.notFound('Material not found')));
  testApp.get('/zod-error', () => {
    z.object({ email: z.string().email() }).parse({ email: 'not-an-email' });
  });
  testApp.get('/cast-error', (_req, _res, next) => {
    const err = new Error('Cast failed');
    err.name = 'CastError';
    err.path = '_id';
    next(err);
  });
  testApp.get('/duplicate-key', (_req, _res, next) => {
    const err = new Error('E11000 duplicate key error');
    err.code = 11000;
    err.keyPattern = { email: 1 };
    err.keyValue = { email: 'secret@example.com' };
    next(err);
  });
  testApp.get('/jwt-expired', (_req, _res, next) => {
    const err = new Error('jwt expired');
    err.name = 'TokenExpiredError';
    next(err);
  });
  testApp.get(
    '/unexpected',
    asyncHandler(async () => {
      throw new Error('Sensitive DB password leak simulation');
    })
  );

  testApp.use(errorHandler);
  return testApp;
}

describe('Centralized errorHandler', () => {
  const testApp = buildTestApp();

  it('handles 401 unauthorized AppError', async () => {
    const res = await request(testApp).get('/unauthorized');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, code: 'AUTH_REQUIRED', errors: [] });
  });

  it('handles 403 forbidden AppError', async () => {
    const res = await request(testApp).get('/forbidden');
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ success: false, code: 'FORBIDDEN', errors: [] });
  });

  it('handles 404 not found AppError', async () => {
    const res = await request(testApp).get('/not-found');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      code: 'NOT_FOUND',
      message: 'Material not found',
    });
  });

  it('handles ZodError with field-level errors array', async () => {
    const res = await request(testApp).get('/zod-error');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.errors[0].field).toBe('email');
  });

  it('handles Mongoose CastError as 400 INVALID_ID', async () => {
    const res = await request(testApp).get('/cast-error');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('handles Mongo duplicate key error (11000) without leaking raw value', async () => {
    const res = await request(testApp).get('/duplicate-key');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(JSON.stringify(res.body)).not.toContain('secret@example.com');
  });

  it('handles TokenExpiredError as 401 TOKEN_EXPIRED', async () => {
    const res = await request(testApp).get('/jwt-expired');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('hides internal message and stack trace on unexpected 500 errors', async () => {
    const res = await request(testApp).get('/unexpected');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_ERROR');
    expect(res.body.stack).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('password');
  });
});
