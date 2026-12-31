import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const GOODS_RECEIPT_STATUSES = Object.freeze([
  'draft',
  'under_verification',
  'posted',
  'cancelled',
]);

const goodsReceiptItemSchema = new mongoose.Schema(
  {
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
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
    orderedQuantity: {
      type: Number,
      required: true,
      min: [0.0001, 'Ordered quantity must be greater than zero.'],
    },
    dispatchedQuantity: {
      type: Number,
      required: true,
      min: [0, 'Dispatched quantity cannot be negative.'],
    },
    previouslyReceivedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Previously received quantity cannot be negative.'],
    },
    currentReceivedQuantity: {
      type: Number,
      required: [true, 'Current physically received quantity is required.'],
      min: [0, 'Current physically received quantity cannot be negative.'],
    },
    acceptedQuantity: {
      type: Number,
      required: [true, 'Accepted quantity is required.'],
      min: [0, 'Accepted quantity cannot be negative.'],
    },
    rejectedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Rejected quantity cannot be negative.'],
    },
    damagedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Damaged quantity cannot be negative.'],
    },
    shortQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Short quantity cannot be negative.'],
    },
    excessQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Excess quantity cannot be negative.'],
    },
    unitOfMeasurement: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  { _id: true }
);

const grnHistorySchema = new mongoose.Schema(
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
 * GoodsReceipt (GRN) model.
 * IMPORTANT (BR-04 / BR-06 / BR-09):
 * - Draft/verification receipts NEVER increase inventory.
 * - Posting is strictly idempotent (cannot be posted twice).
 * - Only acceptedQuantity from posted GRNs feeds the subsequent Inventory Posting workflow.
 */
const goodsReceiptSchema = new mongoose.Schema(
  {
    grnNumber: {
      type: String,
      required: [true, 'GRN number is required.'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'GRN number cannot exceed 40 characters.'],
    },
    gateArrival: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GateArrival',
      required: [true, 'Verified gate arrival reference is required.'],
    },
    gateEntryNumberSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    dispatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SupplierDispatch',
      required: [true, 'Supplier dispatch reference is required.'],
    },
    dispatchNumberSnapshot: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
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
    receivedDate: {
      type: Date,
      required: [true, 'Received date is required.'],
      default: Date.now,
    },
    warehouseStaff: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    items: {
      type: [goodsReceiptItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Goods receipt must contain at least one item.',
      },
    },
    receiptStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: {
        values: GOODS_RECEIPT_STATUSES,
        message: `Receipt status must be one of: ${GOODS_RECEIPT_STATUSES.join(', ')}.`,
      },
      default: 'draft',
    },
    remarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    postedAt: { type: Date, default: null },
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    history: { type: [grnHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.GOODS_RECEIPTS,
  }
);

goodsReceiptSchema.index({ grnNumber: 1 }, { unique: true, name: 'uniq_grn_number' });
goodsReceiptSchema.index({ receiptStatus: 1, receivedDate: -1 }, { name: 'idx_grn_status_date' });
goodsReceiptSchema.index({ gateArrival: 1 }, { name: 'idx_grn_gate_arrival' });
goodsReceiptSchema.index({ purchaseOrder: 1, receiptStatus: 1 }, { name: 'idx_grn_po_status' });
goodsReceiptSchema.index({ dispatch: 1, receiptStatus: 1 }, { name: 'idx_grn_dispatch_status' });
goodsReceiptSchema.index({ supplier: 1, receivedDate: -1 }, { name: 'idx_grn_supplier_date' });

export const GoodsReceipt =
  mongoose.models.GoodsReceipt || mongoose.model('GoodsReceipt', goodsReceiptSchema);

export default GoodsReceipt;
