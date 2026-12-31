import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const RESERVATION_STATUSES = Object.freeze([
  'pending',
  'reserved',
  'partially_consumed',
  'fully_consumed',
  'partially_released',
  'released',
  'cancelled',
]);

const reservationHistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, trim: true },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, required: true },
    quantity: { type: Number, default: 0 },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, default: '' },
    actorRole: { type: String, trim: true, default: '' },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { _id: false }
);

/**
 * StockReservation model.
 * Allocates freely available inventory to a production requirement without
 * reducing physical totalQuantity until actual consumption occurs.
 */
const stockReservationSchema = new mongoose.Schema(
  {
    reservationNumber: {
      type: String,
      required: [true, 'Reservation number is required.'],
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    material: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Material',
      required: [true, 'Material reference is required.'],
    },
    materialCodeSnapshot: { type: String, required: true, trim: true, uppercase: true },
    materialNameSnapshot: { type: String, required: true, trim: true },
    unitOfMeasurement: { type: String, required: true, trim: true, uppercase: true },
    productionRequirement: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductionRequirement',
      required: [true, 'Production requirement reference is required.'],
    },
    requirementNumberSnapshot: { type: String, trim: true, uppercase: true, default: '' },
    reservedQuantity: {
      type: Number,
      required: [true, 'Reserved quantity is required.'],
      min: [0.0001, 'Reserved quantity must be greater than zero.'],
    },
    consumedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    releasedQuantity: {
      type: Number,
      required: true,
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
    reservationStatus: {
      type: String,
      required: true,
      lowercase: true,
      enum: RESERVATION_STATUSES,
      default: 'reserved',
    },
    reservedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reservedAt: { type: Date, required: true, default: Date.now },
    releasedAt: { type: Date, default: null },
    remarks: { type: String, trim: true, maxlength: 1000, default: '' },
    idempotencyKey: { type: String, trim: true, maxlength: 160 },
    history: { type: [reservationHistorySchema], default: [] },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.STOCK_RESERVATIONS,
  }
);

stockReservationSchema.index(
  { reservationNumber: 1 },
  { unique: true, name: 'uniq_reservation_number' }
);
stockReservationSchema.index(
  { idempotencyKey: 1 },
  { unique: true, sparse: true, name: 'uniq_reservation_idempotency' }
);
stockReservationSchema.index(
  { productionRequirement: 1, material: 1 },
  { name: 'idx_reservation_req_material' }
);
stockReservationSchema.index(
  { reservationStatus: 1, reservedAt: -1 },
  { name: 'idx_reservation_status_date' }
);

export const StockReservation =
  mongoose.models.StockReservation ||
  mongoose.model('StockReservation', stockReservationSchema);

export default StockReservation;
