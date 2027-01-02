import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const GATE_ARRIVAL_STATUSES = Object.freeze([
  'arrived',
  'verification_pending',
  'verification_completed',
  'verified',
  'discrepancy_found',
  'sent_to_warehouse',
  'forwarded_to_warehouse',
  'rejected',
  'rejected_at_gate',
  'completed',
]);

export const GATE_VERIFICATION_STATUSES = Object.freeze([
  'pending',
  'verified',
  'discrepancy_found',
  'rejected',
]);

export const ARRIVAL_WORKFLOW_STATUSES = Object.freeze([
  'arrived',
  'verification_pending',
  'verification_completed',
  'sent_to_warehouse',
  'rejected_at_gate',
]);

const arrivalHistorySchema = new mongoose.Schema(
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
 * GateArrival model.
 * IMPORTANT (BR-03): Gate arrival and verification NEVER increase inventory
 * and cannot mark material as warehouse-verified.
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
      required: [true, 'Supplier dispatch reference is required.'],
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
    arrivalDateTime: { type: Date, required: true, default: Date.now },
    gateStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    dockAssigned: { type: String, trim: true, maxlength: 40, default: '' },
    securityRemarks: { type: String, trim: true, maxlength: 1000, default: '' },
    vehicleCondition: { type: String, trim: true, maxlength: 300, default: 'good' },
    documentReferences: {
      invoiceNumber: { type: String, trim: true, maxlength: 60, default: '' },
      challanNumber: { type: String, trim: true, maxlength: 60, default: '' },
      eWayBillNumber: { type: String, trim: true, maxlength: 60, default: '' },
      lrNumber: { type: String, trim: true, maxlength: 60, default: '' },
    },
    isPartialDelivery: { type: Boolean, default: false },
    arrivalStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: ARRIVAL_WORKFLOW_STATUSES,
      default: 'arrived',
    },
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
    history: { type: [arrivalHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.GATE_ARRIVALS,
  }
);

gateArrivalSchema.index({ gateEntryNumber: 1 }, { unique: true, name: 'uniq_gate_entry_number' });
gateArrivalSchema.index({ status: 1, arrivalTime: -1 }, { name: 'idx_gate_status_arrival' });
gateArrivalSchema.index({ arrivalStatus: 1, arrivalDateTime: -1 }, { name: 'idx_gate_arrival_status_dt' });
gateArrivalSchema.index({ supplier: 1, arrivalDateTime: -1 }, { name: 'idx_gate_supplier_arrival' });
gateArrivalSchema.index({ verificationStatus: 1 }, { name: 'idx_gate_verification_status' });
gateArrivalSchema.index({ dispatch: 1 }, { name: 'idx_gate_dispatch' });
gateArrivalSchema.index({ purchaseOrder: 1 }, { name: 'idx_gate_po' });
gateArrivalSchema.index({ vehicleNumber: 1, arrivalDateTime: -1 }, { name: 'idx_gate_vehicle_dt' });

export const GateArrival =
  mongoose.models.GateArrival || mongoose.model('GateArrival', gateArrivalSchema);

export default GateArrival;
