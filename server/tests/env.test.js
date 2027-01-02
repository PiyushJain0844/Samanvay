import { describe, it, expect } from 'vitest';
import { validateEnv } from '../config/env.js';

describe('validateEnv', () => {
  it('provides safe defaults in development when optional vars are omitted', () => {
    const cfg = validateEnv({ NODE_ENV: 'development' });

    expect(cfg.NODE_ENV).toBe('development');
    expect(cfg.PORT).toBe(5000);
    expect(cfg.CLIENT_URL).toBe('http://localhost:5173');
    expect(cfg.ALLOWED_ORIGINS).toEqual(['http://localhost:5173']);
    expect(cfg.MONGODB_URI).toBe('');
    expect(cfg.JWT_EXPIRES_IN).toBe('15m');
    expect(cfg.COOKIE_SECURE).toBe(false);
    expect(cfg.COOKIE_SAME_SITE).toBe('strict');
    expect(cfg.TRUST_PROXY).toBe(0);
  });

  it('accepts primary env variable names and comma-separated CLIENT_URL', () => {
    const cfg = validateEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      CLIENT_URL: 'https://app.samanvay.local, https://admin.samanvay.local',
      MONGODB_URI: 'mongodb+srv://cluster.example.net/samanvay',
      JWT_SECRET: 'a_very_strong_random_secret_value_with_32plus_chars',
      JWT_EXPIRES_IN: '30m',
    });

    expect(cfg.PORT).toBe(8080);
    expect(cfg.ALLOWED_ORIGINS).toEqual([
      'https://app.samanvay.local',
      'https://admin.samanvay.local',
    ]);
    expect(cfg.COOKIE_SECURE).toBe(true);
    expect(cfg.COOKIE_SAME_SITE).toBe('none');
    expect(cfg.TRUST_PROXY).toBe(1);
    expect(cfg.JWT_EXPIRES_IN).toBe('30m');
  });

  it('fails fast in production when required variables are missing', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(
      /Missing required production environment variable\(s\): CLIENT_URL, MONGODB_URI, JWT_SECRET/
    );
  });

  it('fails fast in production when JWT_SECRET is shorter than 32 characters', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://app.samanvay.local',
        MONGODB_URI: 'mongodb+srv://cluster.example.net/samanvay',
        JWT_SECRET: 'too_short',
      })
    ).toThrow(/at least 32 characters/);
  });

  it('supports legacy alias keys for backwards compatibility', () => {
    const cfg = validateEnv({
      NODE_ENV: 'development',
      CLIENT_ORIGIN: 'http://localhost:3000',
      MONGO_URI: 'mongodb://127.0.0.1:27017/test',
      JWT_ACCESS_SECRET: 'legacy_secret_value_12345678901234',
      JWT_ACCESS_EXPIRES_IN: '20m',
    });

    expect(cfg.CLIENT_URL).toBe('http://localhost:3000');
    expect(cfg.MONGODB_URI).toBe('mongodb://127.0.0.1:27017/test');
    expect(cfg.JWT_SECRET).toBe('legacy_secret_value_12345678901234');
    expect(cfg.JWT_EXPIRES_IN).toBe('20m');
  });
});
