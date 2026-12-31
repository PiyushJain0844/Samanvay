import { AppError } from '../utils/AppError.js';
import { USER_ROLES } from '../config/roles.js';
import { hasAllPermissions, hasAnyPermission } from '../config/permissions.js';
import { env } from '../config/env.js';

function logAuthorizationFailure(req, res, reason) {
  if (env.NODE_ENV === 'test') return;
  console.warn(
    JSON.stringify({
      event: 'AUTHZ_DENIED',
      requestId: res.locals?.requestId || null,
      method: req.method,
      path: req.originalUrl,
      userId: req.auth?.userId || null,
      role: req.auth?.role || null,
      reason,
    })
  );
}

function ensureAuthenticated(req) {
  if (!req.user || !req.auth?.role) {
    throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  }
}

/**
 * Authorizes requests matching any of the supplied roles.
 */
export function requireRoles(...allowedRoles) {
  const flatRoles = allowedRoles.flat();

  return (req, res, next) => {
    try {
      ensureAuthenticated(req);

      if (!flatRoles.includes(req.auth.role)) {
        logAuthorizationFailure(req, res, 'ROLE_NOT_ALLOWED');
        throw AppError.forbidden('You do not have permission to perform this action.', 'FORBIDDEN');
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Authorizes requests where the user's role grants ALL required permissions.
 */
export function requirePermission(...requiredPermissions) {
  const flatPermissions = requiredPermissions.flat();

  return (req, res, next) => {
    try {
      ensureAuthenticated(req);

      if (!hasAllPermissions(req.auth.role, flatPermissions)) {
        logAuthorizationFailure(req, res, 'MISSING_PERMISSION');
        throw AppError.forbidden('You do not have permission to perform this action.', 'FORBIDDEN');
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Authorizes requests where the user's role grants AT LEAST ONE candidate permission.
 */
export function requireAnyPermission(...candidatePermissions) {
  const flatPermissions = candidatePermissions.flat();

  return (req, res, next) => {
    try {
      ensureAuthenticated(req);

      if (!hasAnyPermission(req.auth.role, flatPermissions)) {
        logAuthorizationFailure(req, res, 'MISSING_ANY_PERMISSION');
        throw AppError.forbidden('You do not have permission to perform this action.', 'FORBIDDEN');
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Prevents non-admin users from assigning or modifying roles in request payloads.
 */
export function preventSelfRoleEscalation() {
  return (req, res, next) => {
    try {
      ensureAuthenticated(req);

      const requestedRole = req.body?.role;
      if (requestedRole !== undefined && req.auth.role !== USER_ROLES.ADMIN) {
        logAuthorizationFailure(req, res, 'ROLE_ESCALATION_ATTEMPT');
        throw AppError.forbidden(
          'Only an administrator may assign or modify user roles.',
          'ROLE_ESCALATION_DENIED'
        );
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
