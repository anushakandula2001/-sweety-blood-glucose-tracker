import { AppError } from '../lib/errors.js';

function toAppError(error) {
  if (error instanceof AppError) return error;
  if (error.type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  if (error.type === 'entity.too.large') return new AppError(413, 'BODY_TOO_LARGE', 'The request body is too large.');
  // Other errors raised by Express itself, such as a malformed URL.
  if (error.status >= 400 && error.status < 500) return new AppError(error.status, 'BAD_REQUEST', 'The request is not valid.');
  return null;
}

// Express recognises error handlers by their four parameters.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const known = toAppError(error);
  // Log the failure but not the request body, which may hold health data or passwords.
  if (!known) console.error(`${req.method} ${req.path} failed:`, error);
  const { status, code, message, fields } =
    known ?? new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
  res.status(status).json({ error: { code, message, ...(fields && { fields }) } });
}
