import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

function shouldSkipRateLimit() {
  return env.NODE_ENV === 'test' && process.env.FORCE_RATE_LIMIT !== 'true';
}

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 300,
  message = 'Too many requests. Please try again later.',
  skip = shouldSkipRateLimit,
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip,
    handler(_req, res) {
      return res.status(429).json({
        success: false,
        message,
        errors: [],
        code: 'RATE_LIMITED',
      });
    },
  });
}

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many authentication attempts. Please try again later.',
});

export const authSensitiveRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many account security requests. Please try again later.',
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'API rate limit exceeded. Please slow down and try again shortly.',
});
