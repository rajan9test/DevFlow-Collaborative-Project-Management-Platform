import { AppError } from '../utils/app-error.js';

/**
 * Validates request parts (body, query, params) using a Zod schema object.
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const parsed = schemas[part].safeParse(req[part]);
      if (!parsed.success) {
        return next(
          new AppError(400, 'Validation failed', parsed.error.flatten().fieldErrors)
        );
      }
      validated[part] = parsed.data;
    }
    req.validated = validated;
    return next();
  };
}
