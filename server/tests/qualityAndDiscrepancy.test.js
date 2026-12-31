import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'quality-discrepancy-test-secret-32-chars';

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

function makeGrnDoc(overrides = {}) {
  const materialId = overrides.materialId || new mongoose.Types.ObjectId();
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    grnNumber: 'GRN-2026-0001',
    purchaseOrder: new mongoose.Types.ObjectId(),
    poNumberSnapshot: 'PO-2026-0001',
    supplier: new mongoose.Types.ObjectId(),
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    receiptStatus: 'draft',
    items: [
      {
        material: materialId,
        materialCodeSnapshot: 'MAT-STL-001',
        materialNameSnapshot: 'MS Steel Rod 12mm',
        currentReceivedQuantity: 50,
        acceptedQuantity: 50,
        rejectedQuantity: 0,
        damagedQuantity: 0,
        unitOfMeasurement: 'KG',
      },
    ],
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeInspectionDoc(grn, overrides = {}) {
  const item = grn.items[0];
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    inspectionNumber: 'QI-2026-0001',
    goodsReceipt: grn._id,
    grnNumberSnapshot: grn.grnNumber,
    material: item.material,
    materialCodeSnapshot: item.materialCodeSnapshot,
    materialNameSnapshot: item.materialNameSnapshot,
    unitOfMeasurement: item.unitOfMeasurement,
    receivedQuantitySnapshot: 50,
    inspectedQuantity: 50,
    acceptedQuantity: 42,
    rejectedQuantity: 5,
    damagedQuantity: 3,
    inspectionType: 'incoming',
    inspectionResult: 'partially_passed',
    inspector: new mongoose.Types.ObjectId(),
    inspectionDate: new Date('2026-03-08T12:00:00.000Z'),
    remarks: '',
    defectDetails: [],
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeDiscrepancyDoc(grn, overrides = {}) {
  const item = grn.items[0];
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    discrepancyNumber: 'DSC-2026-0001',
    goodsReceipt: grn._id,
    grnNumberSnapshot: grn.grnNumber,
    purchaseOrder: grn.purchaseOrder,
    poNumberSnapshot: grn.poNumberSnapshot,
    supplier: grn.supplier,
    supplierCodeSnapshot: grn.supplierCodeSnapshot,
    supplierNameSnapshot: grn.supplierNameSnapshot,
    material: item.material,
    materialCodeSnapshot: item.materialCodeSnapshot,
    materialNameSnapshot: item.materialNameSnapshot,
    unitOfMeasurement: item.unitOfMeasurement,
    discrepancyType: 'damaged_material',
    expectedQuantity: 50,
    actualQuantity: 47,
    affectedQuantity: 3,
    severity: 'high',
    description: 'Three bundles bent during transit unloading',
    reportedBy: new mongoose.Types.ObjectId(),
    resolutionStatus: 'open',
    resolutionRemarks: '',
    resolvedAt: null,
    resolvedBy: null,
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Quality & Discrepancy inventory isolation', () => {
  it('never mutates inventoryBalances or stockTransactions in quality/discrepancy services', () => {
    for (const file of ['services/qualityInspectionService.js', 'services/discrepancyService.js']) {
      const src = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(src).not.toMatch(/InventoryBalance|StockTransaction|stockTransactions/i);
    }
  });
});

describe('Quality Inspection & Discrepancy APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('validates accepted quantity <= received, failed inspection rules, and blocks unauthorized access', async () => {
    const grn = makeGrnDoc();
    const payload = {
      inspectionNumber: 'QI-2026-0001',
      goodsReceipt: String(grn._id),
      material: String(grn.items[0].material),
      inspectedQuantity: 50,
      acceptedQuantity: 55,
      inspectionResult: 'passed',
    };

    expect((await request(app).post('/api/quality-inspections').send(payload)).status).toBe(401);

    const gate = makeAuthUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(gate);
    expect(
      (
        await request(app)
          .post('/api/quality-inspections')
          .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(gate)}`)
          .send(payload)
      ).status
    ).toBe(403);

    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(wh);

    // Accepted > physically received rejected (422)
    vi.spyOn(QualityInspection, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(grn);
    const overAccepted = await request(app)
      .post('/api/quality-inspections')
      .set('Cookie', cookie)
      .send(payload);
    expect(overAccepted.status).toBe(422);
    expect(overAccepted.body.code).toBe('INSPECTION_QUANTITY_INVALID');

    // Failed inspection with accepted > 0 rejected (422)
    vi.spyOn(QualityInspection, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(grn);
    const badFail = await request(app)
      .post('/api/quality-inspections')
      .set('Cookie', cookie)
      .send({
        inspectionNumber: 'QI-2026-0002',
        goodsReceipt: String(grn._id),
        material: String(grn.items[0].material),
        inspectedQuantity: 50,
        acceptedQuantity: 10,
        rejectedQuantity: 40,
        inspectionResult: 'failed',
      });
    expect(badFail.status).toBe(422);
    expect(badFail.body.code).toBe('INSPECTION_RESULT_MISMATCH');
  });

  it('records partially_passed inspection with damaged goods and syncs back to draft GRN', async () => {
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    const grn = makeGrnDoc();

    vi.spyOn(User, 'findById').mockResolvedValueOnce(wh);
    vi.spyOn(QualityInspection, 'findOne').mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(grn);
    vi.spyOn(QualityInspection, 'create').mockImplementationOnce(async (data) =>
      makeInspectionDoc(grn, data)
    );

    const res = await request(app)
      .post('/api/quality-inspections')
      .set('Cookie', cookie)
      .send({
        inspectionNumber: 'QI-2026-0003',
        goodsReceipt: String(grn._id),
        material: String(grn.items[0].material),
        inspectedQuantity: 50,
        acceptedQuantity: 42,
        rejectedQuantity: 5,
        damagedQuantity: 3,
        inspectionResult: 'partially_passed',
        defectDetails: [
          {
            defectType: 'surface_rust',
            description: 'Surface corrosion found on 5 rods',
            severity: 'medium',
            quantity: 5,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.inspection.damagedQuantity).toBe(3);
    expect(grn.receiptStatus).toBe('under_verification');
    expect(grn.items[0].acceptedQuantity).toBe(42);
    expect(grn.items[0].rejectedQuantity).toBe(5);
    expect(grn.items[0].damagedQuantity).toBe(3);
    expect(grn.save).toHaveBeenCalledTimes(1);
  });

  it('creates discrepancy traced to supplier/PO, blocks unauthorized resolution (403), and resolves preserving original data', async () => {
    const grn = makeGrnDoc();
    const plantMgr = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const wh = makeAuthUser(USER_ROLES.WAREHOUSE_STAFF);

    // Plant manager is read-only for discrepancies
    const disc = makeDiscrepancyDoc(grn);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(plantMgr);
    const forbidden = await request(app)
      .post(`/api/discrepancies/${disc._id}/resolve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(plantMgr)}`)
      .send({ resolutionRemarks: 'Attempting resolve as read-only role' });
    expect(forbidden.status).toBe(403);

    // Create discrepancy
    vi.spyOn(User, 'findById').mockResolvedValue(wh);
    const whCookie = `${AUTH_COOKIE_NAME}=${signAuthToken(wh)}`;
    vi.spyOn(MaterialDiscrepancy, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValueOnce(grn);
    vi.spyOn(MaterialDiscrepancy, 'create').mockImplementationOnce(async (data) =>
      makeDiscrepancyDoc(grn, data)
    );

    const createRes = await request(app)
      .post('/api/discrepancies')
      .set('Cookie', whCookie)
      .send({
        discrepancyNumber: 'DSC-2026-0001',
        goodsReceipt: String(grn._id),
        material: String(grn.items[0].material),
        discrepancyType: 'damaged_material',
        expectedQuantity: 50,
        actualQuantity: 47,
        affectedQuantity: 3,
        severity: 'high',
        description: 'Three bundles bent during transit unloading',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.discrepancy.supplierNameSnapshot).toBe('Bharat Steel Works');
    expect(createRes.body.data.discrepancy.poNumberSnapshot).toBe('PO-2026-0001');

    // Resolve discrepancy preserving original description & quantities
    vi.spyOn(MaterialDiscrepancy, 'findById').mockResolvedValueOnce(disc);
    const resolveRes = await request(app)
      .post(`/api/discrepancies/${disc._id}/resolve`)
      .set('Cookie', whCookie)
      .send({ resolutionRemarks: 'Supplier issued debit note DN-4412' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.data.discrepancy.resolutionStatus).toBe('resolved');
    expect(resolveRes.body.data.discrepancy.description).toBe(
      'Three bundles bent during transit unloading'
    );
    expect(resolveRes.body.data.discrepancy.affectedQuantity).toBe(3);
    expect(resolveRes.body.data.discrepancy.resolutionRemarks).toBe(
      'Supplier issued debit note DN-4412'
    );
    expect(disc.history).toHaveLength(1);
    expect(disc.history[0].action).toBe('DISCREPANCY_RESOLVED');
  });
});
