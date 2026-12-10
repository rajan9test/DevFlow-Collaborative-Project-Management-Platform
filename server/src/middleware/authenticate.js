import { AppError } from '../utils/app-error.js';
import { verifyJwt } from '../utils/jwt.js';

/**
 * Verifies the Bearer JWT and attaches the authenticated user context to req.user.
 */
export function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'Authentication token is required', 'UNAUTHORIZED'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'Authentication token is required', 'UNAUTHORIZED'));
  }

  try {
    const payload = verifyJwt(token);
    const userId = payload.sub || payload.userId || payload.id;
    if (!userId || typeof userId !== 'string') {
      return next(new AppError(401, 'Authentication token missing user identity', 'UNAUTHORIZED'));
    }

    req.user = {
      id: userId,
      email: payload.email
    };
    return next();
  } catch (err) {
    return next(new AppError(401, err.message || 'Invalid or expired authentication token', 'UNAUTHORIZED'));
  }
}
