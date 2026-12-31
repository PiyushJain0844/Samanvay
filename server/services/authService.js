import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signAuthToken } from '../utils/jwt.js';
import { serializeUser } from '../utils/userSerializer.js';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const GENERIC_INVALID_CREDENTIALS_MSG = 'Invalid email or password.';

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (!user) {
    throw AppError.unauthorized(GENERIC_INVALID_CREDENTIALS_MSG, 'INVALID_CREDENTIALS');
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    throw AppError.forbidden(
      'Account is temporarily locked due to repeated failed login attempts. Try again later.',
      'ACCOUNT_LOCKED'
    );
  }

  const passwordValid = await comparePassword(password, user.passwordHash);
  if (!passwordValid) {
    const nextAttempts = Number(user.failedLoginAttempts ?? 0) + 1;
    user.failedLoginAttempts = nextAttempts;
    if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    }
    await user.save();
    throw AppError.unauthorized(GENERIC_INVALID_CREDENTIALS_MSG, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw AppError.forbidden(
      'Your account is inactive. Please contact your plant administrator.',
      'ACCOUNT_INACTIVE'
    );
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const token = signAuthToken(user);
  return {
    token,
    user: serializeUser(user),
  };
}

export async function registerUser(payload) {
  const existingEmail = await User.findOne({ email: payload.email });
  if (existingEmail) {
    throw AppError.conflict(
      'A user with this email address already exists.',
      [{ field: 'email', message: 'Email is already registered.' }],
      'DUPLICATE_EMAIL'
    );
  }

  if (payload.employeeId) {
    const existingEmployee = await User.findOne({ employeeId: payload.employeeId });
    if (existingEmployee) {
      throw AppError.conflict(
        'A user with this employee ID already exists.',
        [{ field: 'employeeId', message: 'Employee ID is already assigned.' }],
        'DUPLICATE_EMPLOYEE_ID'
      );
    }
  }

  const passwordHash = await hashPassword(payload.password);

  const createdUser = await User.create({
    fullName: payload.fullName,
    email: payload.email,
    passwordHash,
    employeeId: payload.employeeId,
    phoneNumber: payload.phoneNumber,
    role: payload.role,
    department: payload.department,
    isActive: payload.isActive ?? true,
  });

  return serializeUser(createdUser);
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw AppError.notFound('User account not found.');
  }
  return serializeUser(user);
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw AppError.notFound('User account not found.');
  }

  if (!user.isActive) {
    throw AppError.forbidden('Account is inactive.', 'ACCOUNT_INACTIVE');
  }

  const matches = await comparePassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw AppError.unauthorized('Current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.tokenVersion = Number(user.tokenVersion ?? 0) + 1;
  await user.save();

  const refreshedToken = signAuthToken(user);
  return {
    token: refreshedToken,
    user: serializeUser(user),
  };
}
