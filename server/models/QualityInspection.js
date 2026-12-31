import mongoose from 'mongoose';
import { baseSchemaOptions } from '../utils/dbHelpers.js';

export const INSPECTION_TYPES = Object.freeze([
  'incoming',
  'visual',
  'dimensional',
  'laboratory',
  'sampling',
  'functional',
  'other',
]);

export const INSPECTION_RESULTS = Object.freeze([
  'pending',
  'passed',
  'partially_passed',
  'failed',
]);

const defectDetailSchema = new mongoose.Schema(
  {
    defectType: { type: String, required: true, trim: true, maxlength: 80 },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: [5, 'Defect description must be at least 5 characters.'],
      maxlength: 500,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
    },
    quantity: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const inspectionHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    previousResult: { type: String, default: null },
    newResult: { type: String, required: true },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

/**
 * QualityInspection model linked to GoodsReceipt and Material.
 * IMPORTANT: Quality inspection NEVER independently posts inventory.
 */
const qualityInspectionSchema = new mongoose.Schema(
  {
    inspectionNumber: {
      type: String,
      required: [true, 'Inspection number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    goodsReceipt: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GoodsReceipt',
      required: [true, 'Goods receipt reference is required.'],
    },
    grnNumberSnapshot: { type: String, required: true, trim: true, uppercase: true },
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
    },
    materialCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    materialNameSnapshot: { type: String, required: true, trim: true },
    unitOfMeasurement: { type: String, required: true, trim: true, uppercase: true },
    receivedQuantitySnapshot: { type: Number, required: true, min: 0 },
    inspectedQuantity: {
      type: Number,
      required: [true, 'Inspected quantity is required.'],
      min: [0.0001, 'Inspected quantity must be greater than zero.'],
    },
    acceptedQuantity: { type: Number, required: true, min: 0 },
    rejectedQuantity: { type: Number, required: true, default: 0, min: 0 },
    damagedQuantity: { type: Number, required: true, default: 0, min: 0 },
    inspectionType: {
      type: String,
      required: true,
      lowercase: true,
      enum: INSPECTION_TYPES,
      default: 'incoming',
    },
    inspectionCriteria: {
      type: [String],
      default: [],
    },
    inspectionResult: {
      type: String,
      required: true,
      lowercase: true,
      enum: INSPECTION_RESULTS,
      default: 'pending',
    },
    inspector: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    inspectionDate: { type: Date, required: true, default: Date.now },
    remarks: { type: String, trim: true, maxlength: 1000, default: '' },
    defectDetails: { type: [defectDetailSchema], default: [] },
    evidenceReferences: { type: [String], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    history: { type: [inspectionHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: 'qualityInspections',
  }
);

qualityInspectionSchema.index(
  { inspectionNumber: 1 },
  { unique: true, name: 'uniq_inspection_number' }
);
qualityInspectionSchema.index(
  { goodsReceipt: 1, material: 1 },
  { unique: true, name: 'uniq_inspection_grn_material' }
);
qualityInspectionSchema.index(
  { inspectionResult: 1, inspectionDate: -1 },
  { name: 'idx_inspection_result_date' }
);

export const QualityInspection =
  mongoose.models.QualityInspection ||
  mongoose.model('QualityInspection', qualityInspectionSchema);

export default QualityInspection;
