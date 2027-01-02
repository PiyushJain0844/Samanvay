import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const DISPATCH_STATUSES = Object.freeze([
  'prepared',
  'in_transit',
  'delayed',
  'arrived_at_gate',
  'completed',
  'cancelled',
]);

export const DISPATCH_ALLOWED_MANUAL_TRANSITIONS = Object.freeze({
  prepared: ['in_transit', 'cancelled'],
  in_transit: ['delayed', 'cancelled'],
  delayed: ['in_transit', 'cancelled'],
  arrived_at_gate: [],
  completed: [],
  cancelled: [],
});

const dispatchItemSchema = new mongoose.Schema(
  {
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    materialCodeSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    materialNameSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    dispatchedQuantity: {
      type: Number,
      required: [true, 'Dispatched quantity is required.'],
      min: [0.0001, 'Dispatched quantity must be greater than zero.'],
    },
    unitOfMeasurement: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    packageCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    batchNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
  },
  { _id: true }
);

const dispatchHistorySchema = new mongoose.Schema(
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
 * SupplierDispatch model.
 * IMPORTANT (BR-02): Creating or updating a dispatch NEVER increases inventory.
 */
const supplierDispatchSchema = new mongoose.Schema(
  {
    dispatchNumber: {
      type: String,
      required: [true, 'Dispatch number is required.'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Dispatch number cannot exceed 40 characters.'],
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
    dispatchDate: {
      type: Date,
      required: [true, 'Dispatch date is required.'],
    },
    expectedArrivalDate: {
      type: Date,
      required: [true, 'Expected arrival date is required.'],
    },
    transporterName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 30,
    },
    driverName: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    driverPhone: {
      type: String,
      trim: true,
      maxlength: 25,
      default: '',
    },
    trackingNumber: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    invoiceNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    invoiceDate: {
      type: Date,
      default: null,
    },
    eWayBillNumber: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    items: {
      type: [dispatchItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Dispatch must contain at least one item.',
      },
    },
    totalPackages: {
      type: Number,
      default: 0,
      min: 0,
    },
    dispatchStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: {
        values: DISPATCH_STATUSES,
        message: `Dispatch status must be one of: ${DISPATCH_STATUSES.join(', ')}.`,
      },
      default: 'prepared',
    },
    excessDispatchAuthorized: {
      type: Boolean,
      default: false,
    },
    excessDispatchReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    history: { type: [dispatchHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.DISPATCHES,
  }
);

supplierDispatchSchema.index({ dispatchNumber: 1 }, { unique: true, name: 'uniq_dispatch_number' });
supplierDispatchSchema.index({ purchaseOrder: 1, dispatchStatus: 1 }, { name: 'idx_dispatch_po_status' });
supplierDispatchSchema.index({ supplier: 1, expectedArrivalDate: 1 }, { name: 'idx_dispatch_supplier_eta' });
supplierDispatchSchema.index({ dispatchStatus: 1, expectedArrivalDate: 1 }, { name: 'idx_dispatch_status_eta' });
supplierDispatchSchema.index({ dispatchStatus: 1, dispatchDate: -1 }, { name: 'idx_dispatch_status_date' });
supplierDispatchSchema.index({ dispatchDate: -1 }, { name: 'idx_dispatch_date' });
supplierDispatchSchema.index({ vehicleNumber: 1, dispatchStatus: 1 }, { name: 'idx_dispatch_vehicle_status' });

export const SupplierDispatch =
  mongoose.models.SupplierDispatch || mongoose.model('SupplierDispatch', supplierDispatchSchema);

export default SupplierDispatch;
