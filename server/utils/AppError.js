export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', errors = []) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.errors = Array.isArray(errors) ? errors : [errors];
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message = 'Invalid request data', errors = [], code = 'VALIDATION_ERROR') {
    return new AppError(message, 400, code, errors);
  }

  static unauthorized(message = 'Unauthorised access', code = 'AUTH_REQUIRED') {
    return new AppError(message, 401, code, []);
  }

  static forbidden(message = 'Forbidden access', code = 'FORBIDDEN') {
    return new AppError(message, 403, code, []);
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND') {
    return new AppError(message, 404, code, []);
  }

  static conflict(message = 'Resource conflict', errors = [], code = 'CONFLICT') {
    return new AppError(message, 409, code, errors);
  }

  static unprocessable(message = 'Unprocessable entity', errors = [], code = 'UNPROCESSABLE_ENTITY') {
    return new AppError(message, 422, code, errors);
  }
}
