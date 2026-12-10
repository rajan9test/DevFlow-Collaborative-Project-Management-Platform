import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

const unauthorized = (res) =>
  res.status(401).json({ success: false, message: 'Authentication required' });

function decodeJwtPart(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

/**
 * Verify a signed HS256 access token. The token issuer must set a user ID in "sub"
 * and an expiry in "exp" (Unix seconds).
 */
export function verifyAccessToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string' || !secret || token.length > 8192) {
    throw new Error('Invalid access token');
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new Error('Invalid access token');
  }

  let header;
  let payload;
  try {
    header = decodeJwtPart(parts[0]);
    payload = decodeJwtPart(parts[1]);
  } catch {
    throw new Error('Invalid access token');
  }

  if (header?.alg !== 'HS256' || (header.typ && header.typ !== 'JWT')) {
    throw new Error('Unsupported access token');
  }
  if (!payload || typeof payload.sub !== 'string' || payload.sub.trim().length === 0) {
    throw new Error('Invalid access token subject');
  }
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSeconds) {
    throw new Error('Access token expired or missing expiry');
  }
  if (payload.nbf !== undefined && (!Number.isFinite(payload.nbf) || payload.nbf > nowSeconds)) {
    throw new Error('Access token is not active');
  }

  const expected = createHmac('sha256', secret)
    .update(`${parts[0]}.${parts[1]}`)
    .digest();
  let actual;
  try {
    actual = Buffer.from(parts[2], 'base64url');
  } catch {
    throw new Error('Invalid access token signature');
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error('Invalid access token signature');
  }

  return payload;
}

export function createAuthenticateToken({ secret = env.jwtSecret } = {}) {
  return function authenticateToken(req, res, next) {
    const authorization = req.headers?.authorization;
    const match = typeof authorization === 'string'
      ? authorization.match(/^Bearer\s+(\S+)$/i)
      : null;

    if (!match) return unauthorized(res);

    try {
      const claims = verifyAccessToken(match[1], secret);
      req.user = { id: claims.sub, claims };
      return next();
    } catch {
      return unauthorized(res);
    }
  };
}

export const authenticateToken = createAuthenticateToken();
