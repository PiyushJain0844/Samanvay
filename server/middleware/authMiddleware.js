import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/jwt.js';
import { isValidObjectId, applyLean } from '../utils/dbHelpers.js';
import { serializeUser } from '../utils/userSerializer.js';
import { getPermissionsForRole } from '../config/permissions.js';

function extractToken(req) {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const headerToken = authHeader.slice(7).trim();
    if (headerToken.length > 0) {
      return headerToken;
    }
  }

  return null;
}

export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  }

  const payload = verifyAuthToken(token);
  if (!payload?.sub || !isValidObjectId(payload.sub)) {
    throw AppError.unauthorized('Invalid authentication token.', 'AUTH_REQUIRED');
  }

  const user = await applyLean(User.findById(payload.sub));
  if (!user) {
    throw AppError.unauthorized('Authentication token is no longer valid.', 'AUTH_REQUIRED');
  }

  if (!user.isActive) {
    throw AppError.forbidden('Account is inactive. Contact your administrator.', 'ACCOUNT_INACTIVE');
  }

  if (Number(user.tokenVersion ?? 0) !== Number(payload.tv ?? 0)) {
    throw AppError.unauthorized(
      'Session has been invalidated. Please sign in again.',
      'TOKEN_REVOKED'
    );
  }

  const safeUser = serializeUser(user);
  req.user = safeUser;
  req.auth = {
    userId: safeUser.id,
    role: safeUser.role,
    permissions: getPermissionsForRole(safeUser.role),
  };
  next();
});

export { requireRoles } from './rbacMiddleware.js';
