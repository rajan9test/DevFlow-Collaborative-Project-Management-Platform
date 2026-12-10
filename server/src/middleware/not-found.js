import { sanitizePath } from '../utils/logger.js';

export function notFound(req, res) {
  const requestId = req.id
    || res.locals?.requestId
    || (typeof res.getHeader === 'function' ? res.getHeader('X-Request-ID') : null)
    || null;
  const path = sanitizePath(req.originalUrl || req.url || '/');

  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method || 'UNKNOWN'} ${path}`,
    requestId
  });
}