import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

function roundQty(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

/**
 * Inventory balance model.
 * Uniquely identified by (material, warehouseLocation).
 * Quantity invariants:
 * - totalQuantity >= 0 (physical accepted & posted stock)
 * - reservedQuantity >= 0 (allocated to approved production requirements)
 * - availableQuantity === totalQuantity - reservedQuantity >= 0
 */
const inventorySchema = new mongoose.Schema(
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
    unitOfMeasurement: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    warehouseLocation: {
      type: String,
      required: [true, 'Warehouse location is required.'],
      trim: true,
      uppercase: true,
      maxlength: 60,
      default: 'MAIN',
    },
    totalQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Total quantity cannot be negative.'],
    },
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Reserved quantity cannot be negative.'],
    },
    availableQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Available quantity cannot be negative.'],
    },
    lastTransactionAt: {
      type: Date,
      default: null,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.INVENTORY_BALANCES,
  }
);

inventorySchema.pre('validate', function enforceInvariants(next) {
  this.totalQuantity = roundQty(this.totalQuantity);
  this.reservedQuantity = roundQty(this.reservedQuantity);
  const avail = roundQty(this.totalQuantity - this.reservedQuantity);
  if (avail < 0) {
    this.invalidate(
      'availableQuantity',
      'Available quantity cannot be negative (reserved exceeds total).'
    );
  }
  this.availableQuantity = avail;
  next();
});

inventorySchema.index(
  { material: 1, warehouseLocation: 1 },
  { unique: true, name: 'uniq_inventory_material_location' }
);
inventorySchema.index({ warehouseLocation: 1 }, { name: 'idx_inventory_location' });
inventorySchema.index({ availableQuantity: 1 }, { name: 'idx_inventory_available' });
inventorySchema.index({ materialCodeSnapshot: 1, warehouseLocation: 1 }, { name: 'idx_inventory_code_location' });

export const Inventory =
  mongoose.models.Inventory || mongoose.model('Inventory', inventorySchema);

export default Inventory;
