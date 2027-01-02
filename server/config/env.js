import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(5000),
  CLIENT_URL: z.string().optional(),
  CLIENT_ORIGIN: z.string().optional(),
  MONGODB_URI: z.string().optional(),
  MONGO_URI: z.string().optional(),
  MONGODB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  MONGODB_AUTO_INDEX: z.enum(['true', 'false']).optional(),
  JWT_SECRET: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_EXPIRES_IN: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).optional(),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).optional(),
});

export function validateEnv(sourceEnv = process.env) {
  const parsed = rawEnvSchema.safeParse(sourceEnv);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration: ${details.join('; ')}`);
  }

  const data = parsed.data;
  const clientUrl = (data.CLIENT_URL || data.CLIENT_ORIGIN || 'http://localhost:5173').trim();
  const mongodbUri = (data.MONGODB_URI || data.MONGO_URI || '').trim();
  const jwtSecret = (data.JWT_SECRET || data.JWT_ACCESS_SECRET || '').trim();
  const jwtExpiresIn = (data.JWT_EXPIRES_IN || data.JWT_ACCESS_EXPIRES_IN || '15m').trim();
  const autoIndex =
    data.MONGODB_AUTO_INDEX !== undefined
      ? data.MONGODB_AUTO_INDEX === 'true'
      : data.NODE_ENV !== 'production';

  if (data.NODE_ENV === 'production') {
    const missing = [];
    if (!(data.CLIENT_URL || data.CLIENT_ORIGIN)) missing.push('CLIENT_URL');
    if (!mongodbUri) missing.push('MONGODB_URI');
    if (!jwtSecret) missing.push('JWT_SECRET');

    if (missing.length > 0) {
      throw new Error(
        `Missing required production environment variable(s): ${missing.join(', ')}`
      );
    }

    if (jwtSecret.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production.');
    }

    if (/^(replace_with|changeme|secret|default)/i.test(jwtSecret)) {
      throw new Error('JWT_SECRET must not use a placeholder value in production.');
    }
  }

  const allowedOrigins = clientUrl
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const cookieSameSite =
    data.COOKIE_SAME_SITE ?? (data.NODE_ENV === 'production' ? 'none' : 'strict');
  const cookieSecure =
    data.NODE_ENV === 'production' || cookieSameSite === 'none'
      ? true
      : Boolean(data.COOKIE_SECURE);
  const trustProxy =
    data.TRUST_PROXY !== undefined
      ? data.TRUST_PROXY
      : data.NODE_ENV === 'production'
        ? 1
        : 0;

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    CLIENT_URL: clientUrl,
    ALLOWED_ORIGINS: allowedOrigins,
    MONGODB_URI: mongodbUri,
    MONGODB_MAX_POOL_SIZE: data.MONGODB_MAX_POOL_SIZE,
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: data.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    MONGODB_AUTO_INDEX: autoIndex,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: jwtExpiresIn,
    JWT_REFRESH_SECRET: (data.JWT_REFRESH_SECRET || '').trim(),
    JWT_REFRESH_EXPIRES_IN: data.JWT_REFRESH_EXPIRES_IN,
    BCRYPT_SALT_ROUNDS: data.BCRYPT_SALT_ROUNDS,
    TRUST_PROXY: trustProxy,
    COOKIE_SECURE: cookieSecure,
    COOKIE_SAME_SITE: cookieSameSite,
  };
}

export const env = validateEnv(process.env);
