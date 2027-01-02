import mongoose from 'mongoose';
import { UNIT_CODES } from '../config/units.js';
import { NOTIFICATION_TYPES } from './Notification.js';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';

export const DATE_FORMATS = Object.freeze([
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MMM-YYYY',
]);

export const TIME_ZONES = Object.freeze([
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
]);

export const NUMBER_SEPARATORS = Object.freeze(['-', '/', '']);

export const PAGINATION_SIZES = Object.freeze([10, 15, 20, 25, 50]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PREFIX_REGEX = /^[A-Z0-9-]{2,12}$/;

const numberingRuleSchema = new mongoose.Schema(
  {
    prefix: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      validate: {
        validator: (v) => PREFIX_REGEX.test(v),
        message: 'Prefix must be 2-12 uppercase alphanumeric/hyphen characters.',
      },
    },
    separator: {
      type: String,
      enum: NUMBER_SEPARATORS,
      default: '-',
    },
    includeYear: {
      type: Boolean,
      default: true,
    },
    sequenceDigits: {
      type: Number,
      min: 3,
      max: 8,
      default: 4,
    },
  },
  { _id: false }
);

const settingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
      default: 'global',
    },
    organisation: {
      organisationName: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 120,
        default: 'Samanvay Manufacturing Industries',
      },
      plantName: {
        type: String,
        required: true,
        trim: true,
        minlength: 2,
        maxlength: 120,
        default: 'Main Manufacturing Plant',
      },
      address: {
        type: String,
        trim: true,
        maxlength: 300,
        default: 'Industrial Estate, Phase II',
      },
      contactEmail: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 254,
        validate: {
          validator: (v) => EMAIL_REGEX.test(v),
          message: 'Please provide a valid contact email.',
        },
        default: 'operations@samanvay.local',
      },
      contactPhone: {
        type: String,
        trim: true,
        maxlength: 25,
        default: '+91 20 0000 0000',
      },
    },
    operational: {
      defaultWarehouse: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        maxlength: 30,
        default: 'MAIN',
      },
      supportedMaterialUnits: {
        type: [String],
        enum: UNIT_CODES,
        validate: {
          validator: (arr) => Array.isArray(arr) && arr.length >= 1,
          message: 'At least one supported material unit must be enabled.',
        },
        default: () => [...UNIT_CODES],
      },
      purchaseOrderNumbering: {
        type: numberingRuleSchema,
        default: () => ({
          prefix: 'PO',
          separator: '-',
          includeYear: true,
          sequenceDigits: 4,
        }),
      },
      goodsReceiptNumbering: {
        type: numberingRuleSchema,
        default: () => ({
          prefix: 'GRN',
          separator: '-',
          includeYear: true,
          sequenceDigits: 4,
        }),
      },
      requireDualControlForPoApproval: {
        type: Boolean,
        default: true,
      },
      autoRecalculateReadinessOnStockChange: {
        type: Boolean,
        default: true,
      },
    },
    notifications: {
      inAppEnabled: {
        type: Boolean,
        default: true,
      },
      enabledCategories: {
        type: [String],
        enum: NOTIFICATION_TYPES,
        default: () => [...NOTIFICATION_TYPES],
      },
      pollingIntervalSeconds: {
        type: Number,
        min: 10,
        max: 300,
        default: 30,
      },
      lowStockAlertThresholdPercent: {
        type: Number,
        min: 1,
        max: 100,
        default: 100,
      },
    },
    application: {
      dateFormat: {
        type: String,
        enum: DATE_FORMATS,
        default: 'DD/MM/YYYY',
      },
      timeZone: {
        type: String,
        enum: TIME_ZONES,
        default: 'Asia/Kolkata',
      },
      defaultPaginationSize: {
        type: Number,
        enum: PAGINATION_SIZES,
        default: 20,
      },
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: COLLECTION_NAMES.USERS,
      default: null,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.SETTINGS,
  }
);

settingSchema.index({ key: 1 }, { unique: true, name: 'uniq_settings_key' });

export const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);
