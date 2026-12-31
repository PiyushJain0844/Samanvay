import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
} from '../utils/jwt.js';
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
  const user = await registerUser(req.body);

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

export const logout = asyncHandler(async (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions());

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
