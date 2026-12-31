import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { UNIT_CODES } from '../config/units.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { assertMaterialActiveForPurchaseOrder } from '../services/materialService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'material-test-jwt-secret-key-at-least-32-chars';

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

function makeMaterialDoc(overrides = {}) {
  const _id = overrides._id || new mongoose.Types.ObjectId();
  return {
    _id,
    materialCode: 'RM-STEEL-12',
    materialName: 'Mild Steel Rod 12mm',
    description: 'Structural reinforcement rod',
    category: 'raw_material',
    subCategory: 'Steel',
    unitOfMeasurement: 'KG',
    specifications: [{ key: 'Grade', value: 'Fe500D' }],
    minimumStockLevel: 100,
    reorderLevel: 250,
    standardUnitPrice: 68.5,
    preferredSupplier: {
      _id: new mongoose.Types.ObjectId(),
      supplierCode: 'SUP-001',
      companyName: 'Bharat Steel Works',
      status: 'active',
    },
    alternativeSuppliers: [],
    status: 'active',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    createdAt: new Date('2026-01-12T00:00:00.000Z'),
    updatedAt: new Date('2026-01-12T00:00:00.000Z'),
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeFindChain(result) {
  return {
    populate: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
}

describe('Material Mongoose model & units', () => {
  it('supports all 12 controlled units and enforces uniqueness & non-negative thresholds', () => {
    expect(UNIT_CODES).toEqual([
      'PCS',
      'KG',
      'G',
      'LTR',
      'ML',
      'MTR',
      'SQM',
      'CUM',
      'BOX',
      'SET',
      'ROLL',
      'PACK',
    ]);

    const valid = new Material(
      makeMaterialDoc({ preferredSupplier: new mongoose.Types.ObjectId() })
    );
    expect(valid.validateSync()).toBeUndefined();

    // Ensure stock quantity is not part of the schema
    expect(Material.schema.path('currentStock')).toBeUndefined();
    expect(Material.schema.path('onHandQty')).toBeUndefined();
    expect(Material.schema.path('availableQty')).toBeUndefined();

    const invalid = new Material(
      makeMaterialDoc({
        unitOfMeasurement: 'GALLON',
        minimumStockLevel: -5,
        reorderLevel: -10,
        preferredSupplier: null,
      })
    );
    const err = invalid.validateSync();
    expect(err?.errors?.unitOfMeasurement).toBeDefined();
    expect(err?.errors?.minimumStockLevel).toBeDefined();
    expect(err?.errors?.reorderLevel).toBeDefined();

    const indexes = Material.schema.indexes();
    expect(indexes.find(([fields]) => fields.materialCode === 1)?.[1]?.unique).toBe(true);
  });
});

describe('Material APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('POST /api/materials blocks unauthenticated (401) and unauthorized roles (403)', async () => {
    const payload = {
      materialCode: 'RM-ALU-01',
      materialName: 'Aluminium Sheet',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
    };

    expect((await request(app).post('/api/materials').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.GATE_STAFF,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PRODUCTION_MANAGER,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/materials')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('POST /api/materials creates material with validated supplier ref and rejects stock quantity injection', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const supplierId = new mongoose.Types.ObjectId().toString();
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // Reject unknown field like currentStock
    const stockInjected = await request(app)
      .post('/api/materials')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({
        materialCode: 'RM-ALU-01',
        materialName: 'Aluminium Sheet',
        category: 'raw_material',
        unitOfMeasurement: 'KG',
        currentStock: 500,
      });
    expect(stockInjected.status).toBe(400);

    // Valid creation
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(1);
    vi.spyOn(Material, 'create').mockImplementationOnce(async (data) =>
      makeMaterialDoc({ ...data, _id: new mongoose.Types.ObjectId() })
    );

    const okRes = await request(app)
      .post('/api/materials')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({
        materialCode: 'rm-alu-01',
        materialName: 'Aluminium Sheet',
        category: 'raw_material',
        unitOfMeasurement: 'kg',
        minimumStockLevel: 50,
        reorderLevel: 120,
        preferredSupplier: supplierId,
        alternativeSuppliers: [supplierId],
        specifications: [{ key: 'Thickness', value: '2mm' }],
      });

    expect(okRes.status).toBe(201);
    expect(okRes.body.data.material.materialCode).toBe('RM-ALU-01');
    expect(okRes.body.data.material.unitOfMeasurement).toBe('KG');
    expect(okRes.body.data.material.alternativeSuppliers).toHaveLength(0);
  });

  it('rejects duplicate material code (409), invalid unit (400), negative threshold (400), min > reorder (400), and missing supplier ref (400)', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;

    // Duplicate material code
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
    const dupRes = await request(app).post('/api/materials').set('Cookie', cookie).send({
      materialCode: 'RM-STEEL-12',
      materialName: 'Duplicate Steel',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_MATERIAL_CODE');

    // Invalid unit & negative thresholds
    const invalidRes = await request(app).post('/api/materials').set('Cookie', cookie).send({
      materialCode: 'RM-BAD-01',
      materialName: 'Bad Unit',
      category: 'raw_material',
      unitOfMeasurement: 'LITRE_INVALID',
      minimumStockLevel: -1,
    });
    expect(invalidRes.status).toBe(400);

    // minStock > reorder
    const thresholdRes = await request(app).post('/api/materials').set('Cookie', cookie).send({
      materialCode: 'RM-BAD-02',
      materialName: 'Bad Threshold',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
      minimumStockLevel: 100,
      reorderLevel: 50,
    });
    expect(thresholdRes.status).toBe(400);

    // Missing supplier reference
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Supplier, 'countDocuments').mockResolvedValueOnce(0);
    const missingSupRes = await request(app).post('/api/materials').set('Cookie', cookie).send({
      materialCode: 'RM-SUP-01',
      materialName: 'Missing Supplier Material',
      category: 'raw_material',
      unitOfMeasurement: 'PCS',
      preferredSupplier: new mongoose.Types.ObjectId().toString(),
    });
    expect(missingSupRes.status).toBe(400);
    expect(missingSupRes.body.code).toBe('INVALID_SUPPLIER_REFERENCE');
  });

  it('GET /api/materials supports search/filtering/sorting/pagination and masks pricing for warehouse_staff', async () => {
    const doc = makeMaterialDoc();
    const chain = makeFindChain([doc]);
    const supplierId = new mongoose.Types.ObjectId().toString();

    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(Material, 'find').mockReturnValueOnce(chain);
    vi.spyOn(Material, 'countDocuments').mockResolvedValueOnce(15);

    const res = await request(app)
      .get(`/api/materials?page=1&limit=10&search=steel&category=raw_material&status=active&supplierId=${supplierId}&sortBy=materialName&sortOrder=asc`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);

    expect(res.status).toBe(200);
    expect(res.body.meta.pagination).toEqual({ page: 1, limit: 10, total: 15, totalPages: 2 });
    expect(res.body.data.materials[0].standardUnitPrice).toBe(68.5);
    expect(chain.sort).toHaveBeenCalledWith({ materialName: 1 });

    // warehouse_staff cannot see standardUnitPrice
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(wh);
    vi.spyOn(Material, 'find').mockReturnValueOnce(makeFindChain([doc]));
    vi.spyOn(Material, 'countDocuments').mockResolvedValueOnce(1);

    const whRes = await request(app)
      .get('/api/materials')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`);
    expect(whRes.status).toBe(200);
    expect(whRes.body.data.materials[0]).not.toHaveProperty('standardUnitPrice');
  });

  it('PATCH /api/materials/:id updates details, PATCH /:id/status toggles status, and blocks inactive material PO guard', async () => {
    const admin = makeAuthUser(USER_ROLES.ADMIN);
    vi.spyOn(User, 'findById').mockResolvedValue(admin);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(admin)}`;
    const doc = makeMaterialDoc({ preferredSupplier: null });

    vi.spyOn(Material, 'findById').mockResolvedValueOnce(doc);
    const updRes = await request(app)
      .patch(`/api/materials/${doc._id}`)
      .set('Cookie', cookie)
      .send({ materialName: 'Mild Steel Rod 12mm Updated', reorderLevel: 300 });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.material.materialName).toBe('Mild Steel Rod 12mm Updated');

    vi.spyOn(Material, 'findById').mockResolvedValueOnce(doc);
    const statusRes = await request(app)
      .patch(`/api/materials/${doc._id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'inactive' });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.material.status).toBe('inactive');

    // No DELETE endpoint exposed
    expect(
      (await request(app).delete(`/api/materials/${doc._id}`).set('Cookie', cookie)).status
    ).toBe(404);

    // PO guard rejects inactive material
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(doc);
    await expect(assertMaterialActiveForPurchaseOrder(String(doc._id))).rejects.toThrow(
      /Inactive materials cannot be added/
    );
  });
});
