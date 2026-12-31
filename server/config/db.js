import mongoose from 'mongoose';
import { env } from './env.js';

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

/**
 * Redacts MongoDB connection strings and credentials from log/error text.
 */
export function redactMongoUri(value = '') {
  return String(value).replace(/mongodb(\+srv)?:\/\/[^\s"'<>]+/gi, (match) => {
    const scheme = match.toLowerCase().startsWith('mongodb+srv://')
      ? 'mongodb+srv://'
      : 'mongodb://';
    return `${scheme}[REDACTED]`;
  });
}

function isValidMongoScheme(uri) {
  return typeof uri === 'string' && /^mongodb(\+srv)?:\/\/.+/.test(uri.trim());
}

export function buildConnectionOptions(overrides = {}) {
  return {
    maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
    serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    autoIndex: env.MONGODB_AUTO_INDEX,
    ...overrides,
  };
}

export function registerDbEventListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    if (env.NODE_ENV !== 'test') {
      console.log('MongoDB connection established.');
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (env.NODE_ENV !== 'test') {
      console.log('MongoDB connection re-established.');
    }
  });

  mongoose.connection.on('disconnected', () => {
    if (env.NODE_ENV !== 'test') {
      console.warn('MongoDB disconnected.');
    }
  });

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', redactMongoUri(err?.message || 'Unknown error'));
  });
}

export function isDbReady() {
  return mongoose.connection.readyState === 1;
}

export function getDbStatus() {
  const state = mongoose.connection.readyState;
  if (state === 0 && !env.MONGODB_URI) {
    return 'not_configured';
  }
  return READY_STATES[state] || 'unknown';
}

export async function checkDbPing() {
  if (!isDbReady() || !mongoose.connection.db) {
    return false;
  }
  await mongoose.connection.db.admin().ping();
  return true;
}

export async function checkTransactionSupport() {
  if (!isDbReady() || !mongoose.connection.db) {
    return { supported: false, topology: 'disconnected' };
  }
  try {
    const info = await mongoose.connection.db.admin().command({ hello: 1 });
    if (info.setName) {
      return { supported: true, topology: 'replica_set' };
    }
    if (info.msg === 'isdbgrid') {
      return { supported: true, topology: 'sharded' };
    }
    return { supported: false, topology: 'standalone' };
  } catch {
    return { supported: false, topology: 'unknown' };
  }
}

export async function connectDB(mongoUri = env.MONGODB_URI, overrides = {}) {
  const trimmedUri = typeof mongoUri === 'string' ? mongoUri.trim() : '';

  if (!trimmedUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  if (!isValidMongoScheme(trimmedUri)) {
    throw new Error(
      'Invalid MONGODB_URI format. Expected a connection string starting with mongodb:// or mongodb+srv://.'
    );
  }

  registerDbEventListeners();

  try {
    await mongoose.connect(trimmedUri, buildConnectionOptions(overrides));
    return mongoose.connection;
  } catch (err) {
    const safeMessage = redactMongoUri(err?.message || 'Failed to connect to MongoDB.');
    const wrapped = new Error(`MongoDB connection failed: ${safeMessage}`);
    wrapped.code = err?.code || 'DB_CONNECTION_FAILED';
    throw wrapped;
  }
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
