/**
 * Explicit allowlist serializer ensuring sensitive authentication fields
 * (such as passwordHash, lockout counters, and internal Mongoose metadata)
 * are never returned in API responses or logs.
 */
export function serializeUser(user) {
  if (!user) return null;

  const source = typeof user.toObject === 'function' ? user.toObject({ virtuals: true }) : user;
  const id = source.id ?? (source._id ? String(source._id) : undefined);

  return {
    id,
    fullName: source.fullName,
    email: source.email,
    employeeId: source.employeeId ?? null,
    phoneNumber: source.phoneNumber ?? null,
    role: source.role,
    department: source.department ?? null,
    isActive: Boolean(source.isActive),
    lastLoginAt: source.lastLoginAt ?? null,
    createdAt: source.createdAt ?? null,
    updatedAt: source.updatedAt ?? null,
  };
}

export function serializeUsers(users = []) {
  return Array.isArray(users) ? users.map(serializeUser) : [];
}
