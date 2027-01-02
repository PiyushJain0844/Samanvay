import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';
import { PRODUCTION_PRIORITIES } from './ProductionRequirement.js';

export const SHORTAGE_STATUSES = Object.freeze([
  'open',
  'under_review',
  'procurement_initiated',
  'partially_resolved',
  'resolved',
  'closed',
]);

export const ACTIVE_SHORTAGE_STATUSES = Object.freeze([
  'open',
  'under_review',
  'procurement_initiated',
  'partially_resolved',
]);

export const RESOLUTION_ACTIONS = Object.freeze([
  'create_new_po',
  'follow_up_existing_po',
  'track_incoming_dispatch',
  'reallocate_inventory',
  'release_unused_reservation',
  'update_production_planning',
  'manual_resolution',
]);

export const SHORTAGE_ALLOWED_TRANSITIONS = Object.freeze({
  open: ['under_review', 'procurement_initiated', 'partially_resolved'],
  under_review: ['procurement_initiated', 'partially_resolved'],
  procurement_initiated: ['under_review', 'partially_resolved'],
  partially_resolved: ['under_review', 'procurement_initiated'],
  resolved: ['closed'],
  closed: [],
});

const shortageHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, required: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

/**
 * MaterialShortage model.
 * Shortages are driven strictly by actual verified available inventory.
 * Supplier dispatches and unposted GRNs NEVER resolve shortages.
 */
const materialShortageSchema = new mongoose.Schema(
  {
    shortageNumber: {
      type: String,
      required: [true, 'Shortage number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    productionRequirement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductionRequirement',
      required: [true, 'Production requirement reference is required.'],
    },
    requirementNumberSnapshot: { type: String, required: true, trim: true, uppercase: true },
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
    },
    materialCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    materialNameSnapshot: { type: String, required: true, trim: true },
    unitOfMeasurement: { type: String, required: true, trim: true, uppercase: true },
    requiredQuantity: { type: Number, required: true, min: 0 },
    availableQuantity: { type: Number, required: true, min: 0 },
    shortageQuantity: { type: Number, required: true, min: 0 },
    priority: {
      type: String,
      required: true,
      lowercase: true,
      enum: PRODUCTION_PRIORITIES,
      default: 'medium',
    },
    shortageStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: SHORTAGE_STATUSES,
      default: 'open',
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    targetResolutionDate: { type: Date, default: null },
    resolutionAction: {
      type: String,
      lowercase: true,
      enum: [...RESOLUTION_ACTIONS, ''],
      default: '',
    },
    linkedPurchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      default: null,
    },
    linkedPoNumberSnapshot: { type: String, trim: true, uppercase: true, default: '' },
    remarks: { type: String, trim: true, maxlength: 1000, default: '' },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    history: { type: [shortageHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.MATERIAL_SHORTAGES,
  }
);

materialShortageSchema.index(
  { shortageNumber: 1 },
  { unique: true, name: 'uniq_shortage_number' }
);
materialShortageSchema.index(
  { productionRequirement: 1, material: 1 },
  {
    unique: true,
    partialFilterExpression: {
      shortageStatus: { $in: [...ACTIVE_SHORTAGE_STATUSES] },
    },
    name: 'uniq_active_shortage_req_mat',
  }
);
materialShortageSchema.index(
  { shortageStatus: 1, priority: 1 },
  { name: 'idx_shortage_status_priority' }
);
materialShortageSchema.index(
  { shortageStatus: 1, createdAt: -1 },
  { name: 'idx_shortage_status_created' }
);
materialShortageSchema.index({ linkedPurchaseOrder: 1 }, { name: 'idx_shortage_linked_po' });

export const MaterialShortage =
  mongoose.models.MaterialShortage ||
  mongoose.model('MaterialShortage', materialShortageSchema);

export default MaterialShortage;
