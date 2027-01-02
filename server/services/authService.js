import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signAuthToken } from '../utils/jwt.js';
import { serializeUser } from '../utils/userSerializer.js';
import { safeRecordAuditLog } from './auditService.js';

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const GENERIC_INVALID_CREDENTIALS_MSG = 'Invalid email or password.';

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (!user) {
    await safeRecordAuditLog({
      eventType: 'auth',
      module: 'auth',
      action: 'LOGIN_FAILURE',
      entityType: 'User',
      entityReference: email || 'unknown',
      newValues: { reason: 'account_not_found' },
      description: `Failed login attempt for ${email || 'unknown account'}.`,
    });
    throw AppError.unauthorized(GENERIC_INVALID_CREDENTIALS_MSG, 'INVALID_CREDENTIALS');
  }

  if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
    await safeRecordAuditLog({
      eventType: 'auth',
      module: 'auth',
      action: 'LOGIN_FAILURE',
      actor: { id: user._id, role: user.role, fullName: user.fullName, email: user.email },
      entityType: 'User',
      entityId: user._id,
      entityReference: user.email,
      newValues: { reason: 'account_locked', lockUntil: user.lockUntil },
      description: `Blocked login attempt for locked account ${user.email}.`,
    });
    throw AppError.forbidden(
      'Account is temporarily locked due to repeated failed login attempts. Try again later.',
      'ACCOUNT_LOCKED'
    );
  }

  const passwordValid = await comparePassword(password, user.passwordHash);
  if (!passwordValid) {
    const prevAttempts = Number(user.failedLoginAttempts ?? 0);
    const nextAttempts = prevAttempts + 1;
    user.failedLoginAttempts = nextAttempts;
    if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    }
    await user.save();
    await safeRecordAuditLog({
      eventType: 'auth',
      module: 'auth',
      action: 'LOGIN_FAILURE',
      actor: { id: user._id, role: user.role, fullName: user.fullName, email: user.email },
      entityType: 'User',
      entityId: user._id,
      entityReference: user.email,
      previousValues: { failedLoginAttempts: prevAttempts },
      newValues: {
        reason: 'invalid_password',
        failedLoginAttempts: nextAttempts,
        locked: Boolean(user.lockUntil),
      },
      description: `Invalid password login failure recorded for ${user.email}.`,
    });
    throw AppError.unauthorized(GENERIC_INVALID_CREDENTIALS_MSG, 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    await safeRecordAuditLog({
      eventType: 'auth',
      module: 'auth',
      action: 'LOGIN_FAILURE',
      actor: { id: user._id, role: user.role, fullName: user.fullName, email: user.email },
      entityType: 'User',
      entityId: user._id,
      entityReference: user.email,
      newValues: { reason: 'account_inactive', isActive: false },
      description: `Blocked login attempt for inactive account ${user.email}.`,
    });
    throw AppError.forbidden(
      'Your account is inactive. Please contact your plant administrator.',
      'ACCOUNT_INACTIVE'
    );
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  await safeRecordAuditLog({
    eventType: 'auth',
    module: 'auth',
    action: 'LOGIN_SUCCESS',
    actor: { id: user._id, role: user.role, fullName: user.fullName, email: user.email },
    entityType: 'User',
    entityId: user._id,
    entityReference: user.email,
    newValues: { lastLoginAt: user.lastLoginAt },
    description: `User ${user.email} signed in successfully.`,
  });

  const token = signAuthToken(user);
  return {
    token,
    user: serializeUser(user),
  };
}

export async function registerUser(payload, actor = null) {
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

  const serialized = serializeUser(createdUser);
  await safeRecordAuditLog({
    eventType: 'user_management',
    module: 'users',
    action: 'USER_CREATED',
    actor,
    entityType: 'User',
    entityId: createdUser._id,
    entityReference: createdUser.email,
    newValues: serialized,
    description: `User account created for ${createdUser.email} with role "${createdUser.role}".`,
  });

  return serialized;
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

  const prevTokenVersion = Number(user.tokenVersion ?? 0);
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.tokenVersion = prevTokenVersion + 1;
  await user.save();

  await safeRecordAuditLog({
    eventType: 'auth',
    module: 'auth',
    action: 'PASSWORD_CHANGED',
    actor: { id: user._id, role: user.role, fullName: user.fullName, email: user.email },
    entityType: 'User',
    entityId: user._id,
    entityReference: user.email,
    previousValues: { tokenVersion: prevTokenVersion },
    newValues: { tokenVersion: user.tokenVersion, mustChangePassword: false },
    description: `Password changed for ${user.email}; prior sessions invalidated.`,
  });

  const refreshedToken = signAuthToken(user);
  return {
    token: refreshedToken,
    user: serializeUser(user),
  };
}
