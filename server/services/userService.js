import { User } from '../models/User.js';
import { USER_ROLES } from '../config/roles.js';
import { AppError } from '../utils/AppError.js';
import { assertValidObjectId } from '../utils/dbHelpers.js';
import { hashPassword } from '../utils/password.js';
import { serializeUser, serializeUsers } from '../utils/userSerializer.js';
import { safeRecordAuditLog } from './auditService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function assertNotLastActiveAdmin(targetUser, actionLabel) {
  if (targetUser.role === USER_ROLES.ADMIN && targetUser.isActive) {
    const remainingAdmins = await User.countDocuments({
      role: USER_ROLES.ADMIN,
      isActive: true,
      _id: { $ne: targetUser._id },
    });
    if (remainingAdmins === 0) {
      throw AppError.unprocessable(
        `Cannot ${actionLabel} the last active Admin account.`,
        [{ field: 'role', message: 'At least one active Admin account must remain.' }],
        'LAST_ACTIVE_ADMIN_PROTECTED'
      );
    }
  }
}

export async function listUsers(query = {}) {
  const {
    page = 1,
    limit = 20,
    search,
    role,
    department,
    isActive,
    sortBy = 'createdAt',
    sortOrder = 'desc',
  } = query;

  const filter = {};
  if (role) filter.role = role;
  if (department) filter.department = department;
  if (isActive !== undefined) filter.isActive = isActive;

  if (search && search.trim().length > 0) {
    const rx = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { fullName: rx },
      { email: rx },
      { employeeId: rx },
      { phoneNumber: rx },
    ];
  }

  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

  const [items, total] = await Promise.all([
    User.find(filter).select('-passwordHash').sort(sort).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  return {
    users: serializeUsers(items),
    pagination: {
      page,
      limit,
      total: total || 0,
      totalPages: Math.max(1, Math.ceil((total || 0) / limit)),
    },
  };
}

export async function getUserById(id) {
  assertValidObjectId(id, 'id');
  const user = await User.findById(id).select('-passwordHash');
  if (!user) {
    throw AppError.notFound('User account not found.');
  }
  return serializeUser(user);
}

export async function createUser(payload, actor) {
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

  const created = await User.create({
    fullName: payload.fullName,
    email: payload.email,
    passwordHash,
    employeeId: payload.employeeId,
    phoneNumber: payload.phoneNumber,
    role: payload.role,
    department: payload.department,
    isActive: payload.isActive ?? true,
    mustChangePassword: payload.mustChangePassword ?? false,
  });

  const serialized = serializeUser(created);
  await safeRecordAuditLog({
    eventType: 'user_management',
    module: 'users',
    action: 'USER_CREATED',
    actor,
    entityType: 'User',
    entityId: created._id,
    entityReference: created.email,
    newValues: serialized,
    description: `Admin created user ${created.email} with role "${created.role}".`,
  });

  return serialized;
}

export async function updateUser(id, payload, actor) {
  assertValidObjectId(id, 'id');
  const user = await User.findById(id).select('-passwordHash');
  if (!user) {
    throw AppError.notFound('User account not found.');
  }

  const actorId = actor?.id ?? actor?._id ?? actor?.userId;
  if (actorId && String(id) === String(actorId) && payload.role && payload.role !== user.role) {
    throw AppError.forbidden(
      'You cannot modify your own assigned role or privileges.',
      'SELF_ROLE_CHANGE_FORBIDDEN'
    );
  }

  if (payload.role && payload.role !== USER_ROLES.ADMIN) {
    await assertNotLastActiveAdmin(user, 'reassign the role of');
  }

  if (payload.email && payload.email !== user.email) {
    const emailConflict = await User.findOne({
      email: payload.email,
      _id: { $ne: user._id },
    });
    if (emailConflict) {
      throw AppError.conflict(
        'A user with this email address already exists.',
        [{ field: 'email', message: 'Email is already registered.' }],
        'DUPLICATE_EMAIL'
      );
    }
  }

  if (payload.employeeId && payload.employeeId !== user.employeeId) {
    const empConflict = await User.findOne({
      employeeId: payload.employeeId,
      _id: { $ne: user._id },
    });
    if (empConflict) {
      throw AppError.conflict(
        'A user with this employee ID already exists.',
        [{ field: 'employeeId', message: 'Employee ID is already assigned.' }],
        'DUPLICATE_EMPLOYEE_ID'
      );
    }
  }

  const previousValues = Object.fromEntries(
    Object.keys(payload).map((key) => [key, user[key] ?? null])
  );
  const prevRole = user.role;

  if ('fullName' in payload) user.fullName = payload.fullName;
  if ('email' in payload) user.email = payload.email;
  if ('employeeId' in payload) user.employeeId = payload.employeeId;
  if ('phoneNumber' in payload) user.phoneNumber = payload.phoneNumber;
  if ('role' in payload) user.role = payload.role;
  if ('department' in payload) user.department = payload.department;
  if ('mustChangePassword' in payload) user.mustChangePassword = payload.mustChangePassword;

  // Invalidate existing tokens whenever role privileges change
  if (payload.role && payload.role !== prevRole) {
    user.tokenVersion = Number(user.tokenVersion ?? 0) + 1;
  }

  await user.save();

  const roleChanged = Boolean(payload.role && payload.role !== prevRole);
  await safeRecordAuditLog({
    eventType: 'user_management',
    module: 'users',
    action: roleChanged ? 'USER_ROLE_CHANGED' : 'USER_UPDATED',
    actor,
    entityType: 'User',
    entityId: user._id,
    entityReference: user.email,
    previousValues,
    newValues: payload,
    description: roleChanged
      ? `User ${user.email} role changed from "${prevRole}" to "${user.role}".`
      : `User ${user.email} profile updated.`,
  });

  return serializeUser(user);
}

export async function updateUserStatus(id, { isActive, reason = '' }, actor) {
  assertValidObjectId(id, 'id');
  const user = await User.findById(id).select('-passwordHash');
  if (!user) {
    throw AppError.notFound('User account not found.');
  }

  const actorId = actor?.id ?? actor?._id ?? actor?.userId;
  if (!isActive && actorId && String(id) === String(actorId)) {
    throw AppError.forbidden(
      'You cannot deactivate your own administrator account.',
      'SELF_DEACTIVATION_FORBIDDEN'
    );
  }

  if (!isActive) {
    await assertNotLastActiveAdmin(user, 'deactivate');
  }

  const previousStatus = Boolean(user.isActive);
  user.isActive = isActive;
  if (!isActive) {
    // Revoke active sessions immediately upon deactivation
    user.tokenVersion = Number(user.tokenVersion ?? 0) + 1;
  } else {
    // Reset any login lockout counters when an Admin activates an account
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  }

  await user.save();

  await safeRecordAuditLog({
    eventType: 'user_management',
    module: 'users',
    action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    actor,
    entityType: 'User',
    entityId: user._id,
    entityReference: user.email,
    previousValues: { isActive: previousStatus },
    newValues: { isActive: Boolean(user.isActive), ...(reason ? { reason } : {}) },
    description: isActive
      ? `User account ${user.email} activated.${reason ? ` Reason: ${reason}` : ''}`
      : `User account ${user.email} deactivated.${reason ? ` Reason: ${reason}` : ''}`,
  });

  return serializeUser(user);
}
