import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const GATE_ARRIVAL_STATUSES = Object.freeze([
  'arrived',
  'verified',
  'discrepancy_found',
  'forwarded_to_warehouse',
  'rejected',
  'completed',
]);

export const GATE_VERIFICATION_STATUSES = Object.freeze([
  'pending',
  'verified',
  'discrepancy_found',
  'rejected',
]);

/**
 * GateArrival model.
 * IMPORTANT (BR-03): Gate arrival and verification NEVER increase inventory.
 */
const gateArrivalSchema = new mongoose.Schema(
  {
    gateEntryNumber: {
      type: String,
      required: [true, 'Gate entry number is required.'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Gate entry number cannot exceed 40 characters.'],
    },
    dispatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SupplierDispatch',
      default: null,
    },
    dispatchNumberSnapshot: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: [true, 'Purchase order reference is required.'],
    },
    poNumberSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier reference is required.'],
    },
    supplierCodeSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    supplierNameSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 30,
    },
    driverName: { type: String, trim: true, maxlength: 100, default: '' },
    driverPhone: { type: String, trim: true, maxlength: 25, default: '' },
    expectedPackages: { type: Number, min: 0, default: 0 },
    arrivalTime: { type: Date, required: true, default: Date.now },
    dockAssigned: { type: String, trim: true, maxlength: 40, default: '' },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: GATE_ARRIVAL_STATUSES,
      default: 'arrived',
    },
    verificationStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: GATE_VERIFICATION_STATUSES,
      default: 'pending',
    },
    latestVerification: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GateVerification',
      default: null,
    },
    forwardedToWarehouseAt: { type: Date, default: null },
    forwardedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    remarks: { type: String, trim: true, maxlength: 1000, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.GATE_ARRIVALS,
  }
);

gateArrivalSchema.index({ gateEntryNumber: 1 }, { unique: true, name: 'uniq_gate_entry_number' });
gateArrivalSchema.index({ status: 1, arrivalTime: -1 }, { name: 'idx_gate_status_arrival' });
gateArrivalSchema.index({ verificationStatus: 1 }, { name: 'idx_gate_verification_status' });
gateArrivalSchema.index({ dispatch: 1 }, { name: 'idx_gate_dispatch' });
gateArrivalSchema.index({ purchaseOrder: 1 }, { name: 'idx_gate_po' });

export const GateArrival =
  mongoose.models.GateArrival || mongoose.model('GateArrival', gateArrivalSchema);

export default GateArrival;
