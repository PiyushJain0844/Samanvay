import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  redactMongoUri,
  buildConnectionOptions,
  connectDB,
  disconnectDB,
  getDbStatus,
  isDbReady,
  checkDbPing,
  checkTransactionSupport,
} from '../config/db.js';
import { env } from '../config/env.js';
import {
  COLLECTION_NAMES,
  isValidObjectId,
  assertValidObjectId,
  withTransaction,
  buildDateRangeFilter,
} from '../utils/dbHelpers.js';
import app from '../app.js';

function withReadyState(state, fn) {
  const original = mongoose.connection.readyState;
  const conn = mongoose.connection;
  conn._readyState = state;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      conn._readyState = original;
    });
}

describe('MongoDB config and safety helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redacts credentials and query strings from MongoDB URIs', () => {
    const raw =
      'Failed connecting to mongodb+srv://admin:SuperSecret123@cluster0.example.net/samanvay?retryWrites=true';
    const redacted = redactMongoUri(raw);

    expect(redacted).toContain('mongodb+srv://[REDACTED]');
    expect(redacted).not.toContain('admin');
    expect(redacted).not.toContain('SuperSecret123');
    expect(redacted).not.toContain('cluster0.example.net');
  });

  it('builds Mongoose 8 compatible connection options without deprecated flags', () => {
    const opts = buildConnectionOptions();
    expect(opts.maxPoolSize).toBeGreaterThan(0);
    expect(opts.serverSelectionTimeoutMS).toBeGreaterThan(0);
    expect(opts).not.toHaveProperty('useNewUrlParser');
    expect(opts).not.toHaveProperty('useUnifiedTopology');
  });

  it('rejects empty or invalid URI scheme before connecting', async () => {
    await expect(connectDB('')).rejects.toThrow(/MONGODB_URI is required/);
    await expect(connectDB('postgres://user:pass@localhost/db')).rejects.toThrow(
      /Invalid MONGODB_URI format/
    );
  });

  it('redacts credentials when mongoose.connect fails', async () => {
    vi.spyOn(mongoose, 'connect').mockRejectedValueOnce(
      new Error('Authentication failed for mongodb://secretUser:secretPass@127.0.0.1:27017/samanvay')
    );

    await expect(connectDB('mongodb://secretUser:secretPass@127.0.0.1:27017/samanvay')).rejects.toThrow(
      /mongodb:\/\/\[REDACTED\]/
    );
  });

  it('connects cleanly when mongoose.connect resolves', async () => {
    const spy = vi.spyOn(mongoose, 'connect').mockResolvedValueOnce(mongoose);

    const conn = await connectDB('mongodb://127.0.0.1:27017/samanvay?replicaSet=rs0');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(conn).toBe(mongoose.connection);
  });

  it('disconnects safely when connected and is a no-op when disconnected', async () => {
    const disconnectSpy = vi.spyOn(mongoose, 'disconnect').mockResolvedValueOnce();
    await withReadyState(0, async () => {
      await disconnectDB();
      expect(disconnectSpy).not.toHaveBeenCalled();
    });

    await withReadyState(1, async () => {
      await disconnectDB();
      expect(disconnectSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('reports real Mongoose state and returns 503 degraded when MONGODB_URI is set but DB is down', async () => {
    const origUri = env.MONGODB_URI;
    env.MONGODB_URI = 'mongodb://127.0.0.1:27017/samanvay';

    try {
      await withReadyState(0, async () => {
        expect(getDbStatus()).toBe('disconnected');
        expect(isDbReady()).toBe(false);
        expect(await checkDbPing()).toBe(false);

        const res = await request(app).get('/api/health');
        expect(res.status).toBe(503);
        expect(res.body.data.status).toBe('degraded');
        expect(res.body.data.database).toBe('disconnected');
        expect(res.body.data.databaseReady).toBe(false);
      });
    } finally {
      env.MONGODB_URI = origUri;
    }
  });

  it('detects connected state as healthy 200 on /api/health', async () => {
    const origUri = env.MONGODB_URI;
    env.MONGODB_URI = 'mongodb://127.0.0.1:27017/samanvay';

    try {
      await withReadyState(1, async () => {
        expect(getDbStatus()).toBe('connected');
        expect(isDbReady()).toBe(true);

        const res = await request(app).get('/api/health');
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('ok');
        expect(res.body.data.database).toBe('connected');
        expect(res.body.data.databaseReady).toBe(true);
      });
    } finally {
      env.MONGODB_URI = origUri;
    }
  });

  it('checks transaction support topology safely', async () => {
    await withReadyState(0, async () => {
      expect(await checkTransactionSupport()).toEqual({ supported: false, topology: 'disconnected' });
    });
  });
});

describe('Database conventions and helpers', () => {
  it('defines canonical collection names from DATABASE_DESIGN.md', () => {
    expect(COLLECTION_NAMES.USERS).toBe('users');
    expect(COLLECTION_NAMES.PURCHASE_ORDERS).toBe('purchaseOrders');
    expect(COLLECTION_NAMES.GOODS_RECEIPTS).toBe('goodsReceipts');
    expect(COLLECTION_NAMES.INVENTORY_BALANCES).toBe('inventoryBalances');
    expect(COLLECTION_NAMES.STOCK_TRANSACTIONS).toBe('stockTransactions');
    expect(COLLECTION_NAMES.AUDIT_LOGS).toBe('auditLogs');
  });

  it('validates MongoDB ObjectIds strictly', () => {
    const validId = new mongoose.Types.ObjectId().toString();
    expect(isValidObjectId(validId)).toBe(true);
    expect(assertValidObjectId(validId, 'materialId')).toBe(validId);

    expect(isValidObjectId('not-an-id')).toBe(false);
    expect(() => assertValidObjectId('not-an-id', 'materialId')).toThrow(/Invalid identifier/);
  });

  it('withTransaction runs callback inside session and always ends session', async () => {
    const fakeSession = {
      withTransaction: vi.fn(async (cb) => cb()),
      endSession: vi.fn(async () => {}),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValueOnce(fakeSession);

    const out = await withTransaction(async (session) => {
      expect(session).toBe(fakeSession);
      return 'committed';
    });

    expect(out).toBe('committed');
    expect(fakeSession.withTransaction).toHaveBeenCalledTimes(1);
    expect(fakeSession.endSession).toHaveBeenCalledTimes(1);
  });

  it('buildDateRangeFilter normalizes YYYY-MM-DD toDate to end-of-day UTC and ignores invalid inputs', () => {
    expect(buildDateRangeFilter('orderDate', undefined, undefined)).toEqual({});
    expect(buildDateRangeFilter('orderDate', 'not-a-date', 'still-bad')).toEqual({});

    const range = buildDateRangeFilter('orderDate', '2026-03-01', '2026-03-08');
    expect(range.orderDate.$gte.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(range.orderDate.$lte.toISOString()).toBe('2026-03-08T23:59:59.999Z');

    const exact = buildDateRangeFilter('orderDate', '2026-03-01T08:00:00.000Z', '2026-03-08T12:30:00.000Z');
    expect(exact.orderDate.$lte.toISOString()).toBe('2026-03-08T12:30:00.000Z');
  });
});
