import morgan from 'morgan';
import { env } from '../config/env.js';

export function createRequestLogger(nodeEnv = env.NODE_ENV) {
  if (nodeEnv === 'test') {
    return (_req, _res, next) => next();
  }
  const format = nodeEnv === 'production' ? 'combined' : 'dev';
  return morgan(format);
}
