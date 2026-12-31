/**
 * Prepares sanitized audit metadata on the request object for sensitive routes.
 * Future service layers persist this context alongside domain writes inside
 * MongoDB transactions without ever logging passwords, tokens, or cookies.
 */
export function prepareAuditContext(action, module) {
  return (req, res, next) => {
    req.auditContext = {
      action,
      module,
      actorId: req.auth?.userId || null,
      actorRole: req.auth?.role || null,
      requestId: res.locals?.requestId || null,
      ipAddress: req.ip || null,
      userAgent: req.get('user-agent') || null,
      timestamp: new Date().toISOString(),
    };
    next();
  };
}
