import mongoose from 'mongoose';
import { COLLECTION_NAMES } from '../utils/dbHelpers.js';

/**
 * Append-only workflow audit event collection for Purchase Orders.
 * Captures every status transition persistently for compliance and traceability.
 */
const purchaseOrderEventSchema = new mongoose.Schema(
  {
    purchaseOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: true,
    },
    poNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    previousStatus: {
      type: String,
      default: null,
    },
    newStatus: {
      type: String,
      required: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorName: {
      type: String,
      trim: true,
      default: '',
    },
    actorRole: {
      type: String,
      trim: true,
      default: '',
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
    collection: 'purchaseOrderEvents',
  }
);

purchaseOrderEventSchema.index(
  { purchaseOrder: 1, timestamp: -1 },
  { name: 'idx_po_events_order_timestamp' }
);
purchaseOrderEventSchema.index({ poNumber: 1, createdAt: -1 }, { name: 'idx_po_events_po_number' });

export const PurchaseOrderEvent =
  mongoose.models.PurchaseOrderEvent ||
  mongoose.model('PurchaseOrderEvent', purchaseOrderEventSchema);

export { COLLECTION_NAMES };
export default PurchaseOrderEvent;
