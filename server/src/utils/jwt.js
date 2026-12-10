import crypto from 'node:crypto';
import { AppError } from './app-error.js';

const MIN_SECRET_LENGTH = 32;

function encodeBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function decodeBase64UrlJson(segment) {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Reads and validates JWT_SECRET from environment configuration.
 * @returns {string}
 */
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new AppError('Authentication configuration is invalid or missing', 500);
  }
  return secret;
}

/**
 * Signs an HS256 JWT payload using Node's built-in crypto HMAC.
 * @param {Record<string, unknown>} payload
 * @param {string} secret
 * @param {{ expiresInSeconds?: number }} [options]
 * @returns {string}
 */
export function signJwt(payload, secret, { expiresInSeconds = 3600 } = {}) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new AppError('Authentication configuration is invalid or missing', 500);
  }

  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iat: now,
    ...(expiresInSeconds !== undefined && payload.exp === undefined ? { exp: now + expiresInSeconds } : {}),
    ...payload
  };

  const encodedHeader = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const encodedPayload = encodeBase64Url(JSON.stringify(claims));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');

  return `${signingInput}.${signature}`;
}

/**
 * Verifies an HS256 JWT token and returns its decoded claims.
 * @param {string} token
 * @param {string} secret
 * @returns {Record<string, unknown>}
 */
export function verifyJwt(token, secret) {
  if (typeof token !== 'string' || !token) {
    throw new AppError('Authentication token is required', 401);
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new AppError('Invalid authentication token format', 401);
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeBase64UrlJson(encodedHeader);
  if (!header || header.alg !== 'HS256') {
    throw new AppError('Unsupported or invalid authentication token', 401);
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  let providedSig;
  try {
    providedSig = Buffer.from(encodedSignature, 'base64url');
  } catch {
    throw new AppError('Invalid authentication token signature', 401);
  }

  if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
    throw new AppError('Invalid authentication token signature', 401);
  }

  const payload = decodeBase64UrlJson(encodedPayload);
  if (!payload) {
    throw new AppError('Invalid authentication token payload', 401);
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp !== undefined) {
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || now >= payload.exp) {
      throw new AppError('Authentication token has expired', 401);
    }
  }
  if (payload.nbf !== undefined) {
    if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf) || now < payload.nbf) {
      throw new AppError('Authentication token is not active yet', 401);
    }
  }

  return payload;
}
