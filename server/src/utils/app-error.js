/**
 * Application-level HTTP error carrying a status code, machine-readable code, and optional details.
 */
export class AppError extends Error {
  constructor(statusCode, message, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
