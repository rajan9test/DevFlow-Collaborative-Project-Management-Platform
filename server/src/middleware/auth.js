import { errors, jwtVerify } from 'jose';
import { z } from 'zod';

const MIN_JWT_SECRET_LENGTH = 32;
const ALLOWED_ALGORITHMS = ['HS256'];
const REQUIRED_CLAIMS = ['sub', 'exp'];

const jwtPayloadSchema = z.object({
  sub: z.string().uuid(),
  exp: z.number().finite()
});

const CLIENT_JWT_ERROR_CLASSES = [
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWSSignatureVerificationFailed,
  errors.JOSEAlgNotAllowed,
  errors.JWSInvalid,
  errors.JWTInvalid,
  errors.JOSENotSupported
];

function isClientJwtError(error) {
  return CLIENT_JWT_ERROR_CLASSES.some((ErrorClass) => error instanceof ErrorClass);
}

function sendUnauthorized(res, message, includeInvalidTokenError = false) {
  const challenge = includeInvalidTokenError ? 'Bearer error="invalid_token"' : 'Bearer';
  return res.status(401).set('WWW-Authenticate', challenge).json({
    success: false,
    message
  });
}

function createServerConfigError() {
  const error = new Error('Authentication service is not configured');
  error.statusCode = 500;
  return error;
}

function extractBearerToken(authorizationHeader) {
  if (authorizationHeader === undefined || authorizationHeader === null) {
    return { ok: false, message: 'Authentication required', includeInvalidTokenError: false };
  }

  if (typeof authorizationHeader !== 'string') {
    return { ok: false, message: 'Invalid authorization header', includeInvalidTokenError: true };
  }

  const trimmed = authorizationHeader.trim();
  if (!trimmed) {
    return { ok: false, message: 'Authentication required', includeInvalidTokenError: false };
  }

  if (trimmed.toLowerCase() === 'bearer') {
    return { ok: false, message: 'Authentication token is required', includeInvalidTokenError: true };
  }

  // RFC 6750 permits one or more ASCII spaces (SP) between scheme and token.
  const match = trimmed.match(/^(\S+)( +)(\S+)$/);
  if (!match) {
    return { ok: false, message: 'Invalid authorization header format', includeInvalidTokenError: true };
  }

  const [, scheme, , token] = match;
  if (scheme.toLowerCase() !== 'bearer') {
    return { ok: false, message: 'Unsupported authentication scheme', includeInvalidTokenError: true };
  }

  return { ok: true, token };
}

/**
 * Verifies a Bearer JWT from the Authorization header and attaches `{ id }` to `req.user`.
 */
export async function authenticate(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (typeof secret !== 'string' || secret.length < MIN_JWT_SECRET_LENGTH) {
    return next(createServerConfigError());
  }

  const extraction = extractBearerToken(req.headers?.authorization);
  if (!extraction.ok) {
    return sendUnauthorized(res, extraction.message, extraction.includeInvalidTokenError);
  }

  let verifiedSubject;
  try {
    const secretKey = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(extraction.token, secretKey, {
      algorithms: ALLOWED_ALGORITHMS,
      requiredClaims: REQUIRED_CLAIMS
    });

    const parsedPayload = jwtPayloadSchema.safeParse(payload);
    if (!parsedPayload.success) {
      return sendUnauthorized(res, 'Invalid authentication token', true);
    }

    verifiedSubject = parsedPayload.data.sub;
  } catch (error) {
    if (isClientJwtError(error)) {
      const message =
        error instanceof errors.JWTExpired
          ? 'Authentication token has expired'
          : 'Invalid authentication token';
      return sendUnauthorized(res, message, true);
    }

    const internalError = new Error('Authentication failed due to an internal server error');
    internalError.statusCode = 500;
    return next(internalError);
  }

  req.user = { id: verifiedSubject };
  return next();
}
