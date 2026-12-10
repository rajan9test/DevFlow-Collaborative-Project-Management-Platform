import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'X-Request-ID';
export const MAX_REQUEST_ID_LENGTH = 64;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Strictly validates an incoming request ID to prevent header injection,
 * control characters, whitespace, and excessively long values.
 */
export function isValidRequestId(value) {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_REQUEST_ID_LENGTH) return false;
  return REQUEST_ID_PATTERN.test(value);
}

/**
 * Returns the incoming request ID when valid, or generates a fresh UUID v4.
 */
export function resolveRequestId(incomingValue) {
  return isValidRequestId(incomingValue) ? incomingValue : randomUUID();
}

/**
 * Express middleware that attaches a validated or newly generated request ID
 * to `req.id`, `res.locals.requestId`, and the `X-Request-ID` response header.
 */
export function requestIdMiddleware(req, res, next) {
  const incomingHeader = req?.headers?.['x-request-id']
    ?? (typeof req?.get === 'function' ? req.get(REQUEST_ID_HEADER) : undefined);

  const requestId = resolveRequestId(incomingHeader);

  req.id = requestId;

  if (res && typeof res === 'object') {
    if (!res.locals || typeof res.locals !== 'object') {
      res.locals = {};
    }
    res.locals.requestId = requestId;

    if (typeof res.setHeader === 'function') {
      res.setHeader(REQUEST_ID_HEADER, requestId);
    }
  }

  if (typeof next === 'function') {
    next();
  }
}
