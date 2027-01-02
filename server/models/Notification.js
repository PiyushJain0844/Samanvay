import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const NOTIFICATION_TYPES = Object.freeze([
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
]);

export const NOTIFICATION_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);

export const NOTIFICATION_MODULES = Object.freeze([
  'purchase_orders',
  'dispatches',
  'gate_arrivals',
  'goods_receipts',
  'discrepancies',
  'inventory',
  'production',
  'shortages',
  'system',
]);

/**
 * In-app Notification model scoped strictly to an individual recipient User.
 * Unique sparse `eventKey` prevents duplicate notifications for repeated events.
 */
const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Notification recipient is required.'],
    },
    title: {
      type: String,
      required: [true, 'Notification title is required.'],
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: [true, 'Notification message is required.'],
      trim: true,
      maxlength: 600,
    },
    notificationType: {
      type: String,
      required: true,
      lowercase: true,
      enum: NOTIFICATION_TYPES,
    },
    module: {
      type: String,
      required: true,
      lowercase: true,
      enum: NOTIFICATION_MODULES,
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    priority: {
      type: String,
      required: true,
      lowercase: true,
      enum: NOTIFICATION_PRIORITIES,
      default: 'medium',
    },
    isRead: {
      type: Boolean,
      required: true,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    eventKey: {
      type: String,
      trim: true,
      maxlength: 200,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.NOTIFICATIONS,
  }
);

notificationSchema.index(
  { recipient: 1, isRead: 1, createdAt: -1 },
  { name: 'idx_notif_recipient_read_date' }
);
notificationSchema.index(
  { recipient: 1, notificationType: 1, createdAt: -1 },
  { name: 'idx_notif_recipient_type_date' }
);
notificationSchema.index(
  { eventKey: 1 },
  { unique: true, sparse: true, name: 'uniq_notif_event_key' }
);

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

export default Notification;
