import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { assertSupplierActiveForPurchaseOrder } from '../services/supplierService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'supplier-test-jwt-secret-key-at-least-32-chars';

function makeAuthUser(role) {
  return {
    _id: new mongoose.Types.ObjectId(),
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function makeSupplierDoc(overrides = {}) {
  const _id = overrides._id || new mongoose.Types.ObjectId();
  const doc = {
    _id,
    supplierCode: 'SUP-101',
    companyName: 'Bharat Steel Works',
    contactPerson: 'Rajesh Sharma',
    email: 'sales@bharatsteel.example',
    phoneNumber: '+91 9876543210',
    alternatePhone: undefined,
    address: 'Plot 12, MIDC',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    country: 'India',
    taxIdentificationNumber: '27ABCDE1234F1Z5',
    paymentTerms: 'Net 30',
    supplierCategory: 'raw_material',
    materialCategories: ['Steel Rods'],
    status: 'active',
    notes: 'Preferred vendor',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    createdAt: new Date('2026-01-10T00:00:00.000Z'),
    updatedAt: new Date('2026-01-10T00:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
  return doc;
}

const VALID_PAYLOAD = {
  supplierCode: 'sup-202',
  companyName: 'Apex Fasteners Pvt. Ltd.',
  contactPerson: 'Anita Rao',
  email: 'SALES@ApexFasteners.EXAMPLE',
  phoneNumber: '+91 9822011223',
  city: 'Ahmedabad',
  state: 'Gujarat',
  taxIdentificationNumber: '24aabca1234b1z2',
  paymentTerms: 'Net 45',
  supplierCategory: 'components',
  materialCategories: ['Bolts', 'Nuts'],
};

describe('Supplier Mongoose model & indexes', () => {
  it('validates schema fields and defines unique indexes', () => {
    const valid = new Supplier(makeSupplierDoc());
    expect(valid.validateSync()).toBeUndefined();

    const invalid = new Supplier(
      makeSupplierDoc({
        supplierCode: 'bad code!',
        email: 'invalid-email',
        phoneNumber: '123',
        supplierCategory: 'unknown',
      })
    );
    const err = invalid.validateSync();
    expect(err?.errors?.supplierCode).toBeDefined();
    expect(err?.errors?.email).toBeDefined();
    expect(err?.errors?.phoneNumber).toBeDefined();
    expect(err?.errors?.supplierCategory).toBeDefined();

    const indexes = Supplier.schema.indexes();
    const codeIdx = indexes.find(([fields]) => fields.supplierCode === 1);
    const taxIdx = indexes.find(([fields]) => fields.taxIdentificationNumber === 1);
    expect(codeIdx?.[1]?.unique).toBe(true);
    expect(taxIdx?.[1]?.unique).toBe(true);
    expect(taxIdx?.[1]?.sparse).toBe(true);
  });
});

describe('Supplier APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('POST /api/suppliers rejects unauthenticated (401) and unauthorized roles (403)', async () => {
    const unauth = await request(app).post('/api/suppliers').send(VALID_PAYLOAD);
    expect(unauth.status).toBe(401);

    for (const role of [
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/suppliers')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(VALID_PAYLOAD);
      expect(res.status).toBe(403);
    }
  });

  it('POST /api/suppliers allows purchase_manager & admin and normalizes fields', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    vi.spyOn(Supplier, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'create').mockImplementationOnce(async (data) =>
      makeSupplierDoc({ ...data, _id: new mongoose.Types.ObjectId() })
    );

    const res = await request(app)
      .post('/api/suppliers')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send(VALID_PAYLOAD);

    expect(res.status).toBe(201);
    expect(res.body.data.supplier.supplierCode).toBe('SUP-202');
    expect(res.body.data.supplier.email).toBe('sales@apexfasteners.example');
    expect(res.body.data.supplier.taxIdentificationNumber).toBe('24AABCA1234B1Z2');
    expect(res.body.data.supplier.status).toBe('active');
  });

  it('POST /api/suppliers rejects duplicate supplier code (409) and invalid data (400)', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);

    vi.spyOn(Supplier, 'findOne').mockResolvedValueOnce(makeSupplierDoc({ supplierCode: 'SUP-202' }));
    const dupRes = await request(app)
      .post('/api/suppliers')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`)
      .send(VALID_PAYLOAD);
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_SUPPLIER_CODE');

    const badRes = await request(app)
      .post('/api/suppliers')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`)
      .send({ supplierCode: 'x', email: 'not-email' });
    expect(badRes.status).toBe(400);
    expect(badRes.body.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/suppliers supports search, filtering, sorting, pagination & masks commercial fields for gate_staff', async () => {
    const doc = makeSupplierDoc();
    const chain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([doc]),
    };

    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    const findSpy = vi.spyOn(Supplier, 'find').mockReturnValueOnce(chain);
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(21);

    const res = await request(app)
      .get('/api/suppliers?page=2&limit=10&search=bharat&status=active&supplierCategory=raw_material&sortBy=companyName&sortOrder=asc')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'active', supplierCategory: 'raw_material' })
    );
    expect(chain.sort).toHaveBeenCalledWith({ companyName: 1 });
    expect(chain.skip).toHaveBeenCalledWith(10);
    expect(chain.limit).toHaveBeenCalledWith(10);
    expect(res.body.meta.pagination).toEqual({ page: 2, limit: 10, total: 21, totalPages: 3 });
    expect(res.body.data.suppliers[0].paymentTerms).toBe('Net 30');

    // gate_staff sees operational fields without commercial tax/payment terms
    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    vi.spyOn(Supplier, 'find').mockReturnValueOnce({
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([doc]),
    });
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(1);

    const gateRes = await request(app)
      .get('/api/suppliers')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`);
    expect(gateRes.status).toBe(200);
    expect(gateRes.body.data.suppliers[0]).not.toHaveProperty('paymentTerms');
    expect(gateRes.body.data.suppliers[0]).not.toHaveProperty('taxIdentificationNumber');
  });

  it('GET /api/suppliers/:id returns supplier, 404 when missing, and 400 for invalid ObjectId', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const doc = makeSupplierDoc();

    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(doc);
    const okRes = await request(app)
      .get(`/api/suppliers/${doc._id}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.supplier.companyName).toBe('Bharat Steel Works');

    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(null);
    const missRes = await request(app)
      .get(`/api/suppliers/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`);
    expect(missRes.status).toBe(404);

    const badIdRes = await request(app)
      .get('/api/suppliers/invalid-id')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`);
    expect(badIdRes.status).toBe(400);
  });

  it('PATCH /api/suppliers/:id updates details and PATCH /:id/status toggles active/inactive without delete route', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(pm);
    const doc = makeSupplierDoc();

    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(doc);
    const updateRes = await request(app)
      .patch(`/api/suppliers/${doc._id}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ companyName: 'Bharat Steel Updated', city: 'Mumbai' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.supplier.companyName).toBe('Bharat Steel Updated');
    expect(doc.save).toHaveBeenCalledTimes(1);

    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(doc);
    const deactivateRes = await request(app)
      .patch(`/api/suppliers/${doc._id}/status`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ status: 'inactive' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.supplier.status).toBe('inactive');

    // No permanent delete endpoint exposed
    const delRes = await request(app)
      .delete(`/api/suppliers/${doc._id}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);
    expect(delRes.status).toBe(404);
  });

  it('assertSupplierActiveForPurchaseOrder rejects inactive suppliers', async () => {
    const inactiveDoc = makeSupplierDoc({ status: 'inactive' });
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(inactiveDoc);
    await expect(assertSupplierActiveForPurchaseOrder(String(inactiveDoc._id))).rejects.toThrow(
      /Inactive suppliers cannot be selected/
    );

    const activeDoc = makeSupplierDoc({ status: 'active' });
    vi.spyOn(Supplier, 'findById').mockResolvedValueOnce(activeDoc);
    await expect(assertSupplierActiveForPurchaseOrder(String(activeDoc._id))).resolves.toBe(
      activeDoc
    );
  });
});
