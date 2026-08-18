export function notFound(req, res, next) {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;

  if (!err.isOperational) {
    console.error(err);
  }

  res.status(statusCode).json({
    message: err.isOperational ? err.message : 'Something went wrong. Please try again later.',
    ...(process.env.NODE_ENV !== 'production' && !err.isOperational ? { stack: err.stack } : {}),
  });
}
