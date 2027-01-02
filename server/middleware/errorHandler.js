import crypto from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/apiResponse.js';
import { env } from '../config/env.js';

const VALID_REQUEST_ID_REGEX = /^[A-Za-z0-9_-]{8,64}$/;

export function requestIdMiddleware(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  const trimmed = typeof incomingId === 'string' ? incomingId.trim() : '';
  const requestId = VALID_REQUEST_ID_REGEX.test(trimmed) ? trimmed : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function notFoundHandler(req, _res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      errors: err.errors,
    };
  }

  // Invalid JSON body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON payload in request body.',
      errors: [{ field: 'body', message: 'Request body must be valid JSON.' }],
    };
  }

  // Zod validation error
  if (err?.name === 'ZodError' && Array.isArray(err.issues)) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid request data.',
      errors: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'request',
        message: issue.message,
      })),
    };
  }

  // Mongoose ValidationError
  if (err?.name === 'ValidationError' && err.errors) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Database validation failed.',
      errors: Object.values(err.errors).map((item) => ({
        field: item.path,
        message: item.message,
      })),
    };
  }

  // Mongoose invalid ObjectId / CastError
  if (err?.name === 'CastError') {
    return {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `Invalid identifier for field "${err.path}".`,
      errors: [{ field: err.path, message: 'Invalid value format.' }],
    };
  }

  // MongoDB duplicate key error (E11000)
  if (err?.code === 11000) {
    const duplicateFields = Object.keys(err.keyPattern || err.keyValue || {});
    const label = duplicateFields.length > 0 ? duplicateFields.join(', ') : 'unique field';
    return {
      statusCode: 409,
      code: 'CONFLICT',
      message: `A record with the same ${label} already exists.`,
      errors: duplicateFields.map((field) => ({
        field,
        message: 'Value must be unique.',
      })),
    };
  }

  // JWT authentication errors
  if (err?.name === 'TokenExpiredError') {
    return {
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Authentication token has expired.',
      errors: [],
    };
  }

  if (err?.name === 'JsonWebTokenError') {
    return {
      statusCode: 401,
      code: 'AUTH_REQUIRED',
      message: 'Invalid authentication token.',
      errors: [],
    };
  }

  // CORS rejection or unexpected server error
  const statusCode = Number.isInteger(err?.statusCode) && err.statusCode >= 400 ? err.statusCode : 500;
  return {
    statusCode,
    code: statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    message:
      statusCode === 500
        ? 'An unexpected internal server error occurred.'
        : err?.message || 'Request failed.',
    errors: [],
  };
}

export function errorHandler(err, _req, res, _next) {
  const normalized = normalizeError(err);

  if (normalized.statusCode >= 500 && env.NODE_ENV !== 'test') {
    const safeSummary = {
      requestId: res.locals.requestId || 'no-req-id',
      name: err?.name || 'Error',
      code: normalized.code,
      message: err?.message || 'Unexpected error',
    };
    if (env.NODE_ENV === 'development' && err?.stack) {
      console.error(safeSummary, err.stack);
    } else {
      console.error(JSON.stringify(safeSummary));
    }
  }

  return sendError(res, normalized);
}
