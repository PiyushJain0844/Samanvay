import { AsyncLocalStorage } from 'node:async_hooks';

const auditContextStorage = new AsyncLocalStorage();

export function getRequestAuditMeta() {
  return auditContextStorage.getStore() || {};
}

/**
 * Binds request transport metadata (IP, User-Agent, Request ID) into AsyncLocalStorage
 * so service-layer audit entries capture client origin safely without coupling services to Express.
 */
export function bindRequestAuditContext(req, res, next) {
  const store = {
    ipAddress: req.ip || null,
    userAgent: req.get('user-agent') || null,
    requestId: res.locals?.requestId || null,
    actorId: null,
    actorRole: null,
  };
  return auditContextStorage.run(store, () => next());
}

/**
 * Prepares sanitized audit metadata on the request object for sensitive routes
 * and enriches the active AsyncLocalStorage context with the authenticated actor.
 */
export function prepareAuditContext(action, module) {
  return (req, res, next) => {
    const context = {
      action,
      module,
      actorId: req.auth?.userId || null,
      actorRole: req.auth?.role || null,
      requestId: res.locals?.requestId || null,
      ipAddress: req.ip || null,
      userAgent: req.get('user-agent') || null,
      timestamp: new Date().toISOString(),
    };
    req.auditContext = context;

    const currentStore = auditContextStorage.getStore();
    if (currentStore) {
      currentStore.action = action;
      currentStore.module = module;
      currentStore.actorId = context.actorId;
      currentStore.actorRole = context.actorRole;
    }

    next();
  };
}
