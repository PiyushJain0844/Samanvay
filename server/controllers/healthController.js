import { getDbStatus } from '../config/db.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function getHealth(req, res) {
  sendSuccess(res, {
    message: 'Samanvay API is running',
    data: {
      service: 'samanvay-server',
      status: 'ok',
      database: getDbStatus(),
      timestamp: new Date().toISOString(),
    },
  });
}
