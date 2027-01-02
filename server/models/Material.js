import mongoose from 'mongoose';
import { UNIT_CODES } from '../config/units.js';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const MATERIAL_CATEGORIES = Object.freeze([
  'raw_material',
  'component',
  'packaging',
  'consumable',
  'chemical',
  'electrical',
  'fastener',
  'other',
]);

export const MATERIAL_STATUSES = Object.freeze(['active', 'inactive']);

const MATERIAL_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

const specificationItemSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: [true, 'Specification key is required.'],
      trim: true,
      maxlength: [60, 'Specification key cannot exceed 60 characters.'],
    },
    value: {
      type: String,
      required: [true, 'Specification value is required.'],
      trim: true,
      maxlength: [200, 'Specification value cannot exceed 200 characters.'],
    },
  },
  { _id: false }
);

/**
 * Material Master schema.
 * Note: Actual stock quantities are NEVER stored on Material documents;
 * live inventory belongs strictly to the dedicated Inventory module.
 */
const materialSchema = new mongoose.Schema(
  {
    materialCode: {
      type: String,
      required: [true, 'Material code is required.'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Material code cannot exceed 30 characters.'],
      validate: {
        validator: (value) => MATERIAL_CODE_REGEX.test(value),
        message:
          'Material code must be 2-30 characters using uppercase letters, numbers, hyphens, or underscores.',
      },
    },
    materialName: {
      type: String,
      required: [true, 'Material name is required.'],
      trim: true,
      minlength: [2, 'Material name must be at least 2 characters long.'],
      maxlength: [150, 'Material name cannot exceed 150 characters.'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters.'],
      default: '',
    },
    category: {
      type: String,
      required: [true, 'Material category is required.'],
      trim: true,
      lowercase: true,
      enum: {
        values: MATERIAL_CATEGORIES,
        message: `Material category must be one of: ${MATERIAL_CATEGORIES.join(', ')}.`,
      },
    },
    subCategory: {
      type: String,
      trim: true,
      maxlength: [80, 'Sub-category cannot exceed 80 characters.'],
      default: '',
    },
    unitOfMeasurement: {
      type: String,
      required: [true, 'Unit of measurement is required.'],
      trim: true,
      uppercase: true,
      enum: {
        values: UNIT_CODES,
        message: `Unit of measurement must be one of: ${UNIT_CODES.join(', ')}.`,
      },
    },
    specifications: {
      type: [specificationItemSchema],
      default: [],
    },
    minimumStockLevel: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Minimum stock level cannot be negative.'],
    },
    reorderLevel: {
      type: Number,
      required: true,
      default: 0,
      min: [0, 'Reorder level cannot be negative.'],
    },
    standardUnitPrice: {
      type: Number,
      min: [0, 'Standard unit price cannot be negative.'],
      default: undefined,
    },
    preferredSupplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
    },
    alternativeSuppliers: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Supplier',
        },
      ],
      default: [],
    },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: {
        values: MATERIAL_STATUSES,
        message: `Status must be one of: ${MATERIAL_STATUSES.join(', ')}.`,
      },
      default: 'active',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'createdBy user reference is required.'],
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'updatedBy user reference is required.'],
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.MATERIALS,
  }
);

materialSchema.index({ materialCode: 1 }, { unique: true, name: 'uniq_materials_code' });
materialSchema.index({ status: 1, category: 1 }, { name: 'idx_materials_status_category' });
materialSchema.index({ status: 1, materialCode: 1 }, { name: 'idx_materials_status_code' });
materialSchema.index({ materialName: 1 }, { name: 'idx_materials_name' });
materialSchema.index({ preferredSupplier: 1 }, { name: 'idx_materials_preferred_supplier' });

export const Material = mongoose.models.Material || mongoose.model('Material', materialSchema);
export default Material;
