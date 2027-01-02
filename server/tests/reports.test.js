import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { REPORT_DEFINITIONS } from '../services/reportService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'reports-export-test-secret-key-32-chars';

function makeAuthUser(role) {
  return {
    _id: new mongoose.Types.ObjectId(),
    id: String(new mongoose.Types.ObjectId()),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function mockFindChain(items) {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('Reports & Export Management APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('registers all 12 required report categories without sensitive fields', () => {
    const expected = [
      'suppliers',
      'materials',
      'purchase-orders',
      'dispatches',
      'gate-arrivals',
      'goods-receipts',
      'quality-inspections',
      'inventory',
      'stock-transactions',
      'production',
      'production-readiness',
      'shortages',
    ];
    for (const key of expected) {
      expect(REPORT_DEFINITIONS[key]).toBeDefined();
      const select = REPORT_DEFINITIONS[key].select || '';
      expect(select).not.toMatch(/passwordHash|tokenVersion|jwt|secret/i);
    }
  });

  it('enforces RBAC (401/403), invalid format (400), and unknown category (404)', async () => {
    expect((await request(app).get('/api/reports/suppliers')).status).toBe(401);

    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(gate);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`;

    expect((await request(app).get('/api/reports/purchase-orders').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).get('/api/reports/unknown-cat').set('Cookie', cookie)).status).toBe(404);
    expect((await request(app).get('/api/reports/gate-arrivals/export?format=docx').set('Cookie', cookie)).status).toBe(400);
  });

  it('applies date/status filters and excludes sensitive fields in JSON preview', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(admin);
    let capturedFilter;
    vi.spyOn(PurchaseOrder, 'find').mockImplementationOnce((filter) => {
      capturedFilter = filter;
      return mockFindChain([
        {
          poNumber: 'PO-2026-0001',
          supplierNameSnapshot: 'Bharat Steel',
          orderDate: new Date('2026-03-05T00:00:00.000Z'),
          expectedDeliveryDate: new Date('2026-03-15T00:00:00.000Z'),
          totalAmount: 12500.5,
          status: 'approved',
          passwordHash: 'SHOULD_NOT_LEAK',
        },
      ]);
    });
    vi.spyOn(PurchaseOrder, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get('/api/reports/purchase-orders?status=approved&fromDate=2026-03-01&toDate=2026-03-31')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`);

    expect(res.status).toBe(200);
    expect(capturedFilter.status).toBe('approved');
    expect(capturedFilter.orderDate.$gte).toBeInstanceOf(Date);
    expect(res.body.data.rows[0].poNumber).toBe('PO-2026-0001');
    expect(res.body.data.rows[0].passwordHash).toBeUndefined();
    expect(res.body.data.summary.totalValue).toBe(12500.5);
  });

  it('exports valid CSV (with formula neutralization), Excel (.xlsx), and PDF buffers including empty datasets', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(admin);

    const sampleSuppliers = [
      {
        supplierCode: 'SUP-001',
        companyName: '=HYPERLINK("evil")',
        contactPerson: 'Raj',
        email: 'raj@example.com',
        phoneNumber: '9876543210',
        city: 'Pune',
        status: 'active',
        createdAt: new Date('2026-03-01T00:00:00.000Z'),
      },
    ];

    // CSV
    vi.spyOn(Supplier, 'find').mockReturnValueOnce(mockFindChain(sampleSuppliers));
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(1);
    const csvRes = await request(app)
      .get('/api/reports/suppliers/export?format=csv')
      .set('Cookie', cookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toMatch(/text\/csv/);
    expect(csvRes.headers['content-disposition']).toMatch(/samanvay_suppliers_.*\.csv/);
    // Formula injection neutralized with leading apostrophe
    expect(csvRes.text).toContain("'=HYPERLINK");

    // Excel (.xlsx -> ZIP PK magic header 0x50 0x4b)
    vi.spyOn(Supplier, 'find').mockReturnValueOnce(mockFindChain(sampleSuppliers));
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(1);
    const xlsxRes = await request(app)
      .get('/api/reports/suppliers/export?format=xlsx')
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .set('Cookie', cookie);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toMatch(/spreadsheetml\.sheet/);
    expect(xlsxRes.body.subarray(0, 2).toString('ascii')).toBe('PK');

    // PDF (%PDF- header) with empty dataset
    vi.spyOn(Supplier, 'find').mockReturnValueOnce(mockFindChain([]));
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(0);
    const pdfRes = await request(app)
      .get('/api/reports/suppliers/export?format=pdf')
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .set('Cookie', cookie);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdfRes.body.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
