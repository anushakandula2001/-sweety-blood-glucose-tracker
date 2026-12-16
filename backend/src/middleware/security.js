import { AppError } from '../lib/errors.js';
import { rateLimit } from 'express-rate-limit';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection on top of the SameSite cookie. Another site cannot add a custom header
 * without a CORS preflight, and this API never grants one.
 */
export function requireAppHeader(req, res, next) {
  if (SAFE_METHODS.has(req.method) || req.get('X-Requested-With') === 'sweety') return next();
  next(new AppError(403, 'CSRF_HEADER_MISSING', 'This request did not come from the Sweety app.'));
}

const limiter = (enabled, options) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !enabled,
    handler: (req, res, next) =>
      next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please wait a few minutes and try again.')),
    ...options,
  });

export function createLimiters(enabled) {
  return {
    api: limiter(enabled, { windowMs: 60_000, limit: 300 }),
    register: limiter(enabled, { windowMs: 60 * 60_000, limit: 20 }),
    shared: limiter(enabled, { windowMs: 15 * 60_000, limit: 100 }),
    // Every endpoint that checks a password shares this budget; only failures count.
    password: limiter(enabled, { windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true }),
  };
}
