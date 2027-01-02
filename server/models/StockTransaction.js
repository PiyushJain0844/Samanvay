import mongoose from 'mongoose';
import { COLLECTION_NAMES } from '../utils/dbHelpers.js';

export const STOCK_TRANSACTION_TYPES = Object.freeze([
  'goods_receipt_in',
  'reservation',
  'reservation_release',
  'consumption',
  'adjustment_in',
  'adjustment_out',
  'transfer_in',
  'transfer_out',
]);

export const STOCK_REFERENCE_TYPES = Object.freeze([
  'goods_receipt',
  'production_requirement',
  'manual_adjustment',
  'transfer',
  'other',
]);

/**
 * Append-only, immutable StockTransaction ledger.
 * Historical records MUST NOT be updated or deleted.
 */
const stockTransactionSchema = new mongoose.Schema(
  {
    transactionNumber: {
      type: String,
      required: [true, 'Transaction number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 60,
    },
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
    unitOfMeasurement: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    transactionType: {
      type: String,
      required: true,
      lowercase: true,
      enum: STOCK_TRANSACTION_TYPES,
    },
    referenceType: {
      type: String,
      required: true,
      lowercase: true,
      enum: STOCK_REFERENCE_TYPES,
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    referenceNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    quantity: {
      type: Number,
      required: [true, 'Transaction quantity is required.'],
      min: [0.0001, 'Transaction quantity must be greater than zero.'],
    },
    previousQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    newQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    previousAvailableQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    newAvailableQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    warehouseLocation: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 60,
      default: 'MAIN',
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: '' },
    remarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    transactionDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    strict: true,
    versionKey: false,
    collection: COLLECTION_NAMES.STOCK_TRANSACTIONS,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

function rejectMutation(next) {
  next(new Error('StockTransaction ledger records are immutable and cannot be modified or deleted.'));
}

stockTransactionSchema.pre('updateOne', rejectMutation);
stockTransactionSchema.pre('findOneAndUpdate', rejectMutation);
stockTransactionSchema.pre('updateMany', rejectMutation);
stockTransactionSchema.pre('replaceOne', rejectMutation);
stockTransactionSchema.pre('findOneAndReplace', rejectMutation);
stockTransactionSchema.pre('deleteOne', rejectMutation);
stockTransactionSchema.pre('findOneAndDelete', rejectMutation);
stockTransactionSchema.pre('deleteMany', rejectMutation);

stockTransactionSchema.index(
  { transactionNumber: 1 },
  { unique: true, name: 'uniq_stock_txn_number' }
);
stockTransactionSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true, name: 'uniq_stock_txn_idempotency' }
);
stockTransactionSchema.index(
  { material: 1, transactionDate: -1 },
  { name: 'idx_stock_txn_material_date' }
);
stockTransactionSchema.index(
  { transactionType: 1, transactionDate: -1 },
  { name: 'idx_stock_txn_type_date' }
);
stockTransactionSchema.index(
  { referenceType: 1, referenceId: 1 },
  { name: 'idx_stock_txn_reference' }
);
stockTransactionSchema.index(
  { warehouseLocation: 1, transactionDate: -1 },
  { name: 'idx_stock_txn_location_date' }
);
stockTransactionSchema.index(
  { transactionDate: -1 },
  { name: 'idx_stock_txn_date' }
);

export const StockTransaction =
  mongoose.models.StockTransaction ||
  mongoose.model('StockTransaction', stockTransactionSchema);

export default StockTransaction;
