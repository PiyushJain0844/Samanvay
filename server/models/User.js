import mongoose from 'mongoose';
import { USER_ROLE_VALUES, DEPARTMENT_VALUES } from '../config/roles.js';
import { COLLECTION_NAMES, baseSchemaOptions } from '../utils/dbHelpers.js';
import { serializeUser } from '../utils/userSerializer.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMPLOYEE_ID_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const PHONE_CHARS_REGEX = /^\+?[0-9\s()-]{7,20}$/;

function isValidPhoneNumber(value) {
  if (value === undefined || value === null || value === '') return true;
  if (!PHONE_CHARS_REGEX.test(value)) return false;
  const digitsOnly = value.replace(/\D/g, '');
  return digitsOnly.length >= 7 && digitsOnly.length <= 15;
}

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters long.'],
      maxlength: [100, 'Full name cannot exceed 100 characters.'],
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
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required.'],
      select: false,
      minlength: [20, 'Password hash must be a securely hashed value.'],
    },
    employeeId: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [30, 'Employee ID cannot exceed 30 characters.'],
      set: (value) => (value === '' || value === null ? undefined : value),
      validate: {
        validator: (value) => value === undefined || EMPLOYEE_ID_REGEX.test(value),
        message:
          'Employee ID must be 2-30 characters using uppercase letters, numbers, hyphens, or underscores.',
      },
    },
    phoneNumber: {
      type: String,
      trim: true,
      set: (value) => (value === '' || value === null ? undefined : value),
      validate: {
        validator: isValidPhoneNumber,
        message: 'Please provide a valid phone number (7-15 digits).',
      },
    },
    role: {
      type: String,
      required: [true, 'User role is required.'],
      trim: true,
      lowercase: true,
      enum: {
        values: USER_ROLE_VALUES,
        message: `Role must be one of: ${USER_ROLE_VALUES.join(', ')}.`,
      },
    },
    department: {
      type: String,
      trim: true,
      lowercase: true,
      set: (value) => (value === '' || value === null ? undefined : value),
      enum: {
        values: DEPARTMENT_VALUES,
        message: `Department must be one of: ${DEPARTMENT_VALUES.join(', ')}.`,
      },
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },
    lockUntil: {
      type: Date,
      default: null,
      select: false,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    ...baseSchemaOptions,
    collection: COLLECTION_NAMES.USERS,
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        return serializeUser(ret);
      },
    },
    toObject: {
      virtuals: true,
    },
  }
);

// Explicit indexes for uniqueness and operational queries
userSchema.index({ email: 1 }, { unique: true, name: 'uniq_users_email' });
userSchema.index(
  { employeeId: 1 },
  { unique: true, sparse: true, name: 'uniq_users_employee_id_sparse' }
);
userSchema.index({ role: 1, isActive: 1 }, { name: 'idx_users_role_is_active' });

// Safe serialization instance method
userSchema.methods.toSafeObject = function toSafeObject() {
  return serializeUser(this);
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
export default User;
