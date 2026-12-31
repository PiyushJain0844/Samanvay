import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'po-workflow-test-secret-key-32-chars-minimum';

function makeAuthUser(role, id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    fullName: `${role} User`,
    email: `${role}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function makePoDoc(overrides = {}) {
  const _id = overrides._id || new mongoose.Types.ObjectId();
  return {
    _id,
    poNumber: 'PO-2026-0077',
    revisionNumber: 1,
    supplier: new mongoose.Types.ObjectId(),
    supplierCodeSnapshot: 'SUP-001',
    supplierNameSnapshot: 'Bharat Steel Works',
    orderDate: new Date('2026-03-01'),
    expectedDeliveryDate: new Date('2026-03-10'),
    deliveryAddress: 'Plant Gate 1',
    items: [
      {
        _id: new mongoose.Types.ObjectId(),
        material: new mongoose.Types.ObjectId(),
        materialCodeSnapshot: 'RM-STEEL-12',
        materialNameSnapshot: 'Mild Steel Rod',
        orderedQuantity: 10,
        dispatchedQuantity: 0,
        receivedQuantity: 0,
        acceptedQuantity: 0,
        unitOfMeasurement: 'KG',
        unitPrice: 100,
        taxPercentage: 18,
        lineSubtotal: 1000,
        lineTaxAmount: 180,
        lineTotal: 1180,
      },
    ],
    subtotal: 1000,
    taxAmount: 180,
    totalAmount: 1180,
    status: 'draft',
    createdBy: new mongoose.Types.ObjectId(),
    updatedBy: new mongoose.Types.ObjectId(),
    submittedBy: null,
    submittedAt: null,
    approvedBy: null,
    approvedAt: null,
    rejectedBy: null,
    rejectedAt: null,
    rejectionReason: '',
    cancelledBy: null,
    cancelledAt: null,
    cancellationReason: '',
    history: [],
    save: vi.fn(async function save() {
      return this;
    }),
    ...overrides,
  };
}

describe('Purchase Order Approval & Lifecycle Workflow', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('blocks bypassing workflow via PATCH /api/purchase-orders/:id with status field', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);

    const res = await request(app)
      .patch(`/api/purchase-orders/${new mongoose.Types.ObjectId()}`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ status: 'approved' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('submits draft -> pending_approval and records persistent workflow event', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const po = makePoDoc({ status: 'draft', createdBy: pm._id });
    const updatedPo = makePoDoc({ ...po, status: 'pending_approval', submittedBy: pm._id });

    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValueOnce(updatedPo);
    const eventSpy = vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValueOnce({});

    const res = await request(app)
      .post(`/api/purchase-orders/${po._id}/submit`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({ comment: 'Ready for review' });

    expect(res.status).toBe(200);
    expect(res.body.data.purchaseOrder.status).toBe('pending_approval');
    expect(eventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        purchaseOrder: po._id,
        action: 'PO_SUBMITTED',
        previousStatus: 'draft',
        newStatus: 'pending_approval',
        reason: 'Ready for review',
      })
    );
  });

  it('blocks self-approval (403) and unauthorized purchase_manager approval (403)', async () => {
    const selfAdmin = makeAuthUser(USER_ROLES.ADMIN);
    const po = makePoDoc({
      status: 'pending_approval',
      createdBy: selfAdmin._id,
      submittedBy: selfAdmin._id,
    });

    vi.spyOn(User, 'findById').mockResolvedValueOnce(selfAdmin);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    const selfRes = await request(app)
      .post(`/api/purchase-orders/${po._id}/approve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(selfAdmin)}`)
      .send({});
    expect(selfRes.status).toBe(403);
    expect(selfRes.body.code).toBe('SELF_APPROVAL_FORBIDDEN');

    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    const pmRes = await request(app)
      .post(`/api/purchase-orders/${po._id}/approve`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`)
      .send({});
    expect(pmRes.status).toBe(403);
  });

  it('approves PO atomically for distinct plant_manager and rejects concurrent double-approve (409)', async () => {
    const approver = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const po = makePoDoc({ status: 'pending_approval' });
    const approvedPo = makePoDoc({ ...po, status: 'approved', approvedBy: approver._id });

    vi.spyOn(User, 'findById').mockResolvedValue(approver);
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValue(po);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate')
      .mockResolvedValueOnce(approvedPo)
      .mockResolvedValueOnce(null);
    const eventSpy = vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValue({});

    const [first, second] = await Promise.all([
      request(app)
        .post(`/api/purchase-orders/${po._id}/approve`)
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(approver)}`)
        .send({ comment: 'Approved' }),
      request(app)
        .post(`/api/purchase-orders/${po._id}/approve`)
        .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(approver)}`)
        .send({ comment: 'Duplicate approve' }),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(eventSpy).toHaveBeenCalledTimes(1);
  });

  it('requires reason for rejection and cancellation', async () => {
    const plant = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const po = makePoDoc({ status: 'pending_approval' });
    vi.spyOn(User, 'findById').mockResolvedValue(plant);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(plant)}`;

    const missingReject = await request(app)
      .post(`/api/purchase-orders/${po._id}/reject`)
      .set('Cookie', cookie)
      .send({});
    expect(missingReject.status).toBe(400);

    const rejectedPo = makePoDoc({ ...po, status: 'rejected', rejectionReason: 'Price too high' });
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(po);
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValueOnce(rejectedPo);
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValueOnce({});

    const okReject = await request(app)
      .post(`/api/purchase-orders/${po._id}/reject`)
      .set('Cookie', cookie)
      .send({ reason: 'Price too high' });
    expect(okReject.status).toBe(200);
    expect(okReject.body.data.purchaseOrder.status).toBe('rejected');

    // Cancellation missing reason
    const missingCancel = await request(app)
      .post(`/api/purchase-orders/${po._id}/cancel`)
      .set('Cookie', cookie)
      .send({ reason: 'no' });
    expect(missingCancel.status).toBe(400);
  });

  it('rejects invalid transitions and blocks cancelling PO with dispatch activity', async () => {
    const plant = makeAuthUser(USER_ROLES.PLANT_MANAGER);
    const cookie = `${AUTH_COOKIE_NAME}=${signAuthToken(plant)}`;
    vi.spyOn(User, 'findById').mockResolvedValue(plant);

    // Cannot approve a draft PO directly
    const draftPo = makePoDoc({ status: 'draft' });
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(draftPo);
    const badApprove = await request(app)
      .post(`/api/purchase-orders/${draftPo._id}/approve`)
      .set('Cookie', cookie)
      .send({});
    expect(badApprove.status).toBe(422);
    expect(badApprove.body.code).toBe('INVALID_STATE_TRANSITION');

    // Cannot cancel approved PO that already has dispatched qty
    const activePo = makePoDoc({
      status: 'approved',
      items: [{ ...makePoDoc().items[0], dispatchedQuantity: 5 }],
    });
    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValueOnce(activePo);
    const blockedCancel = await request(app)
      .post(`/api/purchase-orders/${activePo._id}/cancel`)
      .set('Cookie', cookie)
      .send({ reason: 'Trying to cancel active order' });
    expect(blockedCancel.status).toBe(422);
    expect(blockedCancel.body.code).toBe('PO_HAS_FULFILLMENT_ACTIVITY');
  });

  it('returns persistent PurchaseOrderEvent history from GET /api/purchase-orders/:id/history', async () => {
    const pm = makeAuthUser(USER_ROLES.PURCHASE_MANAGER);
    const po = makePoDoc();
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pm);
    vi.spyOn(PurchaseOrder, 'findById').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(po),
    });
    vi.spyOn(PurchaseOrderEvent, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValueOnce([
        {
          _id: new mongoose.Types.ObjectId(),
          action: 'PO_APPROVED',
          previousStatus: 'pending_approval',
          newStatus: 'approved',
          performedBy: new mongoose.Types.ObjectId(),
          actorName: 'Plant Manager',
          actorRole: 'plant_manager',
          reason: 'Verified budget',
          timestamp: new Date('2026-03-02T10:00:00.000Z'),
        },
      ]),
    });

    const res = await request(app)
      .get(`/api/purchase-orders/${po._id}/history`)
      .set('Cookie', `${AUTH_COOKIE_NAME}=${signAuthToken(pm)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.history[0].action).toBe('PO_APPROVED');
    expect(res.body.data.history[0].previousStatus).toBe('pending_approval');
    expect(res.body.data.history[0].newStatus).toBe('approved');
  });
});
