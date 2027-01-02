import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import healthRoutes from './routes/healthRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import materialRoutes from './routes/materialRoutes.js';
import purchaseOrderRoutes from './routes/purchaseOrderRoutes.js';
import dispatchRoutes from './routes/dispatchRoutes.js';
import gateArrivalRoutes from './routes/gateArrivalRoutes.js';
import goodsReceiptRoutes from './routes/goodsReceiptRoutes.js';
import qualityInspectionRoutes from './routes/qualityInspectionRoutes.js';
import discrepancyRoutes from './routes/discrepancyRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import productionRequirementRoutes from './routes/productionRequirementRoutes.js';
import productionReadinessRoutes from './routes/productionReadinessRoutes.js';
import materialShortageRoutes from './routes/materialShortageRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import auditLogRoutes from './routes/auditLogRoutes.js';
import settingRoutes from './routes/settingRoutes.js';
import searchRoutes from './routes/searchRoutes.js';
import apiRoutes from './routes/index.js';
import { createRequestLogger } from './middleware/requestLogger.js';
import { bindRequestAuditContext } from './middleware/auditMiddleware.js';
import { sanitizeRequest } from './middleware/sanitizeRequest.js';
import { apiRateLimiter } from './middleware/rateLimiters.js';
import {
  requestIdMiddleware,
  notFoundHandler,
  errorHandler,
} from './middleware/errorHandler.js';
import { AppError } from './utils/AppError.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY);
  }
  app.use(requestIdMiddleware);
  app.use(bindRequestAuditContext);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: {
        policy: env.NODE_ENV === 'production' ? 'cross-origin' : 'same-site',
      },
      referrerPolicy: { policy: 'no-referrer' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(AppError.forbidden('Origin is not allowed by CORS policy.', 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
      maxAge: 600,
    })
  );
  app.use(createRequestLogger());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeRequest);
  app.use('/api', apiRateLimiter);

  // Health, Auth & Module endpoints (/api/* and versioned /api/v1/*)
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/materials', materialRoutes);
  app.use('/api/purchase-orders', purchaseOrderRoutes);
  app.use('/api/dispatches', dispatchRoutes);
  app.use('/api/gate-arrivals', gateArrivalRoutes);
  app.use('/api/goods-receipts', goodsReceiptRoutes);
  app.use('/api/quality-inspections', qualityInspectionRoutes);
  app.use('/api/discrepancies', discrepancyRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/production-requirements', productionRequirementRoutes);
  app.use('/api/production-readiness', productionReadinessRoutes);
  app.use('/api/shortages', materialShortageRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/audit-logs', auditLogRoutes);
  app.use('/api/settings', settingRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/v1', apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
