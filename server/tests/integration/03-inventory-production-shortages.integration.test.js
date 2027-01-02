import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../app.js';
import { Inventory } from '../../models/Inventory.js';
import { ProductionRequirement } from '../../models/ProductionRequirement.js';
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase,
  seedAndLoginRoleUsers,
} from './setupTestDb.js';

describe('Integration Suite 03: Inventory, Stock Ledger, Reservations, Production Requirements, Readiness & Shortages', () => {
  let actors;
  let supplierId;
  let matAId;
  let matBId;

  beforeAll(async () => {
    await startTestDatabase();
  }, 30000);

  afterAll(async () => {
    vi.restoreAllMocks();
    await stopTestDatabase();
  }, 30000);

  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearTestDatabase();
    actors = await seedAndLoginRoleUsers(app);

    const sup = await request(app)
      .post('/api/suppliers')
      .set('Cookie', actors.pm.cookie)
      .send({
        supplierCode: 'SUP-INV-01',
        companyName: 'Industrial Bar Supply',
        contactPerson: 'Deepak Verma',
        email: 'deepak@industrial-test.local',
        phoneNumber: '+919855566677',
        supplierCategory: 'raw_material',
      });
    supplierId = sup.body.data.supplier.id;

    const m1 = await request(app)
      .post('/api/materials')
      .set('Cookie', actors.pm.cookie)
      .send({
        materialCode: 'MAT-ALU-10',
        materialName: 'Aluminium Plate 10mm',
        category: 'raw_material',
        unitOfMeasurement: 'KG',
        minimumStockLevel: 20,
        reorderLevel: 50,
        standardUnitPrice: 310,
      });
    matAId = m1.body.data.material.id;

    const m2 = await request(app)
      .post('/api/materials')
      .set('Cookie', actors.pm.cookie)
      .send({
        materialCode: 'MAT-FAST-M8',
        materialName: 'High Tensile Bolt M8',
        category: 'fastener',
        unitOfMeasurement: 'PCS',
        minimumStockLevel: 100,
        reorderLevel: 250,
        standardUnitPrice: 12,
      });
    matBId = m2.body.data.material.id;
  }, 30000);

  it('enforces Inventory locations, adjustments, atomic transfers, negative stock lock & ledger integrity', async () => {
    // 1. Unauthenticated / Unauthorized checks
    expect((await request(app).get('/api/inventory')).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/inventory/adjustments')
          .set('Cookie', actors.gate.cookie)
          .send({})
      ).status
    ).toBe(403);

    // 2. Create structured storage locations
    const loc1 = await request(app)
      .post('/api/inventory/locations')
      .set('Cookie', actors.wh.cookie)
      .send({ warehouse: 'MAIN', zone: 'Z1', rack: 'R1', maxCapacity: 2000 });
    expect(loc1.status).toBe(201);
    expect(loc1.body.data.location.locationCode).toBe('MAIN-Z1-R1');

    const loc2 = await request(app)
      .post('/api/inventory/locations')
      .set('Cookie', actors.wh.cookie)
      .send({ locationCode: 'WH2-STAGE', warehouse: 'WH2', description: 'Line Staging' });
    expect(loc2.status).toBe(201);

    // Duplicate location rejected -> 409
    expect(
      (
        await request(app)
          .post('/api/inventory/locations')
          .set('Cookie', actors.wh.cookie)
          .send({ locationCode: 'WH2-STAGE', warehouse: 'WH2' })
      ).status
    ).toBe(409);

    // 3. Adjustment In by Admin -> creates Balance + immutable StockTransaction
    const adjIn = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', actors.admin.cookie)
      .send({
        material: matAId,
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_in',
        quantity: 120,
        remarks: 'Opening verified physical cycle count',
        idempotencyKey: 'ADJ-OPEN-MAT-A-1',
      });
    expect(adjIn.status).toBe(201);
    expect(adjIn.body.data.inventory.totalQuantity).toBe(120);
    expect(adjIn.body.data.transaction.transactionType).toBe('adjustment_in');

    // Duplicate idempotencyKey retry rejected -> 409
    const dupAdj = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', actors.admin.cookie)
      .send({
        material: matAId,
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_in',
        quantity: 120,
        remarks: 'Retried cycle count',
        idempotencyKey: 'ADJ-OPEN-MAT-A-1',
      });
    expect(dupAdj.status).toBe(409);

    // Negative stock prevented -> 422
    const overAdjOut = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', actors.admin.cookie)
      .send({
        material: matAId,
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_out',
        quantity: 500,
        remarks: 'Invalid over deduction test',
      });
    expect(overAdjOut.status).toBe(422);

    // Atomic transfer MAIN -> WH2-STAGE conserves total 120kg across locations
    const trfRes = await request(app)
      .post('/api/inventory/transfers')
      .set('Cookie', actors.wh.cookie)
      .send({
        material: matAId,
        fromLocation: 'MAIN',
        toLocation: 'WH2-STAGE',
        quantity: 30,
        remarks: 'Stage 30kg for shop floor welding line',
        idempotencyKey: 'TRF-001',
      });
    expect(trfRes.status).toBe(201);
    expect(trfRes.body.data.fromInventory.totalQuantity).toBe(90);
    expect(trfRes.body.data.toInventory.totalQuantity).toBe(30);
    expect(trfRes.body.data.transactions).toHaveLength(2);

    // Warehouses summary & ledger inspection
    const whSummary = await request(app)
      .get('/api/inventory/warehouses')
      .set('Cookie', actors.wh.cookie);
    expect(whSummary.status).toBe(200);
    expect(whSummary.body.data.warehouses.length).toBe(2);

    const txnId = trfRes.body.data.transactions[0].id;
    expect(
      (await request(app).get(`/api/inventory/transactions/${txnId}`).set('Cookie', actors.wh.cookie))
        .status
    ).toBe(200);

    // Invalid / Non-existent IDs & simulated DB error
    expect(
      (await request(app).get('/api/inventory/bad-id').set('Cookie', actors.wh.cookie)).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .get(`/api/inventory/${new mongoose.Types.ObjectId()}`)
          .set('Cookie', actors.wh.cookie)
      ).status
    ).toBe(404);

    vi.spyOn(Inventory, 'countDocuments').mockRejectedValueOnce(new Error('DB read error'));
    expect((await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie)).status).toBe(500);
  });

  it('connects Production Requirements, Reservations, Availability-based Readiness, Unposted PO/GRN exclusion & Material Shortages', async () => {
    // Seed 100kg of MAT-A via verified Adjustment In at MAIN
    await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', actors.admin.cookie)
      .send({
        material: matAId,
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_in',
        quantity: 100,
        remarks: 'Initial verified warehouse lot',
      });

    // Also create an APPROVED Purchase Order & Draft GRN for MAT-B (500 PCS ordered, NOT posted!)
    const poRes = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-UNPOSTED-B',
        supplier: supplierId,
        orderDate: '2026-04-01',
        expectedDeliveryDate: '2026-04-12',
        items: [{ material: matBId, orderedQuantity: 500, unitPrice: 12 }],
      });
    const poId = poRes.body.data.purchaseOrder.id;
    await request(app).post(`/api/purchase-orders/${poId}/submit`).set('Cookie', actors.pm.cookie).send({});
    await request(app).post(`/api/purchase-orders/${poId}/approve`).set('Cookie', actors.plant.cookie).send({});

    // -------------------------------------------------------------------
    // MODULE 11: PRODUCTION REQUIREMENTS
    // -------------------------------------------------------------------
    // Gate staff denied (403)
    expect(
      (
        await request(app)
          .post('/api/production-requirements')
          .set('Cookie', actors.gate.cookie)
          .send({})
      ).status
    ).toBe(403);

    // Invalid date range rejected -> 400
    expect(
      (
        await request(app)
          .post('/api/production-requirements')
          .set('Cookie', actors.prod.cookie)
          .send({
            requirementNumber: 'PR-BAD-DATE',
            productionOrderNumber: 'WO-001',
            productName: 'Frame Assembly',
            plannedStartDate: '2026-04-20',
            plannedEndDate: '2026-04-10',
            plannedProductionQuantity: 10,
            materialRequirements: [{ material: matAId, requiredQuantity: 50 }],
          })
      ).status
    ).toBe(400);

    // Requirement 1: needs 60kg MAT-A & 200 PCS MAT-B
    const req1Res = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', actors.prod.cookie)
      .send({
        requirementNumber: 'PR-INT-001',
        productionOrderNumber: 'WO-2026-101',
        productName: 'Chassis Assembly Model X',
        productionLine: 'LINE-A',
        plannedStartDate: '2026-04-10',
        plannedEndDate: '2026-04-15',
        plannedProductionQuantity: 25,
        priority: 'high',
        materialRequirements: [
          { material: matAId, requiredQuantity: 60 },
          { material: matBId, requiredQuantity: 200 },
        ],
      });
    expect(req1Res.status).toBe(201);
    const req1Id = req1Res.body.data.requirement.id;

    // Update draft -> Submit -> Approve (Plant Manager)
    expect(
      (
        await request(app)
          .patch(`/api/production-requirements/${req1Id}`)
          .set('Cookie', actors.prod.cookie)
          .send({ notes: 'Prioritize Line A shift 1' })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/production-requirements/${req1Id}/submit`)
          .set('Cookie', actors.prod.cookie)
          .send({})
      ).status
    ).toBe(200);

    // Non-approver (production_manager) blocked from approving -> 403
    expect(
      (
        await request(app)
          .post(`/api/production-requirements/${req1Id}/approve`)
          .set('Cookie', actors.prod.cookie)
          .send({})
      ).status
    ).toBe(403);

    const approveReq1 = await request(app)
      .post(`/api/production-requirements/${req1Id}/approve`)
      .set('Cookie', actors.plant.cookie)
      .send({ comment: 'Cleared for material readiness evaluation' });
    expect(approveReq1.status).toBe(200);

    // -------------------------------------------------------------------
    // MODULE 10: STOCK RESERVATIONS
    // -------------------------------------------------------------------
    // Over-reservation (> 100kg available) rejected -> 422
    const overRes = await request(app)
      .post('/api/inventory/reservations')
      .set('Cookie', actors.prod.cookie)
      .send({
        reservationNumber: 'RES-OVER-1',
        material: matAId,
        productionRequirement: req1Id,
        reservedQuantity: 150,
        warehouseLocation: 'MAIN',
      });
    expect(overRes.status).toBe(422);

    // Valid reservation of 60kg for req1 -> physical stays 100, reserved 60, freely available 40
    const resCreate = await request(app)
      .post('/api/inventory/reservations')
      .set('Cookie', actors.prod.cookie)
      .send({
        reservationNumber: 'RES-INT-001',
        material: matAId,
        productionRequirement: req1Id,
        reservedQuantity: 60,
        warehouseLocation: 'MAIN',
        idempotencyKey: 'RES-KEY-001',
      });
    expect(resCreate.status).toBe(201);
    expect(resCreate.body.data.inventory.totalQuantity).toBe(100);
    expect(resCreate.body.data.inventory.reservedQuantity).toBe(60);
    expect(resCreate.body.data.inventory.availableQuantity).toBe(40);
    const reservationId = resCreate.body.data.reservation.id;

    // Adjustment Out cannot consume reserved stock! Available is only 40, trying 50 -> 422
    const tryBurnReserved = await request(app)
      .post('/api/inventory/adjustments')
      .set('Cookie', actors.admin.cookie)
      .send({
        material: matAId,
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_out',
        quantity: 50,
        remarks: 'Should fail because 60kg is reserved',
      });
    expect(tryBurnReserved.status).toBe(422);

    // -------------------------------------------------------------------
    // MODULE 12: PRODUCTION READINESS
    // -------------------------------------------------------------------
    // Create second competing requirement (PR-INT-002) needing 60kg MAT-A.
    // Only 40kg is freely available after PR-INT-001's 60kg reservation!
    const req2Res = await request(app)
      .post('/api/production-requirements')
      .set('Cookie', actors.prod.cookie)
      .send({
        requirementNumber: 'PR-INT-002',
        productionOrderNumber: 'WO-2026-102',
        productName: 'Secondary Bracket',
        plannedStartDate: '2026-04-12',
        plannedEndDate: '2026-04-18',
        plannedProductionQuantity: 20,
        priority: 'medium',
        materialRequirements: [{ material: matAId, requiredQuantity: 60 }],
      });
    const req2Id = req2Res.body.data.requirement.id;
    await request(app).post(`/api/production-requirements/${req2Id}/submit`).set('Cookie', actors.prod.cookie).send({});
    await request(app).post(`/api/production-requirements/${req2Id}/approve`).set('Cookie', actors.plant.cookie).send({});

    const readiness1 = await request(app)
      .get(`/api/production-readiness/${req1Id}`)
      .set('Cookie', actors.prod.cookie);
    expect(readiness1.status).toBe(200);
    // MAT-A (60 allocated/ready), MAT-B (0 in inventory despite 500 on PO!) -> partially_ready with 200 shortage!
    expect(readiness1.body.data.readiness.readinessStatus).toBe('partially_ready');
    const matBReadiness = readiness1.body.data.readiness.materials.find(
      (m) => String(m.material) === String(matBId)
    );
    expect(matBReadiness.shortageQuantity).toBe(200);

    const readiness2 = await request(app)
      .get(`/api/production-readiness/${req2Id}`)
      .set('Cookie', actors.prod.cookie);
    expect(readiness2.status).toBe(200);
    // PR-INT-002 only sees remaining 40kg free stock (NOT the 60kg reserved for PR-INT-001!) -> 20kg shortage!
    expect(readiness2.body.data.readiness.materials[0].effectiveAvailableQuantity).toBe(40);
    expect(readiness2.body.data.readiness.materials[0].shortageQuantity).toBe(20);

    // -------------------------------------------------------------------
    // MODULE 13: MATERIAL SHORTAGES
    // -------------------------------------------------------------------
    const syncShortRes = await request(app)
      .post(`/api/shortages/sync/${req1Id}`)
      .set('Cookie', actors.prod.cookie);
    expect(syncShortRes.status).toBe(200);

    const shortagesList = await request(app)
      .get('/api/shortages')
      .set('Cookie', actors.prod.cookie);
    expect(shortagesList.status).toBe(200);
    expect(shortagesList.body.data.shortages.length).toBeGreaterThanOrEqual(1);
    const shortageId = shortagesList.body.data.shortages[0].id;

    // Assign & transition shortage -> Link PO -> Resolve
    expect(
      (
        await request(app)
          .post(`/api/shortages/${shortageId}/assign`)
          .set('Cookie', actors.prod.cookie)
          .send({ assignedTo: actors.pm.id, remarks: 'Follow up on Bolt M8 delivery' })
      ).status
    ).toBe(200);

    // Purchase Manager cannot mutate shortage directly -> 403; Production Manager succeeds -> 200
    expect(
      (
        await request(app)
          .patch(`/api/shortages/${shortageId}/status`)
          .set('Cookie', actors.pm.cookie)
          .send({
            shortageStatus: 'procurement_initiated',
            resolutionAction: 'follow_up_existing_po',
            linkedPurchaseOrder: poId,
          })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/shortages/${shortageId}/status`)
          .set('Cookie', actors.prod.cookie)
          .send({
            shortageStatus: 'procurement_initiated',
            resolutionAction: 'follow_up_existing_po',
            linkedPurchaseOrder: poId,
          })
      ).status
    ).toBe(200);

    // Release 20kg & Consume 40kg on reservation, verifying ledger + quantities
    const relRes = await request(app)
      .post(`/api/inventory/reservations/${reservationId}/release`)
      .set('Cookie', actors.prod.cookie)
      .send({ quantity: 20, remarks: 'Released unused 20kg', idempotencyKey: 'REL-INT-1' });
    expect(relRes.status).toBe(200);
    expect(relRes.body.data.inventory.totalQuantity).toBe(100);
    expect(relRes.body.data.inventory.reservedQuantity).toBe(40);
    expect(relRes.body.data.inventory.availableQuantity).toBe(60);

    const conRes1 = await request(app)
      .post(`/api/inventory/reservations/${reservationId}/consume`)
      .set('Cookie', actors.prod.cookie)
      .send({ quantity: 25, remarks: 'Issued 25kg partial batch to Line A', idempotencyKey: 'CON-INT-1' });
    expect(conRes1.status).toBe(200);
    expect(conRes1.body.data.reservation.reservationStatus).toBe('partially_consumed');

    const conRes = await request(app)
      .post(`/api/inventory/reservations/${reservationId}/consume`)
      .set('Cookie', actors.prod.cookie)
      .send({ quantity: 15, remarks: 'Issued remaining 15kg to Line A', idempotencyKey: 'CON-INT-2' });
    expect(conRes.status).toBe(200);
    expect(conRes.body.data.reservation.reservationStatus).toBe('fully_consumed');
    expect(conRes.body.data.inventory.totalQuantity).toBe(60);
    expect(conRes.body.data.inventory.reservedQuantity).toBe(0);
    expect(conRes.body.data.inventory.availableQuantity).toBe(60);

    // Recalculate PR-INT-002 now that 60kg is freely available -> becomes READY!
    const recalc2 = await request(app)
      .post(`/api/production-readiness/${req2Id}/recalculate`)
      .set('Cookie', actors.prod.cookie);
    expect(recalc2.status).toBe(200);
    expect(recalc2.body.data.readiness.readinessStatus).toBe('ready');

    // Simulated DB error on requirements list -> 500
    vi.spyOn(ProductionRequirement, 'countDocuments').mockRejectedValueOnce(new Error('DB failure'));
    expect(
      (await request(app).get('/api/production-requirements').set('Cookie', actors.prod.cookie)).status
    ).toBe(500);
  }, 30000);
});
