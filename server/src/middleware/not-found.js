import { sanitizePath } from '../utils/logger.js';
import { sendError } from '../utils/api-response.js';

export function notFound(req, res) {
  const requestId = req.id
    || res.locals?.requestId
    || (typeof res.getHeader === 'function' ? res.getHeader('X-Request-ID') : null)
    || null;
  const path = sanitizePath(req.originalUrl || req.url || '/');

  return sendError(res, {
    statusCode: 404,
    message: `Route not found: ${req.method || 'UNKNOWN'} ${path}`,
    requestId,
  });
}
