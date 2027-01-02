import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  verifyAuthToken,
} from '../utils/jwt.js';
import { safeRecordAuditLog } from '../services/auditService.js';
import {
  loginUser,
  registerUser,
  getCurrentUser,
  changeUserPassword,
} from '../services/authService.js';

export const login = asyncHandler(async (req, res) => {
  const { token, user } = await loginUser(req.body);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  sendSuccess(res, {
    message: 'Login successful',
    data: { user },
  });
});

export const register = asyncHandler(async (req, res) => {
  const user = await registerUser(req.body, req.user);

  sendSuccess(res, {
    statusCode: 201,
    message: 'User account created successfully',
    data: { user },
  });
});

export const me = asyncHandler(async (req, res) => {
  const user = await getCurrentUser(req.auth.userId);

  sendSuccess(res, {
    message: 'Authenticated user retrieved',
    data: { user },
  });
});

export const getPermissions = asyncHandler(async (req, res) => {
  sendSuccess(res, {
    message: 'Permissions retrieved',
    data: {
      role: req.auth.role,
      permissions: req.auth.permissions,
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  let actor = req.user || null;
  if (!actor) {
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    if (cookieToken) {
      try {
        const decoded = verifyAuthToken(cookieToken);
        if (decoded?.sub) {
          actor = { id: decoded.sub, role: decoded.role || 'anonymous' };
        }
      } catch {
        // Invalid/expired cookie still logs anonymous logout attempt cleanly
      }
    }
  }

  res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions());

  await safeRecordAuditLog({
    eventType: 'auth',
    module: 'auth',
    action: 'LOGOUT',
    actor,
    entityType: 'User',
    entityId: actor?.id ?? null,
    entityReference: actor?.email || actor?.id || 'session',
    description: actor?.id
      ? `User signed out (${actor.role || 'authenticated'}).`
      : 'Session logout requested.',
  });

  sendSuccess(res, {
    message: 'Logout successful',
    data: {},
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { token, user } = await changeUserPassword(req.auth.userId, req.body);
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

  sendSuccess(res, {
    message: 'Password updated successfully. Previous sessions have been invalidated.',
    data: { user },
  });
});
