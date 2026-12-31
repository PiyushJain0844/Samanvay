import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

export function requestIdMiddleware(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    typeof incomingId === 'string' && incomingId.trim().length > 0
      ? incomingId.trim()
      : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function notFoundHandler(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || 500;
  const code = err.code || (statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const message =
    statusCode === 500 && env.NODE_ENV === 'production'
      ? 'An unexpected error occurred.'
      : err.message || 'An unexpected error occurred.';

  if (statusCode >= 500 && env.NODE_ENV !== 'test') {
    console.error(`[${res.locals.requestId}]`, err);
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details: err.details || [],
      requestId: res.locals.requestId || null,
    },
  });
}
