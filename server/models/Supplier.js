import mongoose from 'mongoose';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const SUPPLIER_CATEGORIES = Object.freeze([
  'raw_material',
  'components',
  'packaging',
  'consumables',
  'logistics',
  'services',
  'other',
]);

export const SUPPLIER_STATUSES = Object.freeze(['active', 'inactive']);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SUPPLIER_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const PHONE_CHARS_REGEX = /^\+?[0-9\s()-]{7,20}$/;

function isValidPhone(value, { allowEmpty = false } = {}) {
  if (value === undefined || value === null || value === '') return allowEmpty;
  if (!PHONE_CHARS_REGEX.test(value)) return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

const emptyToUndefined = (value) => (value === '' || value === null ? undefined : value);

const supplierSchema = new mongoose.Schema(
  {
    supplierCode: {
      type: String,
      required: [true, 'Supplier code is required.'],
      trim: true,
      uppercase: true,
      maxlength: [30, 'Supplier code cannot exceed 30 characters.'],
      validate: {
        validator: (value) => SUPPLIER_CODE_REGEX.test(value),
        message:
          'Supplier code must be 2-30 characters using uppercase letters, numbers, hyphens, or underscores.',
      },
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required.'],
      trim: true,
      minlength: [2, 'Company name must be at least 2 characters long.'],
      maxlength: [150, 'Company name cannot exceed 150 characters.'],
    },
    contactPerson: {
      type: String,
      required: [true, 'Contact person is required.'],
      trim: true,
      minlength: [2, 'Contact person must be at least 2 characters long.'],
      maxlength: [100, 'Contact person cannot exceed 100 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required.'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email address cannot exceed 254 characters.'],
      validate: {
        validator: (value) => EMAIL_REGEX.test(value),
        message: 'Please provide a valid email address.',
      },
    },
    phoneNumber: {
      type: String,
      required: [true, 'Phone number is required.'],
      trim: true,
      validate: {
        validator: (value) => isValidPhone(value, { allowEmpty: false }),
        message: 'Please provide a valid phone number (7-15 digits).',
      },
    },
    alternatePhone: {
      type: String,
      trim: true,
      set: emptyToUndefined,
      validate: {
        validator: (value) => isValidPhone(value, { allowEmpty: true }),
        message: 'Please provide a valid alternate phone number (7-15 digits).',
      },
    },
    address: {
      type: String,
      trim: true,
      maxlength: [250, 'Address cannot exceed 250 characters.'],
      default: '',
    },
    city: {
      type: String,
      trim: true,
      maxlength: [80, 'City cannot exceed 80 characters.'],
      default: '',
    },
    state: {
      type: String,
      trim: true,
      maxlength: [80, 'State cannot exceed 80 characters.'],
      default: '',
    },
    postalCode: {
      type: String,
      trim: true,
      maxlength: [20, 'Postal code cannot exceed 20 characters.'],
      default: '',
    },
    country: {
      type: String,
      trim: true,
      maxlength: [80, 'Country cannot exceed 80 characters.'],
      default: 'India',
    },
    taxIdentificationNumber: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [30, 'Tax identification number cannot exceed 30 characters.'],
      set: emptyToUndefined,
    },
    paymentTerms: {
      type: String,
      trim: true,
      maxlength: [100, 'Payment terms cannot exceed 100 characters.'],
      default: '',
    },
    supplierCategory: {
      type: String,
      required: [true, 'Supplier category is required.'],
      trim: true,
      lowercase: true,
      enum: {
        values: SUPPLIER_CATEGORIES,
        message: `Supplier category must be one of: ${SUPPLIER_CATEGORIES.join(', ')}.`,
      },
    },
    materialCategories: {
      type: [String],
      default: [],
      set: (values) => {
        if (!Array.isArray(values)) return [];
        const normalized = values.map((v) => String(v).trim()).filter(Boolean);
        return [...new Set(normalized)];
      },
    },
    status: {
      type: String,
      required: true,
      lowercase: true,
      enum: {
        values: SUPPLIER_STATUSES,
        message: `Status must be one of: ${SUPPLIER_STATUSES.join(', ')}.`,
      },
      default: 'active',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters.'],
      default: '',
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
    collection: COLLECTION_NAMES.SUPPLIERS,
  }
);

supplierSchema.index({ supplierCode: 1 }, { unique: true, name: 'uniq_suppliers_code' });
supplierSchema.index(
  { taxIdentificationNumber: 1 },
  { unique: true, sparse: true, name: 'uniq_suppliers_tax_id_sparse' }
);
supplierSchema.index({ status: 1, supplierCategory: 1 }, { name: 'idx_suppliers_status_category' });
supplierSchema.index({ status: 1, createdAt: -1 }, { name: 'idx_suppliers_status_created' });
supplierSchema.index({ companyName: 1 }, { name: 'idx_suppliers_company_name' });

export const Supplier = mongoose.models.Supplier || mongoose.model('Supplier', supplierSchema);
export default Supplier;
