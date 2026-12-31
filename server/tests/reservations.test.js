import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Material } from '../models/Material.js';
import { Inventory } from '../models/Inventory.js';
import { StockTransaction } from '../models/StockTransaction.js';
import { StockReservation } from '../models/StockReservation.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'reservations-test-secret-key-32-chars-min';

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

function makeMaterialDoc() {
  return {
    _id: new mongoose.Types.ObjectId(),
    materialCode: 'MAT-STL-001',
    materialName: 'MS Steel Rod 12mm',
    unitOfMeasurement: 'KG',
    reorderLevel: 20,
    minimumStockLevel: 10,
  };
}

function makeBalance(mat, overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    material: mat._id,
    materialCodeSnapshot: mat.materialCode,
    materialNameSnapshot: mat.materialName,
    unitOfMeasurement: mat.unitOfMeasurement,
    warehouseLocation: 'MAIN',
    totalQuantity: 100,
    reservedQuantity: 0,
    availableQuantity: 100,
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

function makeReservationDoc(mat, overrides = {}) {
  return {
    _id: overrides._id || new mongoose.Types.ObjectId(),
    reservationNumber: 'RES-2026-0001',
    material: mat._id,
    materialCodeSnapshot: mat.materialCode,
    materialNameSnapshot: mat.materialName,
    unitOfMeasurement: mat.unitOfMeasurement,
    productionRequirement: new mongoose.Types.ObjectId(),
    requirementNumberSnapshot: 'PR-2026-001',
    reservedQuantity: 50,
    consumedQuantity: 0,
    releasedQuantity: 0,
    warehouseLocation: 'MAIN',
    reservationStatus: 'reserved',
    reservedBy: new mongoose.Types.ObjectId(),
    reservedAt: new Date('2026-03-08T10:00:00.000Z'),
    releasedAt: null,
    remarks: '',
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Stock Reservation & Material Allocation APIs', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks unauthorized roles (401/403) from creating reservations', async () => {
    const mat = makeMaterialDoc();
    const payload = {
      reservationNumber: 'RES-2026-0001',
      material: String(mat._id),
      productionRequirement: String(new mongoose.Types.ObjectId()),
      reservedQuantity: 20,
      warehouseLocation: 'MAIN',
    };

    expect((await request(app).post('/api/inventory/reservations').send(payload)).status).toBe(401);

    for (const role of [
      USER_ROLES.GATE_STAFF,
      USER_ROLES.PURCHASE_MANAGER,
      USER_ROLES.WAREHOUSE_STAFF,
      USER_ROLES.PLANT_MANAGER,
    ]) {
      const user = makeAuthUser(role);
      vi.spyOn(User, 'findById').mockResolvedValueOnce(user);
      const res = await request(app)
        .post('/api/inventory/reservations')
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(user)}`)
        .send(payload);
      expect(res.status).toBe(403);
    }
  });

  it('reserves available stock without changing totalQuantity, and rejects insufficient or duplicate reservations', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const mat = makeMaterialDoc();
    const bal = makeBalance(mat, { totalQuantity: 100, reservedQuantity: 20, availableQuantity: 80 });
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // Duplicate reservation number (409)
    vi.spyOn(StockReservation, 'findOne').mockResolvedValueOnce(makeReservationDoc(mat));
    const dupRes = await request(app)
      .post('/api/inventory/reservations')
      .set('Cookie', cookie)
      .send({
        reservationNumber: 'RES-2026-0001',
        material: String(mat._id),
        productionRequirement: String(new mongoose.Types.ObjectId()),
        reservedQuantity: 30,
        warehouseLocation: 'MAIN',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('DUPLICATE_RESERVATION_NUMBER');

    // Insufficient available stock (422)
    vi.spyOn(StockReservation, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      requirementNumber: 'PR-2026-0001',
    });
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(bal);
    const insRes = await request(app)
      .post('/api/inventory/reservations')
      .set('Cookie', cookie)
      .send({
        reservationNumber: 'RES-2026-0002',
        material: String(mat._id),
        productionRequirement: String(new mongoose.Types.ObjectId()),
        reservedQuantity: 90,
        warehouseLocation: 'MAIN',
      });
    expect(insRes.status).toBe(422);
    expect(insRes.body.code).toBe('INSUFFICIENT_STOCK');
    expect(bal.totalQuantity).toBe(100);
    expect(bal.reservedQuantity).toBe(20);

    // Successful reservation: total stays 100, reserved 20 -> 70, available 80 -> 30
    vi.spyOn(StockReservation, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(ProductionRequirement, 'findById').mockResolvedValueOnce({
      _id: new mongoose.Types.ObjectId(),
      requirementNumber: 'PR-2026-0001',
    });
    vi.spyOn(Material, 'findById').mockResolvedValueOnce(mat);
    vi.spyOn(StockTransaction, 'findOne').mockResolvedValueOnce(null);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(bal);
    const txns = [];
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) => {
      txns.push(...docs);
      return docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }));
    });
    vi.spyOn(StockReservation, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => makeReservationDoc(mat, d))
    );

    const okRes = await request(app)
      .post('/api/inventory/reservations')
      .set('Cookie', cookie)
      .send({
        reservationNumber: 'RES-2026-0003',
        material: String(mat._id),
        productionRequirement: String(new mongoose.Types.ObjectId()),
        reservedQuantity: 50,
        warehouseLocation: 'MAIN',
      });
    expect(okRes.status).toBe(201);
    expect(bal.totalQuantity).toBe(100); // Physical unchanged!
    expect(bal.reservedQuantity).toBe(70);
    expect(bal.availableQuantity).toBe(30);
    expect(txns[0].transactionType).toBe('reservation');
    expect(txns[0].quantity).toBe(50);
  });

  it('handles partial/full release (total unchanged) and partial/full consumption (total & reserved decrease)', async () => {
    const pm = makeAuthUser(USER_ROLES.PRODUCTION_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`;
    const mat = makeMaterialDoc();
    vi.spyOn(User, 'findById').mockResolvedValue(pm);

    // Release 20 of 50 -> total stays 100, reserved 50 -> 30, available 50 -> 70
    const resForRelease = makeReservationDoc(mat, { reservedQuantity: 50, consumedQuantity: 0, releasedQuantity: 0 });
    const balRel = makeBalance(mat, { totalQuantity: 100, reservedQuantity: 50, availableQuantity: 50 });

    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(resForRelease);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balRel);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );

    const rel1 = await request(app)
      .post(`/api/inventory/reservations/${resForRelease._id}/release`)
      .set('Cookie', cookie)
      .send({ quantity: 20, remarks: 'Reduced batch size' });
    expect(rel1.status).toBe(200);
    expect(rel1.body.data.reservation.reservationStatus).toBe('partially_released');
    expect(rel1.body.data.reservation.remainingQuantity).toBe(30);
    expect(balRel.totalQuantity).toBe(100);
    expect(balRel.reservedQuantity).toBe(30);
    expect(balRel.availableQuantity).toBe(70);

    // Full release of remaining 30 -> status released
    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(resForRelease);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balRel);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );
    const rel2 = await request(app)
      .post(`/api/inventory/reservations/${resForRelease._id}/release`)
      .set('Cookie', cookie)
      .send({ quantity: 30 });
    expect(rel2.status).toBe(200);
    expect(rel2.body.data.reservation.reservationStatus).toBe('released');
    expect(balRel.totalQuantity).toBe(100);
    expect(balRel.reservedQuantity).toBe(0);
    expect(balRel.availableQuantity).toBe(100);

    // Consume 20 then 30 of 50 -> total 100 -> 80 -> 50, reserved 50 -> 30 -> 0, available stays 50!
    const resForConsume = makeReservationDoc(mat, { reservedQuantity: 50, consumedQuantity: 0, releasedQuantity: 0 });
    const balCon = makeBalance(mat, { totalQuantity: 100, reservedQuantity: 50, availableQuantity: 50 });

    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(resForConsume);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balCon);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );
    const con1 = await request(app)
      .post(`/api/inventory/reservations/${resForConsume._id}/consume`)
      .set('Cookie', cookie)
      .send({ quantity: 20, remarks: 'Issued to shift A' });
    expect(con1.status).toBe(200);
    expect(con1.body.data.reservation.reservationStatus).toBe('partially_consumed');
    expect(balCon.totalQuantity).toBe(80);
    expect(balCon.reservedQuantity).toBe(30);
    expect(balCon.availableQuantity).toBe(50);

    vi.spyOn(StockReservation, 'findById').mockResolvedValueOnce(resForConsume);
    vi.spyOn(Inventory, 'findOne').mockResolvedValueOnce(balCon);
    vi.spyOn(StockTransaction, 'create').mockImplementationOnce(async (docs) =>
      docs.map((d) => ({ _id: new mongoose.Types.ObjectId(), ...d }))
    );
    const con2 = await request(app)
      .post(`/api/inventory/reservations/${resForConsume._id}/consume`)
      .set('Cookie', cookie)
      .send({ quantity: 30, remarks: 'Final issue' });
    expect(con2.status).toBe(200);
    expect(con2.body.data.reservation.reservationStatus).toBe('fully_consumed');
    expect(balCon.totalQuantity).toBe(50);
    expect(balCon.reservedQuantity).toBe(0);
    expect(balCon.availableQuantity).toBe(50);
  });
});
