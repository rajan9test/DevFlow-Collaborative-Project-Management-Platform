export function validate(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse({
      params: req.params,
      query: req.query
    });

    if (!result.success) {
      const error = new Error(result.error.errors[0]?.message || 'Invalid request');
      error.statusCode = 400;
      error.details = result.error.flatten();
      return next(error);
    }

    req.validated = result.data;
    next();
  };
}
