import mongoose from 'mongoose';
import { baseSchemaOptions } from '../utils/dbHelpers.js';

export const LOCATION_STATUSES = Object.freeze(['active', 'inactive']);

/**
 * Structured WarehouseLocation model: Warehouse -> Zone -> Rack -> Shelf -> Bin.
 */
const warehouseLocationSchema = new mongoose.Schema(
  {
    locationCode: {
      type: String,
      required: [true, 'Location code is required.'],
      trim: true,
      uppercase: true,
      maxlength: 60,
    },
    warehouse: {
      type: String,
      required: [true, 'Warehouse identifier is required.'],
      trim: true,
      uppercase: true,
      maxlength: 30,
    },
    zone: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    rack: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    shelf: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    bin: { type: String, trim: true, uppercase: true, maxlength: 20, default: '' },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    maxCapacity: { type: Number, min: 0, default: null },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: LOCATION_STATUSES,
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    ...baseSchemaOptions,
    collection: 'warehouseLocations',
  }
);

warehouseLocationSchema.index({ locationCode: 1 }, { unique: true, name: 'uniq_wh_location_code' });
warehouseLocationSchema.index(
  { warehouse: 1, zone: 1, rack: 1, shelf: 1, bin: 1 },
  { name: 'idx_wh_location_hierarchy' }
);
warehouseLocationSchema.index({ status: 1 }, { name: 'idx_wh_location_status' });

export const WarehouseLocation =
  mongoose.models.WarehouseLocation ||
  mongoose.model('WarehouseLocation', warehouseLocationSchema);

export default WarehouseLocation;
