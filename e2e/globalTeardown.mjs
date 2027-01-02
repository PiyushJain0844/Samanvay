import fs from 'node:fs';
import mongoose from '../server/node_modules/mongoose/index.js';
import { RUNTIME_STATE_FILE } from './helpers/e2eRuntime.mjs';

function killPidSafely(pid) {
  if (!pid) return;
  try {
    process.kill(pid);
  } catch {
    // Already exited
  }
}

export default async function globalTeardown() {
  const handles = globalThis.__SAMANVAY_E2E_HANDLES__;

  if (fs.existsSync(RUNTIME_STATE_FILE)) {
    const info = JSON.parse(fs.readFileSync(RUNTIME_STATE_FILE, 'utf8'));
    try {
      if (info.mongoUri && /(test|e2e)/i.test(info.dbName || '')) {
        await mongoose.connect(info.mongoUri, { serverSelectionTimeoutMS: 3000 });
        await mongoose.connection.dropDatabase().catch(() => {});
        await mongoose.disconnect();
      }
    } catch {
      // Ignore disconnect errors on shutdown
    }

    killPidSafely(info.pids?.client);
    killPidSafely(info.pids?.server);
    killPidSafely(info.pids?.mongod);

    if (handles?.mongodProc) {
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 3000);
        handles.mongodProc.once('exit', () => {
          clearTimeout(t);
          resolve();
        });
      });
    }

    if (info.tempDbDir) {
      fs.rmSync(info.tempDbDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
    fs.rmSync(RUNTIME_STATE_FILE, { force: true });
  }
}
