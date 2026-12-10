import crypto from 'node:crypto';
import { AppError } from '../utils/app-error.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(500, 'Server authentication configuration is invalid');
  }
  return secret;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLength), 'base64').toString('utf8');
}

/**
 * Signs an HS256 JWT token for authentication workflows and tests.
 */
export function signJwt(payload, secret = getJwtSecret(), expiresInSeconds = 3600) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = {
    iat: nowSec,
    exp: nowSec + expiresInSeconds,
    ...payload
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signingInput)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  return `${signingInput}.${signature}`;
}

/**
 * Verifies an HS256 JWT token and returns the decoded payload.
 */
export function verifyJwt(token, secret = getJwtSecret()) {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'Invalid authentication token');
  }

  const [encodedHeader, encodedPayload, providedSig] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader));
    payload = JSON.parse(base64UrlDecode(encodedPayload));
  } catch {
    throw new AppError(401, 'Invalid authentication token');
  }

  if (!header || header.alg !== 'HS256') {
    throw new AppError(401, 'Unsupported authentication token algorithm');
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    throw new AppError(401, 'Invalid authentication token');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && nowSec >= payload.exp) {
    throw new AppError(401, 'Authentication token has expired');
  }

  return payload;
}

/**
 * Express middleware requiring a valid Bearer JWT in the Authorization header.
 */
export function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'Authentication required');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError(401, 'Authentication required');
    }

    const payload = verifyJwt(token);
    const userId = payload.sub || payload.userId || payload.id;
    if (typeof userId !== 'string' || !userId.trim()) {
      throw new AppError(401, 'Invalid authentication token subject');
    }

    req.user = {
      id: userId,
      email: typeof payload.email === 'string' ? payload.email : null,
      organizationId: typeof payload.organizationId === 'string' ? payload.organizationId : null
    };

    next();
  } catch (err) {
    next(err);
  }
}
