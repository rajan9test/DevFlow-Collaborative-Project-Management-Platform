/**
 * Creates an Error carrying an HTTP status, a stable machine-readable code and
 * optional structured details. The shared error handler understands these
 * fields, so feature modules can throw instead of shaping responses themselves.
 */
export function createHttpError(statusCode, code, message, details) {
  const error = new Error(message);
  error.name = 'HttpError';
  error.statusCode = statusCode;
  error.code = code;

  if (details !== undefined) {
    error.details = details;
  }

  return error;
}
