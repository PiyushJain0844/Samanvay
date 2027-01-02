import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from '../../server/node_modules/mongoose/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const RUNTIME_STATE_FILE = path.resolve(__dirname, '../.e2e-runtime.json');

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 27199;
      srv.close(() => resolve(port));
    });
  });
}

export function findMongodExecutable() {
  if (process.env.MONGOD_PATH && fs.existsSync(process.env.MONGOD_PATH)) {
    return process.env.MONGOD_PATH;
  }

  const candidates = [
    'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe',
    'C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe',
    '/usr/bin/mongod',
    '/usr/local/bin/mongod',
    '/opt/homebrew/bin/mongod',
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'mongod';
}

export function assertSafeE2eUri(uri) {
  const withoutQuery = uri.split('?')[0];
  const segments = withoutQuery.split('/').filter(Boolean);
  const dbName = segments.length >= 3 ? segments[segments.length - 1] : '';
  if (!dbName || !/(test|e2e)/i.test(dbName)) {
    throw new Error(
      `Refusing to run E2E suite against non-test database "${dbName || 'unknown'}". ` +
        'Database name must include "test" or "e2e".'
    );
  }
  return dbName;
}

export async function waitForHttpReady(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status < 500) {
        return;
      }
    } catch {
      // Wait and retry until server binds
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for HTTP endpoint: ${url}`);
}

export async function startE2eEnvironment() {
  let mongodProc = null;
  let tempDbDir = null;
  let mongoUri = (process.env.MONGODB_E2E_URI || '').trim();
  let dbName;

  if (mongoUri) {
    dbName = assertSafeE2eUri(mongoUri);
  } else {
    const mongodBin = findMongodExecutable();
    const mongoPort = await getFreePort();
    tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'samanvay-e2e-mdb-'));

    mongodProc = spawn(
      mongodBin,
      [
        '--dbpath',
        tempDbDir,
        '--port',
        String(mongoPort),
        '--bind_ip',
        '127.0.0.1',
        '--replSet',
        'rs0',
        '--oplogSize',
        '10',
        '--noauth',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    await new Promise((resolve, reject) => {
      let stderr = '';
      const timer = setTimeout(() => {
        reject(new Error(`Timed out starting ephemeral E2E mongod. ${stderr}`));
      }, 15000);

      mongodProc.once('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`Failed to launch mongod (${mongodBin}): ${err.message}`));
      });

      mongodProc.stdout.on('data', (chunk) => {
        if (String(chunk).includes('Waiting for connections')) {
          clearTimeout(timer);
          resolve();
        }
      });

      mongodProc.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
    });

    dbName = `samanvay_e2e_test_${process.pid}`;
    const bootstrapUri = `mongodb://127.0.0.1:${mongoPort}/${dbName}?directConnection=true`;
    await mongoose.connect(bootstrapUri, { serverSelectionTimeoutMS: 5000 });
    await mongoose.connection.db.admin().command({
      replSetInitiate: {
        _id: 'rs0',
        members: [{ _id: 0, host: `127.0.0.1:${mongoPort}` }],
      },
    });
    for (let i = 0; i < 40; i += 1) {
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      if (hello.isWritablePrimary) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    await mongoose.disconnect();
    mongoUri = `mongodb://127.0.0.1:${mongoPort}/${dbName}?replicaSet=rs0`;
  }

  const backendPort = 5056;
  const frontendPort = 4173;
  const jwtSecret = crypto.randomBytes(32).toString('hex');

  const serverProc = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT_DIR, 'server'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(backendPort),
      CLIENT_URL: `http://127.0.0.1:${frontendPort}`,
      MONGODB_URI: mongoUri,
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '30m',
      BCRYPT_SALT_ROUNDS: '10',
      COOKIE_SECURE: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await waitForHttpReady(`http://127.0.0.1:${backendPort}/api/health`);

  const clientBin = path.join(ROOT_DIR, 'client', 'node_modules', 'vite', 'bin', 'vite.js');
  const clientProc = spawn(
    process.execPath,
    [clientBin, '--host', '127.0.0.1', '--port', String(frontendPort), '--strictPort'],
    {
      cwd: path.join(ROOT_DIR, 'client'),
      env: {
        ...process.env,
        VITE_API_PROXY_TARGET: `http://127.0.0.1:${backendPort}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  await waitForHttpReady(`http://127.0.0.1:${frontendPort}/login`);

  const runtimeInfo = {
    mongoUri,
    dbName,
    backendUrl: `http://127.0.0.1:${backendPort}`,
    frontendUrl: `http://127.0.0.1:${frontendPort}`,
    tempDbDir,
    pids: {
      mongod: mongodProc?.pid || null,
      server: serverProc.pid,
      client: clientProc.pid,
    },
  };
  fs.writeFileSync(RUNTIME_STATE_FILE, JSON.stringify(runtimeInfo, null, 2));

  return { mongodProc, serverProc, clientProc, tempDbDir, runtimeInfo };
}
