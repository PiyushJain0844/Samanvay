export function sendSuccess(
  res,
  { statusCode = 200, message = 'Operation successful', data = {}, meta } = {}
) {
  const payload = {
    success: true,
    message,
    data,
  };

  if (meta && typeof meta === 'object' && Object.keys(meta).length > 0) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

export function sendError(
  res,
  { statusCode = 500, message = 'Request failed', errors = [], code = 'INTERNAL_ERROR' } = {}
) {
  return res.status(statusCode).json({
    success: false,
    message,
    errors: Array.isArray(errors) ? errors : [errors],
    code,
    requestId: res.locals.requestId || null,
  });
}
