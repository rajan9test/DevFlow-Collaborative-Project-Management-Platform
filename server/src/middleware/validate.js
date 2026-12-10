import { AppError } from '../utils/app-error.js';

/**
 * Validates request parts (params, query, body, headers) against Zod schemas.
 */
export function validate(schemas = {}) {
  return (req, _res, next) => {
    const details = [];

    for (const part of ['params', 'query', 'body', 'headers']) {
      if (!schemas[part]) continue;
      const parsed = schemas[part].safeParse(req[part]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          details.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message
          });
        }
      } else {
        req[part] = parsed.data;
      }
    }

    if (details.length > 0) {
      return next(new AppError(400, 'Request validation failed', 'VALIDATION_ERROR', details));
    }

    return next();
  };
}
