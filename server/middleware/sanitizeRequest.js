const BLOCKED_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isUnsafeKey(key) {
  return (
    BLOCKED_PROTO_KEYS.has(key) ||
    key.startsWith('$') ||
    key.includes('.')
  );
}

/**
 * Recursively strips MongoDB operator keys (`$...`, keys with `.`), prototype
 * pollution keys, and null bytes from request inputs without mutating legitimate data.
 */
export function sanitizeValue(value, depth = 0) {
  if (depth > 15 || value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return value.includes('\0') ? value.replace(/\0/g, '') : value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (isUnsafeKey(key)) continue;
      clean[key] = sanitizeValue(val, depth + 1);
    }
    return clean;
  }

  return value;
}

/**
 * Normalizes query objects: prevents Mongo operator injection and coerces
 * duplicate scalar query parameters (HTTP Parameter Pollution) to the last value.
 */
export function sanitizeQuery(queryObj) {
  if (!queryObj || typeof queryObj !== 'object') return {};
  const clean = {};
  for (const [key, val] of Object.entries(queryObj)) {
    if (isUnsafeKey(key)) continue;
    const scalar = Array.isArray(val) ? val[val.length - 1] : val;
    clean[key] = sanitizeValue(scalar, 1);
  }
  return clean;
}

export function sanitizeRequest(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeQuery(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params);
  }
  next();
}
