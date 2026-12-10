import { logger as defaultLogger, redactSensitive, redactString, sanitizePath } from '../utils/logger.js';
import { sendError } from '../utils/api-response.js';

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
    const rawErrorMessage = typeof err?.message === 'string' && err.message.length > 0
      ? err.message
      : 'Internal server error';
    const safeErrorMessage = redactString(rawErrorMessage);
    const safeStack = !isProduction && typeof err?.stack === 'string'
      ? redactString(err.stack)
      : undefined;
    const safeErrors = Array.isArray(err?.errors) ? redactSensitive(err.errors) : undefined;
    const safeDetails = err?.details !== undefined ? redactSensitive(err.details) : undefined;

    try {
      const logMethod = status >= 500 ? 'error' : 'warn';
      const logFn = typeof activeLogger?.[logMethod] === 'function'
        ? activeLogger[logMethod].bind(activeLogger)
        : typeof activeLogger?.error === 'function'
          ? activeLogger.error.bind(activeLogger)
          : null;

      if (logFn) {
        const logMetadata = redactSensitive({
          requestId,
          method: req?.method || 'UNKNOWN',
          path,
          status,
          errorName: typeof err?.name === 'string' ? err.name : 'Error',
          errorMessage: safeErrorMessage,
          ...(safeErrors ? { errors: safeErrors } : {}),
          ...(safeStack ? { stack: safeStack } : {}),
        });

        logFn('Request failed', logMetadata);
      }
    } catch {
      // Never allow logging failures to interfere with error responses
    }

    const clientMessage = status >= 500 && isProduction ? 'Internal server error' : safeErrorMessage;

    return sendError(res, {
      statusCode: status,
      message: clientMessage,
      requestId,
      errors: safeErrors,
      code: typeof err?.code === 'string' ? err.code : undefined,
      details: safeDetails,
      stack: safeStack,
    });
  };
}

export const errorHandler = createErrorHandler();
