import { getDbStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function getHealth(_req, res) {
  sendSuccess(res, {
    message: 'Samanvay API is running',
    data: {
      appName: 'Samanvay',
      status: 'ok',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      database: getDbStatus(),
    },
  });
}
