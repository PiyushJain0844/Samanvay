import { getDbStatus, isDbReady } from '../config/db.js';
import { env } from '../config/env.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function getHealth(_req, res) {
  const dbStatus = getDbStatus();
  const dbReady = isDbReady();
  const dbRequired = Boolean(env.MONGODB_URI);
  const isHealthy = !dbRequired || dbReady;

  sendSuccess(res, {
    statusCode: isHealthy ? 200 : 503,
    message: isHealthy ? 'Samanvay API is running' : 'Samanvay API is degraded: database unavailable',
    data: {
      appName: 'Samanvay',
      status: isHealthy ? 'ok' : 'degraded',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      database: dbStatus,
      databaseReady: dbReady,
    },
  });
}
