import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../app.js';
import { env } from '../config/env.js';
import { USER_ROLES } from '../config/roles.js';
import { User } from '../models/User.js';
import { Notification, NOTIFICATION_TYPES } from '../models/Notification.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { emitNotificationsForRoles } from '../services/notificationService.js';
import { submitPurchaseOrder } from '../services/purchaseOrderService.js';
import { createGateArrival } from '../services/gateVerificationService.js';
import { createDiscrepancy } from '../services/discrepancyService.js';
import { checkAndEmitLowStockNotification } from '../services/inventoryService.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../utils/jwt.js';

const TEST_SECRET = 'notifications-test-secret-key-32-chars';

function makeUser(role = USER_ROLES.PURCHASE_MANAGER, id = new mongoose.Types.ObjectId()) {
  return {
    _id: id,
    id: String(id),
    fullName: `${role} User`,
    email: `${role}-${String(id).slice(-4)}@samanvay.example`,
    role,
    isActive: true,
    tokenVersion: 0,
  };
}

function mockFindChain(items) {
  return {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(items),
  };
}

describe('In-App Notification System', () => {
  const originalSecret = env.JWT_SECRET;

  beforeEach(() => {
    env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.JWT_SECRET = originalSecret;
  });

  it('defines all 15 required notification types on the Notification model', () => {
    expect(NOTIFICATION_TYPES).toEqual(
      expect.arrayContaining([
        'purchase_order_created',
        'purchase_order_approval_required',
        'purchase_order_approved',
        'purchase_order_rejected',
        'dispatch_created',
        'dispatch_delayed',
        'vehicle_arrived',
        'gate_verification_required',
        'goods_receipt_pending',
        'quality_discrepancy',
        'inventory_low_stock',
        'material_shortage',
        'production_ready',
        'production_not_ready',
        'system_alert',
      ])
    );
    expect(NOTIFICATION_TYPES).toHaveLength(15);
  });

  it('rejects unauthenticated requests to notification endpoints with 401', async () => {
    const res = await request(app).get('/api/notifications');
    expect(res.status).toBe(401);

    const badgeRes = await request(app).get('/api/notifications/unread-count');
    expect(badgeRes.status).toBe(401);
  });

  it('lists only authenticated user notifications with filters, pagination, and unread count', async () => {
    const user = makeUser(USER_ROLES.PRODUCTION_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(user);
    const token = signAuthToken(user);

    const sampleNotifs = [
      {
        _id: new mongoose.Types.ObjectId(),
        recipient: user._id,
        title: 'Material Shortage: MAT-001',
        message: 'Steel plates short by 40 KG.',
        notificationType: 'material_shortage',
        module: 'shortages',
        referenceId: new mongoose.Types.ObjectId(),
        priority: 'high',
        isRead: false,
        readAt: null,
        createdAt: new Date('2026-03-08T10:00:00.000Z'),
      },
    ];

    const findSpy = vi.spyOn(Notification, 'find').mockReturnValue(mockFindChain(sampleNotifs));
    vi.spyOn(Notification, 'countDocuments')
      .mockResolvedValueOnce(1) // filtered total
      .mockResolvedValueOnce(3); // unreadCount

    const res = await request(app)
      .get('/api/notifications?isRead=false&module=shortages&priority=high&page=1&limit=10')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.notifications).toHaveLength(1);
    expect(res.body.data.notifications[0].title).toBe('Material Shortage: MAT-001');
    expect(res.body.data.unreadCount).toBe(3);
    expect(findSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: user.id,
        isRead: false,
        module: 'shortages',
        priority: 'high',
      })
    );
  });

  it('returns unread notification count for current user', async () => {
    const user = makeUser(USER_ROLES.GATE_STAFF);
    vi.spyOn(User, 'findById').mockResolvedValue(user);
    const token = signAuthToken(user);

    vi.spyOn(Notification, 'countDocuments').mockResolvedValue(7);

    const res = await request(app)
      .get('/api/notifications/unread-count')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(200);
    expect(res.body.data.unreadCount).toBe(7);
  });

  it('enforces ownership on PATCH /api/notifications/:id/read (403 for other user)', async () => {
    const currentUser = makeUser(USER_ROLES.WAREHOUSE_STAFF);
    const otherUserId = new mongoose.Types.ObjectId();
    const notifId = new mongoose.Types.ObjectId();

    vi.spyOn(User, 'findById').mockResolvedValue(currentUser);
    const token = signAuthToken(currentUser);

    vi.spyOn(Notification, 'findById').mockResolvedValue({
      _id: notifId,
      recipient: otherUserId,
      title: 'Private Alert',
      isRead: false,
    });

    const res = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('marks owned notification as read and updates unread count', async () => {
    const currentUser = makeUser(USER_ROLES.WAREHOUSE_STAFF);
    const notifId = new mongoose.Types.ObjectId();

    vi.spyOn(User, 'findById').mockResolvedValue(currentUser);
    const token = signAuthToken(currentUser);

    const doc = {
      _id: notifId,
      recipient: currentUser._id,
      title: 'Goods Receipt Pending',
      message: 'Gate entry GE-100 forwarded.',
      notificationType: 'goods_receipt_pending',
      module: 'goods_receipts',
      priority: 'high',
      isRead: false,
      readAt: null,
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(Notification, 'findById').mockResolvedValue(doc);
    vi.spyOn(Notification, 'countDocuments').mockResolvedValue(2);

    const res = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(200);
    expect(doc.save).toHaveBeenCalledTimes(1);
    expect(doc.isRead).toBe(true);
    expect(res.body.data.notification.isRead).toBe(true);
    expect(res.body.data.unreadCount).toBe(2);
  });

  it('marks all unread notifications for the user as read via PATCH /read-all', async () => {
    const currentUser = makeUser(USER_ROLES.PLANT_MANAGER);
    vi.spyOn(User, 'findById').mockResolvedValue(currentUser);
    const token = signAuthToken(currentUser);

    const updateSpy = vi
      .spyOn(Notification, 'updateMany')
      .mockResolvedValue({ modifiedCount: 4 });

    const res = await request(app)
      .patch('/api/notifications/read-all')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      { recipient: currentUser.id, isRead: false },
      expect.objectContaining({ $set: expect.objectContaining({ isRead: true }) })
    );
    expect(res.body.data).toEqual({ modifiedCount: 4, unreadCount: 0 });
  });

  it('emits role-targeted notifications and prevents duplicates via eventBaseKey', async () => {
    const plantId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const actorId = new mongoose.Types.ObjectId();

    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([
        { _id: plantId },
        { _id: adminId },
        { _id: actorId },
      ]),
    });

    const findOneSpy = vi
      .spyOn(Notification, 'findOne')
      .mockResolvedValueOnce(null) // plantId not yet notified
      .mockResolvedValueOnce({ _id: new mongoose.Types.ObjectId() }); // adminId already has eventKey

    const createSpy = vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));

    const emitted = await emitNotificationsForRoles({
      roles: [USER_ROLES.ADMIN, USER_ROLES.PLANT_MANAGER],
      excludeUserId: actorId,
      title: 'Approval Required: PO-2026-01',
      message: 'Submitted for approval.',
      notificationType: 'purchase_order_approval_required',
      module: 'purchase_orders',
      priority: 'high',
      eventBaseKey: 'po:approval-req:123',
    });

    expect(findOneSpy).toHaveBeenCalledTimes(2);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: String(plantId),
        eventKey: `po:approval-req:123:${plantId}`,
      })
    );
    expect(emitted).toHaveLength(1);
  });

  it('triggers notification on Purchase Order submission for Admin and Plant Managers', async () => {
    const poId = new mongoose.Types.ObjectId();
    const submitter = makeUser(USER_ROLES.PURCHASE_MANAGER);
    const plantMgrId = new mongoose.Types.ObjectId();

    vi.spyOn(PurchaseOrder, 'findById').mockResolvedValue({
      _id: poId,
      poNumber: 'PO-2026-999',
      supplierNameSnapshot: 'Bharat Steel',
      status: 'draft',
    });
    vi.spyOn(PurchaseOrder, 'findOneAndUpdate').mockResolvedValue({
      _id: poId,
      poNumber: 'PO-2026-999',
      supplierNameSnapshot: 'Bharat Steel',
      status: 'pending_approval',
      submittedAt: new Date('2026-03-08T11:00:00.000Z'),
      items: [],
      history: [],
    });
    vi.spyOn(PurchaseOrderEvent, 'create').mockResolvedValue({});
    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: plantMgrId }]),
    });
    vi.spyOn(Notification, 'findOne').mockResolvedValue(null);
    const notifSpy = vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));

    await submitPurchaseOrder(String(poId), submitter, { comment: 'Please approve' });

    expect(notifSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: String(plantMgrId),
        notificationType: 'purchase_order_approval_required',
        module: 'purchase_orders',
      })
    );
  });

  it('triggers vehicle arrival and discrepancy notifications from Gate & Warehouse workflows', async () => {
    const gateStaff = makeUser(USER_ROLES.GATE_STAFF);
    const dispatchId = new mongoose.Types.ObjectId();
    const arrivalId = new mongoose.Types.ObjectId();
    const poId = new mongoose.Types.ObjectId();
    const supplierId = new mongoose.Types.ObjectId();
    const warehouseUserId = new mongoose.Types.ObjectId();

    vi.spyOn(GateArrival, 'findOne').mockResolvedValue(null);
    vi.spyOn(SupplierDispatch, 'findById').mockResolvedValue({
      _id: dispatchId,
      dispatchNumber: 'DSP-500',
      purchaseOrder: poId,
      poNumberSnapshot: 'PO-500',
      supplier: supplierId,
      supplierCodeSnapshot: 'SUP-5',
      supplierNameSnapshot: 'Apex Alloys',
      vehicleNumber: 'MH12AB9999',
      dispatchStatus: 'in_transit',
      items: [],
      history: [],
      save: vi.fn().mockResolvedValue(true),
    });
    vi.spyOn(GateArrival, 'create').mockResolvedValue({
      _id: arrivalId,
      gateEntryNumber: 'GE-500',
      dispatch: dispatchId,
      purchaseOrder: poId,
      supplier: supplierId,
      supplierNameSnapshot: 'Apex Alloys',
      vehicleNumber: 'MH12AB9999',
      arrivalTime: new Date(),
      status: 'arrived',
      verificationStatus: 'pending',
    });

    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: warehouseUserId }]),
    });
    vi.spyOn(Notification, 'findOne').mockResolvedValue(null);
    const notifSpy = vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));

    await createGateArrival(
      {
        gateEntryNumber: 'GE-500',
        dispatch: String(dispatchId),
        vehicleNumber: 'MH12AB9999',
      },
      gateStaff
    );

    const createdTypes = notifSpy.mock.calls.map((c) => c[0].notificationType);
    expect(createdTypes).toContain('vehicle_arrived');
    expect(createdTypes).toContain('gate_verification_required');

    // Also verify discrepancy notification
    const matId = new mongoose.Types.ObjectId();
    const grnId = new mongoose.Types.ObjectId();
    vi.spyOn(MaterialDiscrepancy, 'findOne').mockResolvedValue(null);
    vi.spyOn(GoodsReceipt, 'findById').mockResolvedValue({
      _id: grnId,
      grnNumber: 'GRN-500',
      purchaseOrder: poId,
      poNumberSnapshot: 'PO-500',
      supplier: supplierId,
      supplierCodeSnapshot: 'SUP-5',
      supplierNameSnapshot: 'Apex Alloys',
      items: [
        {
          material: matId,
          materialCodeSnapshot: 'MAT-50',
          materialNameSnapshot: 'Copper Coil',
          unitOfMeasurement: 'KG',
        },
      ],
    });
    vi.spyOn(MaterialDiscrepancy, 'create').mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
      discrepancyNumber: 'DSC-500',
      goodsReceipt: grnId,
      grnNumberSnapshot: 'GRN-500',
      poNumberSnapshot: 'PO-500',
      materialNameSnapshot: 'Copper Coil',
      discrepancyType: 'damaged_material',
      severity: 'high',
      resolutionStatus: 'open',
    });

    await createDiscrepancy(
      {
        discrepancyNumber: 'DSC-500',
        goodsReceipt: String(grnId),
        material: String(matId),
        discrepancyType: 'damaged_material',
        expectedQuantity: 100,
        actualQuantity: 85,
        affectedQuantity: 15,
        severity: 'high',
        description: 'Outer packaging crushed on arrival.',
      },
      gateStaff
    );

    expect(notifSpy.mock.calls.map((c) => c[0].notificationType)).toContain('quality_discrepancy');
  });

  it('triggers low-stock alert when available inventory drops at or below reorder/minimum threshold', async () => {
    const whUserId = new mongoose.Types.ObjectId();
    const matId = new mongoose.Types.ObjectId();

    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: whUserId }]),
    });
    vi.spyOn(Notification, 'findOne').mockResolvedValue(null);
    const notifSpy = vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
    }));

    const emitted = await checkAndEmitLowStockNotification({
      material: {
        _id: matId,
        materialCode: 'MAT-LOW',
        materialName: 'Titanium Fastener',
        unitOfMeasurement: 'PCS',
        reorderLevel: 50,
        minimumStockLevel: 20,
      },
      warehouseLocation: 'MAIN',
      availableQuantity: 15,
    });

    expect(emitted).toHaveLength(1);
    expect(notifSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        notificationType: 'inventory_low_stock',
        priority: 'urgent',
        module: 'inventory',
      })
    );
  });
});
