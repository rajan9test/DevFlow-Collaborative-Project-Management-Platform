import { logger as defaultLogger, sanitizePath } from '../utils/logger.js';

export function createErrorHandler(activeLogger = defaultLogger) {
  return function errorHandler(err, req, res, next) {
    if (res.headersSent) {
      return typeof next === 'function' ? next(err) : undefined;
    }

    const rawStatus = Number(err?.statusCode ?? err?.status);
    const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599
      ? rawStatus
      : 500;

    const isProduction = process.env.NODE_ENV === 'production';
    const requestId = req?.id
      || res?.locals?.requestId
      || (typeof res?.getHeader === 'function' ? res.getHeader('X-Request-ID') : null)
      || null;

    const path = sanitizePath(req?.originalUrl || req?.url || '/');
    const errorMessage = typeof err?.message === 'string' && err.message.length > 0
      ? err.message
      : 'Internal server error';

    try {
      const logMethod = status >= 500 ? 'error' : 'warn';
      const logFn = typeof activeLogger?.[logMethod] === 'function'
        ? activeLogger[logMethod].bind(activeLogger)
        : typeof activeLogger?.error === 'function'
          ? activeLogger.error.bind(activeLogger)
          : null;

      if (logFn) {
        logFn('Request failed', {
          requestId,
          method: req?.method || 'UNKNOWN',
          path,
          status,
          errorName: err?.name || 'Error',
          errorMessage,
          ...(!isProduction && typeof err?.stack === 'string' ? { stack: err.stack } : {})
        });
      }
    } catch {
      // Never allow logging failures to interfere with error responses
    }

    const clientMessage = status >= 500 && isProduction ? 'Internal server error' : errorMessage;

    res.status(status).json({
      success: false,
      message: clientMessage,
      requestId,
      ...(!isProduction && typeof err?.stack === 'string' ? { stack: err.stack } : {})
    });
  };
}

export const errorHandler = createErrorHandler();