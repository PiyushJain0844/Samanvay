import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const DISCREPANCY_TYPES = Object.freeze([
  'quantity_shortage',
  'quantity_excess',
  'damaged_material',
  'quality_failure',
  'wrong_material',
  'missing_documents',
  'specification_mismatch',
  'other',
]);

export const DISCREPANCY_SEVERITIES = Object.freeze(['low', 'medium', 'high', 'critical']);

export const DISCREPANCY_RESOLUTION_STATUSES = Object.freeze([
  'open',
  'under_review',
  'awaiting_supplier_response',
  'resolved',
  'closed',
]);

export const DISCREPANCY_ALLOWED_TRANSITIONS = Object.freeze({
  open: ['under_review', 'awaiting_supplier_response', 'resolved'],
  under_review: ['awaiting_supplier_response', 'resolved'],
  awaiting_supplier_response: ['under_review', 'resolved'],
  resolved: ['closed'],
  closed: [],
});

const discrepancyHistorySchema = new mongoose.Schema(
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
 * MaterialDiscrepancy model.
 * Preserves original discrepancy metrics and traceability to Supplier & PO.
 */
const materialDiscrepancySchema = new mongoose.Schema(
  {
    discrepancyNumber: {
      type: String,
      required: [true, 'Discrepancy number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    goodsReceipt: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GoodsReceipt',
      default: null,
    },
    grnNumberSnapshot: { type: String, trim: true, uppercase: true, default: '' },
    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: [true, 'Purchase order reference is required.'],
    },
    poNumberSnapshot: { type: String, required: true, trim: true, uppercase: true },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier reference is required.'],
    },
    supplierCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    supplierNameSnapshot: { type: String, required: true, trim: true },
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
    },
    materialCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    materialNameSnapshot: { type: String, required: true, trim: true },
    unitOfMeasurement: { type: String, required: true, trim: true, uppercase: true },
    discrepancyType: {
      type: String,
      required: true,
      lowercase: true,
      enum: DISCREPANCY_TYPES,
    },
    expectedQuantity: { type: Number, required: true, min: 0 },
    actualQuantity: { type: Number, required: true, min: 0 },
    affectedQuantity: { type: Number, required: true, min: 0 },
    severity: {
      type: String,
      required: true,
      lowercase: true,
      enum: DISCREPANCY_SEVERITIES,
      default: 'medium',
    },
    description: {
      type: String,
      required: [true, 'Discrepancy description is required.'],
      trim: true,
      minlength: [5, 'Description must be at least 5 characters.'],
      maxlength: 1000,
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolutionStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: DISCREPANCY_RESOLUTION_STATUSES,
      default: 'open',
    },
    resolutionRemarks: { type: String, trim: true, maxlength: 1000, default: '' },
    resolvedAt: { type: Date, default: null },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    history: { type: [discrepancyHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.MATERIAL_DISCREPANCIES,
  }
);

materialDiscrepancySchema.index(
  { discrepancyNumber: 1 },
  { unique: true, name: 'uniq_discrepancy_number' }
);
materialDiscrepancySchema.index(
  { resolutionStatus: 1, severity: 1 },
  { name: 'idx_discrepancy_status_severity' }
);
materialDiscrepancySchema.index({ supplier: 1, createdAt: -1 }, { name: 'idx_discrepancy_supplier' });
materialDiscrepancySchema.index({ purchaseOrder: 1 }, { name: 'idx_discrepancy_po' });
materialDiscrepancySchema.index({ goodsReceipt: 1 }, { name: 'idx_discrepancy_grn' });

export const MaterialDiscrepancy =
  mongoose.models.MaterialDiscrepancy ||
  mongoose.model('MaterialDiscrepancy', materialDiscrepancySchema);

export default MaterialDiscrepancy;
