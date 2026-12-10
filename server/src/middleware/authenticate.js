import crypto from 'node:crypto';

function decodeBase64Url(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

export function verifyJwt(token, secret) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid authentication token');

  const [headerPart, payloadPart, signaturePart] = parts;
  const header = JSON.parse(decodeBase64Url(headerPart));
  const payload = JSON.parse(decodeBase64Url(payloadPart));

  if (!header || header.alg !== 'HS256' || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid authentication token');
  }

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${headerPart}.${payloadPart}`)
    .digest('base64url');

  const signature = Buffer.from(signaturePart, 'base64url');
  const expected = Buffer.from(expectedSignature, 'base64url');
  if (signature.length !== expected.length || !crypto.timingSafeEqual(signature, expected)) {
    throw new Error('Invalid authentication token');
  }

  if (!Number.isFinite(payload.exp)) {
    throw new Error('Invalid authentication token expiration');
  }
  if (Date.now() >= payload.exp * 1000) {
    throw new Error('Authentication token expired');
  }
  if (payload.nbf !== undefined && (!Number.isFinite(payload.nbf) || Date.now() < payload.nbf * 1000)) {
    throw new Error('Authentication token is not active');
  }

  const userId = payload.sub || payload.userId;
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('Invalid authentication token');
  return { ...payload, userId };
}

export function authenticate(req, _res, next) {
  try {
    const authorization = (req.headers.authorization || '').trim().split(/\s+/);
    if (authorization.length !== 2 || authorization[0] !== 'Bearer' || !authorization[1]) {
      const error = new Error('Authentication required');
      error.statusCode = 401;
      throw error;
    }

    req.user = verifyJwt(authorization[1], process.env.JWT_SECRET);
    next();
  } catch (error) {
    error.statusCode = error.statusCode || 401;
    next(error);
  }
}
