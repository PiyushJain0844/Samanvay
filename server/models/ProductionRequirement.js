import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const PRODUCTION_STATUSES = Object.freeze([
  'draft',
  'submitted',
  'approved',
  'material_pending',
  'ready_for_production',
  'in_progress',
  'completed',
  'cancelled',
]);

export const PRODUCTION_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);

const materialRequirementSchema = new mongoose.Schema(
  {
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
    },
    materialCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    materialNameSnapshot: { type: String, required: true, trim: true },
    requiredQuantity: {
      type: Number,
      required: [true, 'Required quantity is required.'],
      min: [0.0001, 'Required quantity must be greater than zero.'],
    },
    unitOfMeasurement: { type: String, required: true, trim: true, uppercase: true },
    reservedQuantity: { type: Number, default: 0, min: 0 },
    consumedQuantity: { type: Number, default: 0, min: 0 },
    shortageQuantity: { type: Number, default: 0, min: 0 },
    remarks: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: true }
);

const requirementHistorySchema = new mongoose.Schema(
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
 * ProductionRequirement model.
 * IMPORTANT: Creating or approving production requirements NEVER creates inventory.
 */
const productionRequirementSchema = new mongoose.Schema(
  {
    requirementNumber: {
      type: String,
      required: [true, 'Requirement number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    productionOrderNumber: {
      type: String,
      required: [true, 'Production order number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    productName: {
      type: String,
      required: [true, 'Product name is required.'],
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    productionLine: { type: String, trim: true, maxlength: 80, default: '' },
    plannedStartDate: { type: Date, required: [true, 'Planned start date is required.'] },
    plannedEndDate: { type: Date, required: [true, 'Planned end date is required.'] },
    plannedProductionQuantity: {
      type: Number,
      required: [true, 'Planned production quantity is required.'],
      min: [0.0001, 'Planned production quantity must be greater than zero.'],
    },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: PRODUCTION_STATUSES,
      default: 'draft',
    },
    priority: {
      type: String,
      required: true,
      lowercase: true,
      enum: PRODUCTION_PRIORITIES,
      default: 'medium',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    materialRequirements: {
      type: [materialRequirementSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one material requirement is required.',
      },
    },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    history: { type: [requirementHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.PRODUCTION_REQUIREMENTS,
  }
);

productionRequirementSchema.index(
  { requirementNumber: 1 },
  { unique: true, name: 'uniq_production_req_number' }
);
productionRequirementSchema.index(
  { status: 1, plannedStartDate: 1 },
  { name: 'idx_prod_req_status_start' }
);
productionRequirementSchema.index({ priority: 1 }, { name: 'idx_prod_req_priority' });
productionRequirementSchema.index(
  { 'materialRequirements.material': 1 },
  { name: 'idx_prod_req_materials' }
);
productionRequirementSchema.index(
  { productionOrderNumber: 1 },
  { name: 'idx_prod_req_po_number' }
);

export const ProductionRequirement =
  mongoose.models.ProductionRequirement ||
  mongoose.model('ProductionRequirement', productionRequirementSchema);

export default ProductionRequirement;
