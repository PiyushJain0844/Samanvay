import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const PO_STATUSES = Object.freeze([
  'draft',
  'pending_approval',
  'approved',
  'partially_dispatched',
  'dispatched',
  'partially_received',
  'received',
  'rejected',
  'cancelled',
]);

/**
 * Centralized transition map.
 * Dispatch & receipt transitions are evidence-driven and MUST NOT be invoked
 * directly from manual HTTP workflow endpoints.
 */
export const PO_ALLOWED_TRANSITIONS = Object.freeze({
  draft: ['pending_approval', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'cancelled'],
  rejected: ['pending_approval', 'cancelled'],
  approved: ['cancelled'],
  partially_dispatched: [],
  dispatched: [],
  partially_received: [],
  received: [],
  cancelled: [],
});

export const PO_EVIDENCE_TRANSITIONS = Object.freeze({
  approved: ['partially_dispatched', 'dispatched'],
  partially_dispatched: ['dispatched', 'partially_received'],
  dispatched: ['partially_received', 'received'],
  partially_received: ['received'],
});

const poItemSchema = new mongoose.Schema(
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
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    orderedQuantity: {
      type: Number,
      required: [true, 'Ordered quantity is required.'],
      min: [0.0001, 'Ordered quantity must be greater than zero.'],
    },
    dispatchedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    receivedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    acceptedQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitOfMeasurement: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required.'],
      min: [0, 'Unit price cannot be negative.'],
    },
    taxPercentage: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Tax percentage cannot be negative.'],
      max: [100, 'Tax percentage cannot exceed 100.'],
    },
    lineSubtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    lineTaxAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: true }
);

const poHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: '' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

/**
 * PurchaseOrder model.
 * IMPORTANT (BR-01): Creating or approving a Purchase Order NEVER increases inventory.
 */
const purchaseOrderSchema = new mongoose.Schema(
  {
    poNumber: {
      type: String,
      required: [true, 'Purchase order number is required.'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Purchase order number cannot exceed 40 characters.'],
    },
    revisionNumber: {
      type: Number,
      default: 1,
      min: 1,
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
    orderDate: {
      type: Date,
      required: [true, 'Order date is required.'],
    },
    expectedDeliveryDate: {
      type: Date,
      required: [true, 'Expected delivery date is required.'],
    },
    deliveryAddress: {
      type: String,
      trim: true,
      maxlength: [300, 'Delivery address cannot exceed 300 characters.'],
      default: '',
    },
    items: {
      type: [poItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Purchase order must contain at least one line item.',
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    termsAndConditions: { type: String, trim: true, maxlength: 2000, default: '' },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: {
        values: PO_STATUSES,
        message: `Status must be one of: ${PO_STATUSES.join(', ')}.`,
      },
      default: 'draft',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    submittedAt: { type: Date, default: null },
    submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt: { type: Date, default: null },
    rejectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: '' },
    history: { type: [poHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.PURCHASE_ORDERS,
  }
);

purchaseOrderSchema.index({ poNumber: 1 }, { unique: true, name: 'uniq_po_number' });
purchaseOrderSchema.index({ supplier: 1, status: 1 }, { name: 'idx_po_supplier_status' });
purchaseOrderSchema.index({ status: 1, expectedDeliveryDate: 1 }, { name: 'idx_po_status_expected' });
purchaseOrderSchema.index({ status: 1, orderDate: -1 }, { name: 'idx_po_status_order_date' });
purchaseOrderSchema.index({ orderDate: -1 }, { name: 'idx_po_order_date' });
purchaseOrderSchema.index({ updatedAt: -1 }, { name: 'idx_po_updated_at' });
purchaseOrderSchema.index({ 'items.material': 1 }, { name: 'idx_po_items_material' });

export const PurchaseOrder =
  mongoose.models.PurchaseOrder || mongoose.model('PurchaseOrder', purchaseOrderSchema);
export default PurchaseOrder;
