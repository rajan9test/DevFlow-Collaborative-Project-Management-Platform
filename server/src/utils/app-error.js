/**
 * Application-level HTTP error with a status code handled by errorHandler.
 */
export class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}
