import { AppError } from '../utils/app-error.js';

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : 'request',
    message: issue.message
  }));
}

/**
 * Validates route parameters against a Zod schema.
 * @param {import('zod').ZodTypeAny} schema
 */
export function validateParams(schema) {
  return function validateParamsMiddleware(req, _res, next) {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      return next(new AppError('Invalid route parameters', 400, formatZodIssues(result.error.issues)));
    }
    req.params = result.data;
    return next();
  };
}

/**
 * Validates the JSON request body against a Zod schema.
 * @param {import('zod').ZodTypeAny} schema
 */
export function validateBody(schema) {
  return function validateBodyMiddleware(req, _res, next) {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new AppError('Request body must be a JSON object', 400));
    }
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new AppError('Validation failed', 400, formatZodIssues(result.error.issues)));
    }
    req.body = result.data;
    return next();
  };
}
