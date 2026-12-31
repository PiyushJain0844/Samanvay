import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Material } from '../models/Material.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'production-requirements-test-secret-32c';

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

function makeMaterialDoc(overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    materialCode: 'MAT-STL-001',
    materialName: 'MS Steel Rod 12mm',
    unitOfMeasurement: 'KG',
    status: 'active',
    ...overrides,
  };
}

function makeReqDoc(mat, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    requirementNumber: 'PR-2026-0001',
    productionOrderNumber: 'PRO-2026-0001',
    productName: 'Industrial Gearbox Housing',
    productionLine: 'Line A',
    plannedStartDate: new Date('2026-03-15T00:00:00.000Z'),
    plannedEndDate: new Date('2026-03-20T00:00:00.000Z'),
    plannedProductionQuantity: 25,
    status: 'draft',
    priority: 'high',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    assignedManager: new mongoose.Types.ObjectId(),
    materialRequirements: [
      {
        material: mat._id,
        materialCodeSnapshot: mat.materialCode,
        materialNameSnapshot: mat.materialName,
        requiredQuantity: 100,
        unitOfMeasurement: mat.unitOfMeasurement,
        reservedQuantity: 0,
        consumedQuantity: 0,
        shortageQuantity: 0,
        remarks: '',
      },
    ],
    notes: '',
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('ProductionRequirement inventory isolation', () => {
  it('never writes to Inventory or StockTransaction inside productionRequirementService', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'services/productionRequirementService.js'),
      'utf8'
    );
    expect(src).not.toMatch(/Inventory|StockTransaction|applyStockMovement/i);
  });
});

describe('Production Requirements APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('enforces RBAC (401/403) on create and approve', async () => {
    const mat = makeMaterialDoc();
    const payload = {
      requirementNumber: 'PR-2026-0001',
      productionOrderNumber: 'PRO-2026-0001',
      productName: 'Valve Body',
      plannedStartDate: '2026-03-15',
      plannedEndDate: '2026-03-18',
      plannedProductionQuantity: 10,
      materialRequirements: [{ material: String(mat._id), requiredQuantity: 50 }],
    };

    expect((await request(app).post('/api/production-requirements').send(payload)).status).toBe(401);

    for (const role of [USER_ROLES.GATE_STAFF, USER_ROLES.WAREHOUSE_STAFF, USER_ROLES.PURCHASE_MANAGER, USER_ROLES.PLANT_MANAGER]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      expect(
        (
          await request(app)
            .post('/api/production-requirements')
            .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
            .send(payload)
        ).status
      ).toBe(403);
    }

    // Production manager cannot approve their own / submitted requirements (only admin / plant_manager)
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    expect(
      (
        await request(app)
          .post(`/api/production-requirements/${new mongoose.Types.ObjectId()}/approve`)
          .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
          .send({})
      ).status
    ).toBe(403);
  });

  it('validates dates, duplicate materials, inactive material (422), and duplicate requirement number (409)', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const mat = makeMaterialDoc();
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // End date before start date -> 400
    const badDates = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', cookie)
      .send({
        requirementNumber: 'PR-2026-0001',
        productionOrderNumber: 'PRO-2026-0001',
        productName: 'Shaft',
        plannedStartDate: '2026-03-20',
        plannedEndDate: '2026-03-10',
        plannedProductionQuantity: 5,
        materialRequirements: [{ material: String(mat._id), requiredQuantity: 10 }],
      });
    expect(badDates.status).toBe(400);

    // Duplicate material rows -> 400
    const dupMat = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', cookie)
      .send({
        requirementNumber: 'PR-2026-0001',
        productionOrderNumber: 'PRO-2026-0001',
        productName: 'Shaft',
        plannedStartDate: '2026-03-10',
        plannedEndDate: '2026-03-20',
        plannedProductionQuantity: 5,
        materialRequirements: [
          { material: String(mat._id), requiredQuantity: 10 },
          { material: String(mat._id), requiredQuantity: 5 },
        ],
      });
    expect(dupMat.status).toBe(400);

    // Duplicate requirementNumber -> 409
    vi.spyOn(ProductionRequirement, 'findOne').mockResolvedValueOnce(makeReqDoc(mat));
    const dupReq = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', cookie)
      .send({
        requirementNumber: 'PR-2026-0001',
        productionOrderNumber: 'PRO-2026-0001',
        productName: 'Shaft',
        plannedStartDate: '2026-03-10',
        plannedEndDate: '2026-03-20',
        plannedProductionQuantity: 5,
        materialRequirements: [{ material: String(mat._id), requiredQuantity: 10 }],
      });
    expect(dupReq.status).toBe(409);

    // Inactive material -> 422
    vi.spyOn(ProductionRequirement, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Material, 'find').mockResolvedValueOnce([makeMaterialDoc({ _id: mat._id, status: 'inactive' })]);
    const inactive = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', cookie)
      .send({
        requirementNumber: 'PR-2026-0002',
        productionOrderNumber: 'PRO-2026-0002',
        productName: 'Shaft',
        plannedStartDate: '2026-03-10',
        plannedEndDate: '2026-03-20',
        plannedProductionQuantity: 5,
        materialRequirements: [{ material: String(mat._id), requiredQuantity: 10 }],
      });
    expect(inactive.status).toBe(422);
    expect(inactive.body.code).toBe('INACTIVE_MATERIAL');
  });

  it('supports draft create -> submit -> approve workflow, locks materials after approval, and returns sorted history', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const plant = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const mat = makeMaterialDoc();
    const draftDoc = makeReqDoc(mat, { status: 'draft' });
    const submittedDoc = makeReqDoc(mat, { ...draftDoc, status: 'submitted', submittedAt: new Date() });
    const approvedDoc = makeReqDoc(mat, { ...submittedDoc, status: 'approved', approvedAt: new Date() });

    // Create draft
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Material, 'find').mockResolvedValueOnce([mat]);
    vi.spyOn(ProductionRequirement, 'create').mockImplementationOnce(async (data) =>
      makeReqDoc(mat, data)
    );
    const createRes = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({
        requirementNumber: 'PR-2026-0010',
        productionOrderNumber: 'PRO-2026-0010',
        productName: 'Industrial Gearbox Housing',
        plannedStartDate: '2026-03-15',
        plannedEndDate: '2026-03-20',
        plannedProductionQuantity: 25,
        priority: 'high',
        materialRequirements: [{ material: String(mat._id), requiredQuantity: 100 }],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.requirement.status).toBe('draft');
    expect(createRes.body.data.requirement.materialRequirements[0].materialCodeSnapshot).toBe('MAT-STL-001');

    // Submit
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(draftDoc);
    vi.spyOn(ProductionRequirement, 'findOneAndUpdate').mockResolvedValueOnce(submittedDoc);
    const submitRes = await request(app)
      .post(`/api/production-requirements/${draftDoc._id}/submit`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({});
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.requirement.status).toBe('submitted');

    // Approve by plant_manager
    vi.spyOn(User, 'findById').mockResolvedValueOnce(plant);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(submittedDoc);
    vi.spyOn(ProductionRequirement, 'findOneAndUpdate').mockResolvedValueOnce(approvedDoc);
    const approveRes = await request(app)
      .post(`/api/production-requirements/${draftDoc._id}/approve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(plant)}`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.requirement.status).toBe('approved');

    // Materials locked after approval
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce(approvedDoc);
    const editLocked = await request(app)
      .patch(`/api/production-requirements/${approvedDoc._id}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ materialRequirements: [{ material: String(mat._id), requiredQuantity: 200 }] });
    expect(editLocked.status).toBe(422);
    expect(editLocked.body.code).toBe('REQUIREMENT_LOCKED');

    // History sorted newest first
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(ProductionRequirement, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce({
        _id: approvedDoc._id,
        requirementNumber: approvedDoc.requirementNumber,
        status: 'approved',
        history: [
          { action: 'REQUIREMENT_CREATED', newStatus: 'draft', performedBy: pm._id, timestamp: new Date('2026-03-08T08:00:00Z') },
          { action: 'REQUIREMENT_APPROVED', newStatus: 'approved', performedBy: plant._id, timestamp: new Date('2026-03-08T10:00:00Z') },
        ],
      }),
    });
    const histRes = await request(app)
      .get(`/api/production-requirements/${approvedDoc._id}/history`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.history[0].action).toBe('REQUIREMENT_APPROVED');
  });
});
