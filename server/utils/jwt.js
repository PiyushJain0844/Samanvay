import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

export const AUTH_COOKIE_NAME = 'samanvay_token';

const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

export function parseDurationToMs(value = '15m') {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value * 1000;
  }
  const match = String(value).trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    return 15 * 60 * 1000;
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  return amount * DURATION_UNITS_MS[unit];
}

function getJwtSecret() {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 16) {
    throw new AppError(
      'Authentication service is not configured.',
      500,
      'JWT_CONFIG_MISSING'
    );
  }
  return env.JWT_SECRET;
}

export function signAuthToken(user) {
  const payload = {
    sub: String(user._id ?? user.id),
    role: user.role,
    tv: Number(user.tokenVersion ?? 0),
  };

  return jwt.sign(payload, getJwtSecret(), {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: 'samanvay-api',
    audience: 'samanvay-client',
  });
}

export function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: 'samanvay-api',
    audience: 'samanvay-client',
  });
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: parseDurationToMs(env.JWT_EXPIRES_IN),
  };
}

export function getClearAuthCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
  };
}
