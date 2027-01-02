import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import mongoose from 'mongoose';
import request from 'supertest';
import { env } from '../../config/env.js';
import { USER_ROLES } from '../../config/roles.js';
import { User } from '../../models/User.js';
import { hashPassword } from '../../utils/password.js';

let mongodProcess = null;
let tempDbDir = null;
let activeDbName = null;
let usingExternalUri = false;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 27099;
      srv.close(() => resolve(port));
    });
  });
}

function findMongodExecutable() {
  if (process.env.MONGOD_PATH && fs.existsSync(process.env.MONGOD_PATH)) {
    return process.env.MONGOD_PATH;
  }

  const windowsCandidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
  ];
  const unixCandidates = [
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
    '/opt/homebrew/bin/mongod',
  ];

  for (const candidate of [...windowsCandidates, ...unixCandidates]) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return 'mongod';
}

function assertSafeTestDatabaseUri(uri) {
  const withoutQuery = uri.split('?')[0];
  const segments = withoutQuery.split('/').filter(Boolean);
  const dbName = segments.length >= 3 ? segments[segments.length - 1] : '';
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `Refusing to run integration tests against non-test database "${dbName || 'unknown'}". ` +
        'MONGODB_TEST_URI database name must contain "test".'
    );
  }
  return dbName;
}

function appendWorkerSuffix(uri) {
  const [base, query] = uri.split('?');
  const suffix = `_${process.env.VITEST_POOL_ID || process.pid}`;
  const scopedBase = `${base}${suffix}`;
  return query ? `${scopedBase}?${query}` : scopedBase;
}

async function launchEphemeralReplicaSet() {
  const mongodBin = findMongodExecutable();
  const port = await getFreePort();
  tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'samanvay-int-mdb-'));

  const args = [
    '--dbpath',
    tempDbDir,
    '--port',
    String(port),
    '--bind_ip',
    '127.0.0.1',
    '--replSet',
    'rs0',
    '--oplogSize',
    '10',
    '--noauth',
  ];

  mongodProcess = spawn(mongodBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ephemeral mongod startup. ${stderr}`));
    }, 15000);

    mongodProcess.once('error', (err) => {
      clearTimeout(timer);
      reject(
        new Error(
          `Failed to start mongod (${mongodBin}). Configure MONGODB_TEST_URI or MONGOD_PATH. ${err.message}`
        )
      );
    });

    mongodProcess.once('exit', (code) => {
      if (code !== 0 && code !== null) {
        clearTimeout(timer);
        reject(new Error(`ephemeral mongod exited unexpectedly (${code}): ${stderr}`));
      }
    });

    mongodProcess.stdout.on('data', (chunk) => {
      if (String(chunk).includes('Waiting for connections')) {
        clearTimeout(timer);
        resolve();
      }
    });

    mongodProcess.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
  });

  const dbName = `samanvay_integration_test_${process.pid}`;
  const bootstrapUri = `mongodb://127.0.0.1:${port}/${dbName}?directConnection=true`;
  await mongoose.connect(bootstrapUri, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: true,
  });

  await mongoose.connection.db.admin().command({
    replSetInitiate: {
      _id: 'rs0',
      members: [{ _id: 0, host: `127.0.0.1:${port}` }],
    },
  });

  for (let i = 0; i < 40; i += 1) {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (hello.isWritablePrimary) break;
    await new Promise((r) => setTimeout(r, 150));
  }

  // Reconnect using replicaSet=rs0 so driver topology reports ReplicaSetWithPrimary for multi-doc transactions
  await mongoose.disconnect();
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${dbName}?replicaSet=rs0`, {
    serverSelectionTimeoutMS: 5000,
    autoIndex: true,
  });

  activeDbName = dbName;
}

/**
 * Connects integration tests to an isolated test MongoDB instance.
 * Configures test-only runtime environment values without hardcoded production secrets.
 */
export async function startTestDatabase() {
  process.env.NODE_ENV = 'test';
  env.NODE_ENV = 'test';
  env.COOKIE_SECURE = false;
  env.BCRYPT_SALT_ROUNDS = 10;
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  const configuredUri = (process.env.MONGODB_TEST_URI || '').trim();
  if (configuredUri) {
    assertSafeTestDatabaseUri(configuredUri);
    usingExternalUri = true;
    const scopedUri = appendWorkerSuffix(configuredUri);
    activeDbName = assertSafeTestDatabaseUri(scopedUri);
    await mongoose.connect(scopedUri, {
      serverSelectionTimeoutMS: 5000,
      autoIndex: true,
    });
  } else {
    usingExternalUri = false;
    await launchEphemeralReplicaSet();
  }

  await Promise.all(
    Object.values(mongoose.models).map((model) =>
      typeof model.createIndexes === 'function' ? model.createIndexes().catch(() => {}) : null
    )
  );
}

/**
 * Cleans every collection safely inside the active test database.
 */
export async function clearTestDatabase() {
  if (mongoose.connection.readyState !== 1) return;
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((col) => col.deleteMany({})));
}

/**
 * Drops the isolated test database, closes Mongoose, and stops any ephemeral mongod.
 */
export async function stopTestDatabase() {
  try {
    if (mongoose.connection.readyState === 1) {
      if (activeDbName && /test/i.test(activeDbName)) {
        await mongoose.connection.dropDatabase().catch(() => {});
      }
      await mongoose.disconnect();
    }
  } finally {
    if (mongodProcess && !usingExternalUri) {
      const proc = mongodProcess;
      mongodProcess = null;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 4000);
        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        proc.kill();
      });
    }

    if (tempDbDir) {
      const dir = tempDbDir;
      tempDbDir = null;
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
  }
}

/**
 * Creates isolated test users for all 6 Samanvay roles via the User model and
 * authenticates them via POST /api/auth/login so cookies & sessions behave like production.
 */
export async function seedAndLoginRoleUsers(app) {
  const testPassword = `Sam@${crypto.randomBytes(6).toString('hex')}9!`;
  const runSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();

  const definitions = [
    { key: 'admin', role: USER_ROLES.ADMIN, department: 'administration', fullName: 'Admin Tester' },
    {
      key: 'pm',
      role: USER_ROLES.PURCHASE_MANAGER,
      department: 'procurement',
      fullName: 'Purchase Manager Tester',
    },
    {
      key: 'gate',
      role: USER_ROLES.GATE_STAFF,
      department: 'security',
      fullName: 'Gate Staff Tester',
    },
    {
      key: 'wh',
      role: USER_ROLES.WAREHOUSE_STAFF,
      department: 'warehouse',
      fullName: 'Warehouse Staff Tester',
    },
    {
      key: 'prod',
      role: USER_ROLES.PRODUCTION_MANAGER,
      department: 'production',
      fullName: 'Production Manager Tester',
    },
    {
      key: 'plant',
      role: USER_ROLES.PLANT_MANAGER,
      department: 'management',
      fullName: 'Plant Manager Tester',
    },
  ];

  const actors = { password: testPassword };
  const hashedPassword = await hashPassword(testPassword);

  for (let i = 0; i < definitions.length; i += 1) {
    const def = definitions[i];
    const userDoc = await User.create({
      fullName: def.fullName,
      email: `${def.key}.${runSuffix.toLowerCase()}@samanvay-test.local`,
      passwordHash: hashedPassword,
      employeeId: `EMP-${def.key.toUpperCase()}-${runSuffix}`,
      phoneNumber: `+91987654321${i}`,
      role: def.role,
      department: def.department,
      isActive: true,
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: userDoc.email,
      password: testPassword,
    });

    if (loginRes.status !== 200) {
      throw new Error(`Test user login failed for ${def.role}: ${loginRes.status} ${JSON.stringify(loginRes.body)}`);
    }

    const cookies = loginRes.headers['set-cookie'];
    const cookie = Array.isArray(cookies) ? cookies[0].split(';')[0] : cookies;

    actors[def.key] = {
      id: String(userDoc._id),
      doc: userDoc,
      email: userDoc.email,
      role: def.role,
      cookie,
    };
  }

  return actors;
}
