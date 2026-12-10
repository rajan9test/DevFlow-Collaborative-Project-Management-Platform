function normalizeStatusCode(value, fallback, minimum, maximum) {
  const statusCode = Number(value);
  return Number.isInteger(statusCode) && statusCode >= minimum && statusCode <= maximum
    ? statusCode
    : fallback;
}

/**
 * Sends the standard success envelope. All successful API responses have
 * success, message, and data; data defaults to null for command-style endpoints.
 */
export function sendSuccess(res, {
  message = 'Request successful',
  data = null,
  statusCode = 200,
  requestId,
} = {}) {
  const payload = { success: true, message, data };
  if (typeof requestId === 'string' && requestId.length > 0) payload.requestId = requestId;
  return res.status(normalizeStatusCode(statusCode, 200, 200, 299)).json(payload);
}

/**
 * Sends the standard error envelope. Optional validation details and request
 * correlation data are included only when explicitly supplied by trusted server code.
 */
export function sendError(res, {
  message = 'Something went wrong',
  statusCode = 500,
  requestId,
  errors,
  code,
  details,
  stack,
} = {}) {
  const payload = { success: false, message };
  if (typeof requestId === 'string' && requestId.length > 0) payload.requestId = requestId;
  if (typeof code === 'string' && code.length > 0) payload.code = code;
  if (details !== undefined) payload.details = details;
  if (Array.isArray(errors) && errors.length > 0) payload.errors = errors;
  if (typeof stack === 'string' && stack.length > 0) payload.stack = stack;
  return res.status(normalizeStatusCode(statusCode, 500, 400, 599)).json(payload);
}
