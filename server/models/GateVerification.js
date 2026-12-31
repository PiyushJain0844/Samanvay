import mongoose from 'mongoose';
import { baseSchemaOptions } from '../utils/dbHelpers.js';
import { GATE_VERIFICATION_STATUSES } from './GateArrival.js';

export const GATE_DISCREPANCY_TYPES = Object.freeze([
  'missing_document',
  'vehicle_mismatch',
  'supplier_mismatch',
  'package_shortage',
  'package_excess',
  'physical_damage',
  'seal_broken',
  'other',
]);

export const GATE_DISCREPANCY_SEVERITIES = Object.freeze(['low', 'medium', 'high']);

const discrepancyItemSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: GATE_DISCREPANCY_TYPES,
    },
    description: {
      type: String,
      required: [true, 'Discrepancy remarks are required.'],
      trim: true,
      minlength: [5, 'Discrepancy remarks must be at least 5 characters.'],
      maxlength: 500,
    },
    severity: {
      type: String,
      enum: GATE_DISCREPANCY_SEVERITIES,
      default: 'medium',
    },
  },
  { _id: false }
);

const verificationHistorySchema = new mongoose.Schema(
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
 * GateVerification model linked 1:1 to GateArrival.
 * IMPORTANT (BR-03): Gate verification NEVER signifies material acceptance or increases inventory.
 */
const gateVerificationSchema = new mongoose.Schema(
  {
    gateArrival: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GateArrival',
      required: [true, 'Gate arrival reference is required.'],
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    verifierName: { type: String, trim: true, default: '' },
    verifierRole: { type: String, trim: true, default: '' },
    verificationDate: { type: Date, required: true, default: Date.now },
    vehicleNumberVerified: { type: Boolean, required: true },
    supplierVerified: { type: Boolean, required: true },
    dispatchRefVerified: { type: Boolean, default: true },
    purchaseOrderRefVerified: { type: Boolean, default: true },
    driverDetailsVerified: { type: Boolean, default: true },
    arrivalDateTimeVerified: { type: Boolean, default: true },
    documentsVerified: {
      invoiceAvailable: { type: Boolean, required: true },
      challanAvailable: { type: Boolean, required: true },
      eWayBillApplicable: { type: Boolean, default: false },
      eWayBillAvailable: { type: Boolean, default: false },
    },
    packageCount: {
      type: Number,
      required: [true, 'Package count is required.'],
      min: [0, 'Package count cannot be negative.'],
    },
    conditionRemarks: { type: String, trim: true, maxlength: 1000, default: '' },
    discrepancies: { type: [discrepancyItemSchema], default: [] },
    verificationStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: GATE_VERIFICATION_STATUSES,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    history: { type: [verificationHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: 'gateVerifications',
  }
);

gateVerificationSchema.index(
  { gateArrival: 1 },
  { unique: true, name: 'uniq_gate_verification_arrival' }
);
gateVerificationSchema.index({ verificationStatus: 1 }, { name: 'idx_gate_verif_status' });

export const GateVerification =
  mongoose.models.GateVerification ||
  mongoose.model('GateVerification', gateVerificationSchema);

export default GateVerification;
