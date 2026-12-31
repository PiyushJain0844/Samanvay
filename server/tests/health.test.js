import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import app from '../app.js';

describe('Samanvay API foundation', () => {
  it('GET /api/health returns complete health status envelope without secrets', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Samanvay API is running');
    expect(res.body.data.appName).toBe('Samanvay');
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.environment).toBe('test');
    expect(res.body.data.database).toBe('not_configured');
    expect(res.body.data.databaseReady).toBe(false);
    expect(Number.isNaN(Date.parse(res.body.data.timestamp))).toBe(false);

    // Security headers & request correlation
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');

    // Ensure no secret/internal keys appear
    const serialized = JSON.stringify(res.body).toLowerCase();
    expect(serialized).not.toContain('jwt_secret');
    expect(serialized).not.toContain('mongodb_uri');
    expect(serialized).not.toContain('password');
  });

  it('GET /api/v1/health remains available and matches response contract', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.appName).toBe('Samanvay');
  });

  it('returns standardized 404 error envelope for unknown API routes', async () => {
    const res = await request(app).get('/api/non-existent');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(Array.isArray(res.body.errors)).toBe(true);
    expect(res.body.requestId).toBeTruthy();
  });

  it('returns standardized 400 error envelope for invalid JSON payload', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"invalid": json}');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_JSON');
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  it('rejects disallowed CORS origin with 403', async () => {
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example.com');

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('CORS_FORBIDDEN');
  });

  it('supports starting Express on an ephemeral port and serving /api/health', async () => {
    const server = await new Promise((resolve) => {
      const instance = app.listen(0, () => resolve(instance));
    });

    try {
      const { port } = server.address();
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.data.appName).toBe('Samanvay');
    } finally {
      await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});

describe('express app isolation', () => {
  it('exports an Express application instance', () => {
    expect(typeof app).toBe('function');
    expect(Object.getPrototypeOf(app)).toEqual(Object.getPrototypeOf(express()));
  });
});
