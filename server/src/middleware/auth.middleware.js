import crypto from 'crypto';
import { env } from '../config/env.js';
import { prisma } from '../config/database.js';

function createAuthError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function verifyJwtHs256(token, secret) {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw createAuthError('Invalid authentication token', 401);
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  const actualSig = Buffer.from(encodedSignature, 'base64url');

  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    throw createAuthError('Invalid authentication token', 401);
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw createAuthError('Invalid authentication token', 401);
  }

  if (typeof payload.exp === 'number' && Date.now() >= payload.exp * 1000) {
    throw createAuthError('Authentication token expired', 401);
  }

  const userId = payload.sub || payload.userId || payload.id;
  if (!userId || typeof userId !== 'string') {
    throw createAuthError('Invalid authentication token payload', 401);
  }

  return {
    id: userId,
    organizationId: typeof payload.organizationId === 'string' ? payload.organizationId : undefined,
    role: typeof payload.role === 'string' ? payload.role : undefined
  };
}

/**
 * Enforces JWT authentication and attaches `req.user`.
 */
export function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(createAuthError('Authentication required', 401));
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return next(createAuthError('Authentication required', 401));
  }

  try {
    req.user = verifyJwtHs256(token, env.jwtSecret);
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Verifies that the authenticated user is a member of `organizationId`.
 */
export async function assertTenantMembership(userId, organizationId) {
  if (!organizationId || typeof organizationId !== 'string') {
    throw createAuthError('Organization context is required', 400);
  }

  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: {
        userId,
        organizationId
      }
    }
  });

  if (!membership) {
    throw createAuthError('Forbidden: no access to this organization', 403);
  }

  return membership;
}
