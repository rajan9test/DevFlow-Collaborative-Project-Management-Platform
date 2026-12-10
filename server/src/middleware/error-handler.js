export function errorHandler(err, _req, res, _next) {
  const status = Number(err.statusCode || err.status || 500);
  if (process.env.NODE_ENV !== 'production') console.error(err);
  res.status(status).json({
    success: false,
    ...(err.code ? { code: err.code } : {}),
    message: status >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    ...(err.details !== undefined ? { details: err.details } : {}),
    ...(process.env.NODE_ENV !== 'production' ? { stack: err.stack } : {})
  });
}