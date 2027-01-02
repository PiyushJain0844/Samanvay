import mongoose from 'mongoose';
import { COLLECTION_NAMES } from '../utils/dbHelpers.js';

export const AUDIT_EVENT_TYPES = Object.freeze([
  'auth',
  'user_management',
  'procurement',
  'dispatch_gate',
  'warehouse',
  'inventory',
  'production',
  'system',
]);

export const AUDIT_MODULES = Object.freeze([
  'auth',
  'users',
  'suppliers',
  'materials',
  'purchase_orders',
  'dispatches',
  'gate_arrivals',
  'goods_receipts',
  'quality_inspections',
  'discrepancies',
  'inventory',
  'production',
  'shortages',
  'settings',
  'system',
]);

const auditLogSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      required: true,
      enum: AUDIT_EVENT_TYPES,
      index: true,
    },
    module: {
      type: String,
      required: true,
      enum: AUDIT_MODULES,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxLength: 80,
      index: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: COLLECTION_NAMES.USERS,
      default: null,
      index: true,
    },
    userRole: {
      type: String,
      trim: true,
      default: 'anonymous',
    },
    actorName: {
      type: String,
      trim: true,
      default: '',
    },
    actorEmail: {
      type: String,
      trim: true,
      default: '',
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
      maxLength: 80,
    },
    entityId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    entityReference: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    previousValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    newValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxLength: 1000,
    },
    ipAddress: {
      type: String,
      trim: true,
      default: null,
    },
    userAgent: {
      type: String,
      trim: true,
      maxLength: 500,
      default: null,
    },
    requestId: {
      type: String,
      trim: true,
      default: null,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    strict: true,
    versionKey: false,
    collection: COLLECTION_NAMES.AUDIT_LOGS,
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
    toObject: { virtuals: true },
  }
);

auditLogSchema.index({ module: 1, timestamp: -1 }, { name: 'idx_audit_module_ts' });
auditLogSchema.index({ performedBy: 1, timestamp: -1 }, { name: 'idx_audit_actor_ts' });
auditLogSchema.index({ action: 1, timestamp: -1 }, { name: 'idx_audit_action_ts' });
auditLogSchema.index({ entityReference: 1, timestamp: -1 }, { name: 'idx_audit_ref_ts' });

// Append-only immutability protection: audit history cannot be altered or deleted
const IMMUTABLE_OPERATIONS = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];

for (const op of IMMUTABLE_OPERATIONS) {
  auditLogSchema.pre(op, function blockMutation() {
    throw new Error('AuditLog records are append-only and cannot be modified or deleted.');
  });
}

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
