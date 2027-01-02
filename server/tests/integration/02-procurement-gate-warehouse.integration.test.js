import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../app.js';
import { PurchaseOrder } from '../../models/PurchaseOrder.js';
import { GoodsReceipt } from '../../models/GoodsReceipt.js';
import {
  startTestDatabase,
  clearTestDatabase,
  stopTestDatabase,
  seedAndLoginRoleUsers,
} from './setupTestDb.js';

describe('Integration Suite 02: Procurement, Dispatches, Gate, GRN & Quality Inspection', () => {
  let actors;
  let supplierId;
  let inactiveSupplierId;
  let materialId;
  let inactiveMaterialId;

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

    const sup1 = await request(app)
      .post('/api/suppliers')
      .set('Cookie', actors.pm.cookie)
      .send({
        supplierCode: 'SUP-FLOW-01',
        companyName: 'Bharat Steel & Fasteners',
        contactPerson: 'Karan Mehta',
        email: 'karan@bharatsteel-test.local',
        phoneNumber: '+919800011122',
        supplierCategory: 'raw_material',
      });
    supplierId = sup1.body.data.supplier.id;

    const sup2 = await request(app)
      .post('/api/suppliers')
      .set('Cookie', actors.pm.cookie)
      .send({
        supplierCode: 'SUP-INACT-02',
        companyName: 'Inactive Metals Ltd',
        contactPerson: 'Ravi Nair',
        email: 'inactive@metals-test.local',
        phoneNumber: '+919800011123',
        supplierCategory: 'raw_material',
      });
    inactiveSupplierId = sup2.body.data.supplier.id;
    await request(app)
      .patch(`/api/suppliers/${inactiveSupplierId}/status`)
      .set('Cookie', actors.pm.cookie)
      .send({ status: 'inactive' });

    const mat1 = await request(app)
      .post('/api/materials')
      .set('Cookie', actors.pm.cookie)
      .send({
        materialCode: 'MAT-ROD-12',
        materialName: 'EN8 Steel Rod 12mm',
        category: 'raw_material',
        unitOfMeasurement: 'KG',
        minimumStockLevel: 25,
        reorderLevel: 60,
        standardUnitPrice: 120,
        preferredSupplier: supplierId,
      });
    materialId = mat1.body.data.material.id;

    const mat2 = await request(app)
      .post('/api/materials')
      .set('Cookie', actors.pm.cookie)
      .send({
        materialCode: 'MAT-OLD-01',
        materialName: 'Obsolete Brass Fitting',
        category: 'component',
        unitOfMeasurement: 'PCS',
      });
    inactiveMaterialId = mat2.body.data.material.id;
    await request(app)
      .patch(`/api/materials/${inactiveMaterialId}/status`)
      .set('Cookie', actors.pm.cookie)
      .send({ status: 'inactive' });
  }, 30000);

  it('runs end-to-end Purchase Order -> Dispatch -> Gate Arrival -> Verification -> GRN -> Inspection -> Discrepancy -> Accepted Inventory & Ledger', async () => {
    const today = '2026-04-01';
    const expected = '2026-04-10';

    // -------------------------------------------------------------------
    // MODULE 4: PURCHASE ORDERS
    // -------------------------------------------------------------------
    // 1. Unauthenticated / Unauthorized role checks
    expect((await request(app).post('/api/purchase-orders').send({})).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/purchase-orders')
          .set('Cookie', actors.gate.cookie)
          .send({})
      ).status
    ).toBe(403);

    // 2. Inactive supplier / material / bad dates rejected
    const badSupplierPo = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-BAD-SUP',
        supplier: inactiveSupplierId,
        orderDate: today,
        expectedDeliveryDate: expected,
        items: [{ material: materialId, orderedQuantity: 50, unitPrice: 100 }],
      });
    expect(badSupplierPo.status).toBe(422);

    const badMatPo = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-BAD-MAT',
        supplier: supplierId,
        orderDate: today,
        expectedDeliveryDate: expected,
        items: [{ material: inactiveMaterialId, orderedQuantity: 50, unitPrice: 100 }],
      });
    expect(badMatPo.status).toBe(422);

    const badDatePo = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-BAD-DT',
        supplier: supplierId,
        orderDate: expected,
        expectedDeliveryDate: today,
        items: [{ material: materialId, orderedQuantity: 50, unitPrice: 100 }],
      });
    expect(badDatePo.status).toBe(400);

    // 3. Create PO in draft & verify workflow state machine
    const poRes = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-INT-2026-001',
        supplier: supplierId,
        orderDate: today,
        expectedDeliveryDate: expected,
        deliveryAddress: 'Plant 1, Pune',
        items: [{ material: materialId, orderedQuantity: 100, unitPrice: 120, taxPercentage: 18 }],
      });
    expect(poRes.status).toBe(201);
    const poId = poRes.body.data.purchaseOrder.id;
    expect(poRes.body.data.purchaseOrder.status).toBe('draft');

    // Duplicate PO number rejected -> 409
    const dupPo = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-INT-2026-001',
        supplier: supplierId,
        orderDate: today,
        expectedDeliveryDate: expected,
        items: [{ material: materialId, orderedQuantity: 10, unitPrice: 120 }],
      });
    expect(dupPo.status).toBe(409);

    // Invalid workflow jump: draft -> approve directly rejected -> 422
    const invalidApprove = await request(app)
      .post(`/api/purchase-orders/${poId}/approve`)
      .set('Cookie', actors.plant.cookie)
      .send({});
    expect(invalidApprove.status).toBe(422);

    // Submit PO -> Plant Manager approves
    expect(
      (
        await request(app)
          .post(`/api/purchase-orders/${poId}/submit`)
          .set('Cookie', actors.pm.cookie)
          .send({ comment: 'Ready for review' })
      ).status
    ).toBe(200);

    // Creator cannot self-approve if lacking permission; even admin/plant approval works properly
    const approveRes = await request(app)
      .post(`/api/purchase-orders/${poId}/approve`)
      .set('Cookie', actors.plant.cookie)
      .send({ comment: 'Approved for dispatch' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.purchaseOrder.status).toBe('approved');

    // Approved PO cannot be edited directly -> 422
    const editApprovedPo = await request(app)
      .patch(`/api/purchase-orders/${poId}`)
      .set('Cookie', actors.pm.cookie)
      .send({ notes: 'Unauthorized post-approval tweak' });
    expect(editApprovedPo.status).toBe(422);

    // BUSINESS RULE: PO creation & approval NEVER increase inventory
    const invAfterPo = await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie);
    expect(invAfterPo.status).toBe(200);
    expect(invAfterPo.body.data.inventory).toHaveLength(0);

    // -------------------------------------------------------------------
    // MODULE 5: SUPPLIER DISPATCHES
    // -------------------------------------------------------------------
    // Reject unauthorized dispatch create by gate_staff (403)
    expect(
      (
        await request(app)
          .post('/api/dispatches')
          .set('Cookie', actors.gate.cookie)
          .send({})
      ).status
    ).toBe(403);

    // Wrong supplier mismatch rejected (422)
    const wrongSupDispatch = await request(app)
      .post('/api/dispatches')
      .set('Cookie', actors.pm.cookie)
      .send({
        dispatchNumber: 'DSP-BAD-SUP',
        purchaseOrder: poId,
        supplier: inactiveSupplierId,
        dispatchDate: '2026-04-02',
        expectedArrivalDate: '2026-04-04',
        vehicleNumber: 'MH12AB9999',
        items: [{ material: materialId, dispatchedQuantity: 100 }],
      });
    expect(wrongSupDispatch.status).toBe(422);

    // Valid dispatch
    const dspRes = await request(app)
      .post('/api/dispatches')
      .set('Cookie', actors.pm.cookie)
      .send({
        dispatchNumber: 'DSP-INT-001',
        purchaseOrder: poId,
        supplier: supplierId,
        dispatchDate: '2026-04-02',
        expectedArrivalDate: '2026-04-04',
        transporterName: 'SafeFreight Logistics',
        vehicleNumber: 'MH12XY4321',
        driverName: 'Ramesh',
        invoiceNumber: 'INV-8891',
        items: [{ material: materialId, dispatchedQuantity: 100, packageCount: 4 }],
      });
    expect(dspRes.status).toBe(201);
    const dispatchId = dspRes.body.data.dispatch.id;

    // Duplicate dispatch number rejected -> 409
    expect(
      (
        await request(app)
          .post('/api/dispatches')
          .set('Cookie', actors.pm.cookie)
          .send({
            dispatchNumber: 'DSP-INT-001',
            purchaseOrder: poId,
            supplier: supplierId,
            dispatchDate: '2026-04-02',
            expectedArrivalDate: '2026-04-04',
            vehicleNumber: 'MH12XY4321',
            items: [{ material: materialId, dispatchedQuantity: 10 }],
          })
      ).status
    ).toBe(409);

    const transitRes = await request(app)
      .post(`/api/dispatches/${dispatchId}/mark-in-transit`)
      .set('Cookie', actors.pm.cookie)
      .send({ comment: 'Dispatched from supplier plant' });
    expect(transitRes.status).toBe(200);
    expect(transitRes.body.data.dispatch.dispatchStatus).toBe('in_transit');

    // BUSINESS RULE: Dispatch NEVER increases inventory
    const invAfterDsp = await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie);
    expect(invAfterDsp.body.data.inventory).toHaveLength(0);

    // -------------------------------------------------------------------
    // MODULE 6: GATE ARRIVALS & VERIFICATION
    // -------------------------------------------------------------------
    // Warehouse cannot create gate entry -> 403
    expect(
      (
        await request(app)
          .post('/api/gate-arrivals')
          .set('Cookie', actors.wh.cookie)
          .send({ gateEntryNumber: 'GE-DENY', dispatch: dispatchId })
      ).status
    ).toBe(403);

    const gaRes = await request(app)
      .post('/api/gate-arrivals')
      .set('Cookie', actors.gate.cookie)
      .send({
        gateEntryNumber: 'GE-INT-001',
        dispatch: dispatchId,
        vehicleNumber: 'MH12XY4321',
        driverName: 'Ramesh',
        dockAssigned: 'DOCK-A',
      });
    expect(gaRes.status).toBe(201);
    const gateArrivalId = gaRes.body.data.gateArrival.id;

    // Cannot forward unverified gate arrival -> 422
    const prematureForward = await request(app)
      .post(`/api/gate-arrivals/${gateArrivalId}/forward-to-warehouse`)
      .set('Cookie', actors.gate.cookie)
      .send({});
    expect(prematureForward.status).toBe(422);

    // Verify arrival with all checks passed
    const verifyRes = await request(app)
      .post(`/api/gate-arrivals/${gateArrivalId}/verify`)
      .set('Cookie', actors.gate.cookie)
      .send({
        vehicleNumberVerified: true,
        supplierVerified: true,
        dispatchRefVerified: true,
        purchaseOrderRefVerified: true,
        driverDetailsVerified: true,
        arrivalDateTimeVerified: true,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: true,
          eWayBillAvailable: true,
        },
        packageCount: 4,
        conditionRemarks: 'Intact packaging',
        verificationStatus: 'verified',
      });
    expect(verifyRes.status).toBe(201);

    const forwardRes = await request(app)
      .post(`/api/gate-arrivals/${gateArrivalId}/forward-to-warehouse`)
      .set('Cookie', actors.gate.cookie)
      .send({ comment: 'Cleared gate inspection' });
    expect(forwardRes.status).toBe(200);
    expect(forwardRes.body.data.gateArrival.arrivalStatus).toBe('sent_to_warehouse');

    // BUSINESS RULE: Gate arrival & verification NEVER increase inventory
    const invAfterGate = await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie);
    expect(invAfterGate.body.data.inventory).toHaveLength(0);

    // -------------------------------------------------------------------
    // MODULE 7 & 8: GOODS RECEIPTS, QUALITY INSPECTIONS & DISCREPANCIES
    // -------------------------------------------------------------------
    // Unbalanced GRN quantities rejected -> 422
    const unbalancedGrn = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', actors.wh.cookie)
      .send({
        grnNumber: 'GRN-BAD-QTY',
        gateArrival: gateArrivalId,
        items: [
          {
            material: materialId,
            currentReceivedQuantity: 95,
            acceptedQuantity: 80,
            rejectedQuantity: 5,
            damagedQuantity: 5,
          },
        ],
      });
    expect(unbalancedGrn.status).toBe(422);

    // Create valid draft GRN: 100 dispatched, 95 arrived (80 accepted, 10 rejected, 5 damaged -> 5 short)
    const grnRes = await request(app)
      .post('/api/goods-receipts')
      .set('Cookie', actors.wh.cookie)
      .send({
        grnNumber: 'GRN-INT-001',
        gateArrival: gateArrivalId,
        items: [
          {
            material: materialId,
            currentReceivedQuantity: 95,
            acceptedQuantity: 80,
            rejectedQuantity: 10,
            damagedQuantity: 5,
          },
        ],
      });
    expect(grnRes.status).toBe(201);
    const grnId = grnRes.body.data.goodsReceipt.id;
    expect(grnRes.body.data.goodsReceipt.items[0].shortQuantity).toBe(5);

    // Draft GRN NEVER increases inventory
    const invAfterDraftGrn = await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie);
    expect(invAfterDraftGrn.body.data.inventory).toHaveLength(0);

    // Perform Quality Inspection linked to GRN
    const qiInvalid = await request(app)
      .post('/api/quality-inspections')
      .set('Cookie', actors.wh.cookie)
      .send({
        inspectionNumber: 'QI-OVER-QTY',
        goodsReceipt: grnId,
        material: materialId,
        inspectedQuantity: 500, // Exceeds GRN received qty 95
        acceptedQuantity: 500,
        inspectionResult: 'passed',
      });
    expect(qiInvalid.status).toBe(422);

    const qiRes = await request(app)
      .post('/api/quality-inspections')
      .set('Cookie', actors.wh.cookie)
      .send({
        inspectionNumber: 'QI-INT-001',
        goodsReceipt: grnId,
        material: materialId,
        inspectedQuantity: 95,
        acceptedQuantity: 80,
        rejectedQuantity: 10,
        damagedQuantity: 5,
        inspectionResult: 'partially_passed',
        remarks: 'Surface rust on 10kg, bent rods on 5kg',
      });
    expect(qiRes.status).toBe(201);
    const inspectionId = qiRes.body.data.inspection.id;

    // Inspection can be updated while GRN is still draft -> 200
    const patchQiBeforePost = await request(app)
      .patch(`/api/quality-inspections/${inspectionId}`)
      .set('Cookie', actors.wh.cookie)
      .send({ remarks: 'Updated lab certificate ref #441' });
    expect(patchQiBeforePost.status).toBe(200);

    // Report & resolve Material Discrepancy linked to GRN/PO/Supplier
    const discRes = await request(app)
      .post('/api/discrepancies')
      .set('Cookie', actors.wh.cookie)
      .send({
        discrepancyNumber: 'DISC-INT-001',
        goodsReceipt: grnId,
        material: materialId,
        discrepancyType: 'damaged_material',
        expectedQuantity: 100,
        actualQuantity: 95,
        affectedQuantity: 15,
        severity: 'high',
        description: '10kg rejected quality and 5kg damaged during transit',
      });
    expect(discRes.status).toBe(201);
    const discId = discRes.body.data.discrepancy.id;

    // Resolve without remarks rejected -> 400; with remarks -> 200
    expect(
      (
        await request(app)
          .post(`/api/discrepancies/${discId}/resolve`)
          .set('Cookie', actors.wh.cookie)
          .send({})
      ).status
    ).toBe(400);

    const resolvedDisc = await request(app)
      .post(`/api/discrepancies/${discId}/resolve`)
      .set('Cookie', actors.pm.cookie)
      .send({ resolutionRemarks: 'Debit note issued to supplier for 15kg defective lot' });
    expect(resolvedDisc.status).toBe(200);
    expect(resolvedDisc.body.data.discrepancy.resolutionStatus).toBe('resolved');

    // Direct PATCH status:'posted' blocked -> 400
    expect(
      (
        await request(app)
          .patch(`/api/goods-receipts/${grnId}`)
          .set('Cookie', actors.wh.cookie)
          .send({ receiptStatus: 'posted' })
      ).status
    ).toBe(400);

    // POST /api/goods-receipts/:id/post -> Real MongoDB replica-set transaction commits accepted 80kg!
    const postRes = await request(app)
      .post(`/api/goods-receipts/${grnId}/post`)
      .set('Cookie', actors.wh.cookie)
      .send({ warehouseLocation: 'MAIN', comment: 'Dock verified' });
    expect(postRes.status).toBe(200);
    expect(postRes.body.data.goodsReceipt.receiptStatus).toBe('posted');

    // Duplicate posting prevented -> 409
    const dupPost = await request(app)
      .post(`/api/goods-receipts/${grnId}/post`)
      .set('Cookie', actors.wh.cookie)
      .send({});
    expect(dupPost.status).toBe(409);

    // Verify ONLY 80 accepted units entered Inventory (excluding 10 rejected & 5 damaged!)
    const invAfterPost = await request(app).get('/api/inventory').set('Cookie', actors.wh.cookie);
    expect(invAfterPost.status).toBe(200);
    expect(invAfterPost.body.data.inventory).toHaveLength(1);
    expect(invAfterPost.body.data.inventory[0].totalQuantity).toBe(80);
    expect(invAfterPost.body.data.inventory[0].availableQuantity).toBe(80);

    // Verify immutable StockTransaction ledger entry created for 80 units
    const txnsRes = await request(app)
      .get('/api/inventory/transactions')
      .set('Cookie', actors.wh.cookie);
    expect(txnsRes.status).toBe(200);
    expect(txnsRes.body.data.transactions).toHaveLength(1);
    expect(txnsRes.body.data.transactions[0].transactionType).toBe('goods_receipt_in');
    expect(txnsRes.body.data.transactions[0].quantity).toBe(80);

    // Quality inspection becomes locked once parent GRN is posted -> 422
    const patchQiAfterPost = await request(app)
      .patch(`/api/quality-inspections/${inspectionId}`)
      .set('Cookie', actors.wh.cookie)
      .send({ remarks: 'Should be locked post-GRN' });
    expect(patchQiAfterPost.status).toBe(422);

    // Simulated DB error & Invalid/Non-existent ID checks across PO, Dispatch, Gate, GRN, Inspection, Discrepancy
    const missingId = new mongoose.Types.ObjectId();
    for (const [path, cookie] of [
      [`/api/purchase-orders/bad-id`, actors.pm.cookie],
      [`/api/dispatches/bad-id`, actors.pm.cookie],
      [`/api/gate-arrivals/bad-id`, actors.gate.cookie],
      [`/api/goods-receipts/bad-id`, actors.wh.cookie],
      [`/api/quality-inspections/bad-id`, actors.wh.cookie],
      [`/api/discrepancies/bad-id`, actors.wh.cookie],
    ]) {
      expect((await request(app).get(path).set('Cookie', cookie)).status).toBe(400);
    }
    for (const [path, cookie] of [
      [`/api/purchase-orders/${missingId}`, actors.pm.cookie],
      [`/api/dispatches/${missingId}`, actors.pm.cookie],
      [`/api/gate-arrivals/${missingId}`, actors.gate.cookie],
      [`/api/goods-receipts/${missingId}`, actors.wh.cookie],
      [`/api/quality-inspections/${missingId}`, actors.wh.cookie],
      [`/api/discrepancies/${missingId}`, actors.wh.cookie],
    ]) {
      expect((await request(app).get(path).set('Cookie', cookie)).status).toBe(404);
    }

    vi.spyOn(GoodsReceipt, 'countDocuments').mockRejectedValueOnce(new Error('DB timeout'));
    expect((await request(app).get('/api/goods-receipts').set('Cookie', actors.wh.cookie)).status).toBe(500);
    vi.spyOn(PurchaseOrder, 'countDocuments').mockRejectedValueOnce(new Error('DB timeout'));
    expect((await request(app).get('/api/purchase-orders').set('Cookie', actors.pm.cookie)).status).toBe(500);
  }, 30000);

  it('enforces PO rejection & cancellation reason rules cleanly', async () => {
    const poRes = await request(app)
      .post('/api/purchase-orders')
      .set('Cookie', actors.pm.cookie)
      .send({
        poNumber: 'PO-REJ-001',
        supplier: supplierId,
        orderDate: '2026-04-01',
        expectedDeliveryDate: '2026-04-08',
        items: [{ material: materialId, orderedQuantity: 20, unitPrice: 100 }],
      });
    const poId = poRes.body.data.purchaseOrder.id;

    await request(app).post(`/api/purchase-orders/${poId}/submit`).set('Cookie', actors.pm.cookie).send({});

    // Reject without reason -> 400
    expect(
      (
        await request(app)
          .post(`/api/purchase-orders/${poId}/reject`)
          .set('Cookie', actors.plant.cookie)
          .send({})
      ).status
    ).toBe(400);

    const rejRes = await request(app)
      .post(`/api/purchase-orders/${poId}/reject`)
      .set('Cookie', actors.plant.cookie)
      .send({ reason: 'Unit price above approved contract rate' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.purchaseOrder.status).toBe('rejected');
  });
});
