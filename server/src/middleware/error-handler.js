export function errorHandler(err, _req, res, _next) {
  const status = Number(err.statusCode || err.status || 500);
  const code = err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');

  if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    console.error(err);
  }

  res.status(status).json({
    success: false,
    message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    error: {
      code,
      ...(err.details ? { details: err.details } : {})
    },
    ...(process.env.NODE_ENV !== 'production' ? { stack: err.stack } : {})
  });
}
