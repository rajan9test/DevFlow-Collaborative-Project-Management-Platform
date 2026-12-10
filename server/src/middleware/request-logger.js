import morgan from 'morgan';
import { logger as defaultLogger, redactSensitive, sanitizePath } from '../utils/logger.js';

morgan.token('id', (req) => req?.id || '-');

function getLogLevelForStatus(status) {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

/**
 * Creates a Morgan-based HTTP request logging middleware that outputs
 * structured JSON logs containing safe metadata and the request ID.
 */
export function createRequestLogger(options = {}) {
  const activeLogger = options.logger ?? defaultLogger;

  const formatRequest = (tokens, req, res) => {
    try {
      const rawStatus = tokens.status(req, res);
      const parsedStatus = rawStatus !== undefined ? Number(rawStatus) : Number(res?.statusCode || 0);
      const status = Number.isFinite(parsedStatus) ? parsedStatus : 0;

      const rawDuration = tokens['response-time'](req, res);
      const parsedDuration = rawDuration !== undefined ? Number(rawDuration) : 0;
      const durationMs = Number.isFinite(parsedDuration) ? parsedDuration : 0;

      const requestId = req?.id
        || res?.locals?.requestId
        || (typeof res?.getHeader === 'function' ? res.getHeader('X-Request-ID') : null)
        || null;

      return JSON.stringify({
        level: getLogLevelForStatus(status),
        requestId,
        method: tokens.method(req, res) || req?.method || 'UNKNOWN',
        path: sanitizePath(req?.originalUrl || req?.url || '/'),
        status,
        durationMs
      });
    } catch {
      return null;
    }
  };

  const stream = {
    write(rawMessage) {
      try {
        const payload = JSON.parse(rawMessage.trim());
        const { level, ...meta } = payload;
        const logFn = typeof activeLogger?.[level] === 'function'
          ? activeLogger[level].bind(activeLogger)
          : typeof activeLogger?.info === 'function'
            ? activeLogger.info.bind(activeLogger)
            : null;

        if (logFn) {
          logFn('HTTP request', redactSensitive(meta));
        }
      } catch {
        // Never allow logging failures to crash the application
      }
    }
  };

  return morgan(formatRequest, {
    stream,
    skip: options.skip
  });
}
