import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { SignJWT, UnsecuredJWT, generateKeyPair } from 'jose';
import app from '../app.js';
import { errorHandler } from './error-handler.js';
import { authenticate } from './auth.js';

const TEST_USER_ID = '550e8400-e29b-41d4-a716-446655440000';
const TEST_JWT_SECRET = 'test-only-signing-secret-with-at-least-32-characters';
const OTHER_JWT_SECRET = 'another-test-only-signing-secret-minimum-32-chars';

const encoder = new TextEncoder();

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

async function signTestToken(
  payload = { sub: TEST_USER_ID, exp: nowSeconds() + 3600 },
  { alg = 'HS256', secret = TEST_JWT_SECRET } = {}
) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg, typ: 'JWT' })
    .sign(encoder.encode(secret));
}

function createIndependentHs256Jwt(payload, secret) {
  const headerSegment = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadSegment = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signatureSegment = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signatureSegment}`;
}

function createMockRequest(headers = {}) {
  return { headers };
}

function createMockResponse() {
  return {
    statusCode: null,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

function createNextSpy() {
  const calls = [];
  const next = (...args) => {
    calls.push(args);
  };
  return { next, calls };
}

function assertUnauthorizedResponse(res, { expectInvalidTokenError = true } = {}) {
  assert.equal(res.statusCode, 401);
  assert.equal(typeof res.body, 'object');
  assert.notEqual(res.body, null);
  assert.equal(res.body.success, false);
  assert.equal(typeof res.body.message, 'string');
  assert.ok(res.body.message.length > 0);
  assert.deepEqual(Object.keys(res.body).sort(), ['message', 'success']);
  assert.equal(res.body.stack, undefined);

  const expectedChallenge = expectInvalidTokenError ? 'Bearer error="invalid_token"' : 'Bearer';
  assert.equal(res.headers['www-authenticate'], expectedChallenge);
}

async function withServer(expressApp, run) {
  const server = await new Promise((resolve) => {
    const instance = expressApp.listen(0, '127.0.0.1', () => resolve(instance));
  });

  try {
    const { port } = server.address();
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe('JWT authentication middleware (authenticate)', () => {
  let originalJwtSecret;

  beforeEach(() => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
  });

  afterEach(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  });

  test('authenticates a valid HS256 JWT, attaches minimal req.user, and calls next() once', async () => {
    const token = await signTestToken();
    const req = createMockRequest({ authorization: `Bearer ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], []);
    assert.deepEqual(req.user, { id: TEST_USER_ID });
    assert.equal(res.statusCode, null);
    assert.equal(res.body, null);
  });

  test('accepts case-insensitive Bearer scheme', async () => {
    const token = await signTestToken();
    const req = createMockRequest({ authorization: `bearer ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], []);
    assert.deepEqual(req.user, { id: TEST_USER_ID });
  });

  test('accepts one or more ASCII spaces between Bearer scheme and token', async () => {
    const token = await signTestToken();
    for (const header of [`Bearer  ${token}`, `Bearer    ${token}`, `bearer   ${token}`]) {
      const req = createMockRequest({ authorization: header });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0], []);
      assert.deepEqual(req.user, { id: TEST_USER_ID });
      assert.equal(res.statusCode, null);
    }
  });

  test('interoperability: authenticates an HS256 JWT generated independently with node:crypto', async () => {
    const token = createIndependentHs256Jwt(
      { sub: TEST_USER_ID, exp: nowSeconds() + 3600 },
      TEST_JWT_SECRET
    );
    const req = createMockRequest({ authorization: `Bearer ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], []);
    assert.deepEqual(req.user, { id: TEST_USER_ID });
    assert.equal(res.statusCode, null);
  });

  test('interoperability: rejects an independently generated HS256 JWT signed with wrong secret', async () => {
    const token = createIndependentHs256Jwt(
      { sub: TEST_USER_ID, exp: nowSeconds() + 3600 },
      OTHER_JWT_SECRET
    );
    const req = createMockRequest({ authorization: `Bearer ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assert.equal(req.user, undefined);
    assertUnauthorizedResponse(res);
  });

  test('does not attach sensitive or extra JWT payload fields to req.user', async () => {
    const token = await signTestToken({
      sub: TEST_USER_ID,
      exp: nowSeconds() + 3600,
      iat: nowSeconds(),
      email: 'student@devflow.local',
      role: 'ADMIN',
      passwordHash: '$2b$10$sensitivehash',
      resetToken: 'sensitive-reset-token',
      jwtSecret: 'should-not-leak'
    });
    const req = createMockRequest({ authorization: `Bearer ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 1);
    assert.deepEqual(Object.keys(req.user), ['id']);
    assert.equal(req.user.id, TEST_USER_ID);
    assert.equal(req.user.passwordHash, undefined);
    assert.equal(req.user.resetToken, undefined);
    assert.equal(req.user.role, undefined);
    assert.equal(req.user.email, undefined);
  });

  test('returns 401 when Authorization header is missing', async () => {
    const req = createMockRequest({});
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assert.equal(req.user, undefined);
    assertUnauthorizedResponse(res, { expectInvalidTokenError: false });
  });

  test('returns 401 when Authorization header is empty or whitespace', async () => {
    for (const value of ['', '   ']) {
      const req = createMockRequest({ authorization: value });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assert.equal(req.user, undefined);
      assertUnauthorizedResponse(res, { expectInvalidTokenError: false });
    }
  });

  test('returns 401 when Authorization header has non-string type', async () => {
    const req = createMockRequest({ authorization: ['Bearer token'] });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 when Bearer token is missing', async () => {
    for (const value of ['Bearer', 'Bearer   ']) {
      const req = createMockRequest({ authorization: value });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assertUnauthorizedResponse(res);
    }
  });

  test('returns 401 for incorrect authentication scheme', async () => {
    const token = await signTestToken();
    const req = createMockRequest({ authorization: `Basic ${token}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 for malformed Authorization header and unexpected extra credentials', async () => {
    const token = await signTestToken();
    const malformedHeaders = [
      `Bearer${token}`,
      `Bearer\t${token}`,
      `Bearer ${token} extra-credential`,
      `Bearer ${token}\textra`,
      'Bearer tok\ten',
      token
    ];

    for (const header of malformedHeaders) {
      const req = createMockRequest({ authorization: header });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assert.equal(req.user, undefined);
      assertUnauthorizedResponse(res);
    }
  });

  test('returns 401 for malformed JWT strings without leaking raw token', async () => {
    const malformedTokens = ['not-a-jwt', 'header.payload', 'a.b.c.d', 'invalid.base64!.sig'];

    for (const badToken of malformedTokens) {
      const req = createMockRequest({ authorization: `Bearer ${badToken}` });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assertUnauthorizedResponse(res);
      assert.equal(JSON.stringify(res.body).includes(badToken), false);
    }
  });

  test('returns 401 for expired JWT', async () => {
    const expiredToken = await signTestToken({
      sub: TEST_USER_ID,
      exp: nowSeconds() - 60
    });
    const req = createMockRequest({ authorization: `Bearer ${expiredToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assert.equal(req.user, undefined);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 for JWT signed with wrong secret', async () => {
    const wrongSecretToken = await signTestToken(
      { sub: TEST_USER_ID, exp: nowSeconds() + 3600 },
      { secret: OTHER_JWT_SECRET }
    );
    const req = createMockRequest({ authorization: `Bearer ${wrongSecretToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 for tampered JWT payload', async () => {
    const validToken = await signTestToken();
    const [header, _payload, signature] = validToken.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: '11111111-1111-4111-8111-111111111111', exp: nowSeconds() + 3600 })
    ).toString('base64url');
    const tamperedToken = `${header}.${tamperedPayload}.${signature}`;

    const req = createMockRequest({ authorization: `Bearer ${tamperedToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assert.equal(req.user, undefined);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 for unsupported signing algorithms (HS384 and RS256)', async () => {
    const hs384Token = await signTestToken(
      { sub: TEST_USER_ID, exp: nowSeconds() + 3600 },
      { alg: 'HS384' }
    );

    const { privateKey } = await generateKeyPair('RS256');
    const rs256Token = await new SignJWT({ sub: TEST_USER_ID, exp: nowSeconds() + 3600 })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .sign(privateKey);

    for (const token of [hs384Token, rs256Token]) {
      const req = createMockRequest({ authorization: `Bearer ${token}` });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assertUnauthorizedResponse(res);
    }
  });

  test('returns 401 for unsigned token (alg: none)', async () => {
    const unsignedToken = new UnsecuredJWT({
      sub: TEST_USER_ID,
      exp: nowSeconds() + 3600
    }).encode();

    const req = createMockRequest({ authorization: `Bearer ${unsignedToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 for JWT with unsupported critical header extension', async () => {
    const headerSegment = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT', crit: ['unsupported_ext'] })
    ).toString('base64url');
    const payloadSegment = Buffer.from(
      JSON.stringify({ sub: TEST_USER_ID, exp: nowSeconds() + 3600 })
    ).toString('base64url');
    const signingInput = `${headerSegment}.${payloadSegment}`;
    const signatureSegment = createHmac('sha256', TEST_JWT_SECRET)
      .update(signingInput)
      .digest('base64url');
    const unsupportedCritToken = `${signingInput}.${signatureSegment}`;

    const req = createMockRequest({ authorization: `Bearer ${unsupportedCritToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assert.equal(req.user, undefined);
    assertUnauthorizedResponse(res);
  });

  test('returns 401 when sub claim is missing or invalid', async () => {
    const invalidSubPayloads = [
      { exp: nowSeconds() + 3600 },
      { sub: '', exp: nowSeconds() + 3600 },
      { sub: 'not-a-uuid', exp: nowSeconds() + 3600 },
      { sub: 12345, exp: nowSeconds() + 3600 },
      { sub: null, exp: nowSeconds() + 3600 }
    ];

    for (const payload of invalidSubPayloads) {
      const token = await signTestToken(payload);
      const req = createMockRequest({ authorization: `Bearer ${token}` });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assert.equal(req.user, undefined);
      assertUnauthorizedResponse(res);
    }
  });

  test('returns 401 when exp claim is missing or invalid', async () => {
    const invalidExpPayloads = [
      { sub: TEST_USER_ID },
      { sub: TEST_USER_ID, exp: String(nowSeconds() + 3600) },
      { sub: TEST_USER_ID, exp: null },
      { sub: TEST_USER_ID, exp: 'invalid' }
    ];

    for (const payload of invalidExpPayloads) {
      const token = await signTestToken(payload);
      const req = createMockRequest({ authorization: `Bearer ${token}` });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(calls.length, 0);
      assert.equal(req.user, undefined);
      assertUnauthorizedResponse(res);
    }
  });

  test('returns 401 for not-yet-valid token (nbf in future)', async () => {
    const futureNbfToken = await signTestToken({
      sub: TEST_USER_ID,
      nbf: nowSeconds() + 300,
      exp: nowSeconds() + 3600
    });

    const req = createMockRequest({ authorization: `Bearer ${futureNbfToken}` });
    const res = createMockResponse();
    const { next, calls } = createNextSpy();

    await authenticate(req, res, next);

    assert.equal(calls.length, 0);
    assertUnauthorizedResponse(res);
  });

  test('fails securely via next(err) without exposing secret when JWT_SECRET is missing or too short', async () => {
    const token = await signTestToken();
    const shortSecret = 'too-short-secret-value';

    for (const badSecret of [undefined, '', shortSecret]) {
      if (badSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = badSecret;
      }

      const req = createMockRequest({ authorization: `Bearer ${token}` });
      const res = createMockResponse();
      const { next, calls } = createNextSpy();

      await authenticate(req, res, next);

      assert.equal(res.statusCode, null);
      assert.equal(req.user, undefined);
      assert.equal(calls.length, 1);
      assert.equal(calls[0].length, 1);
      const [err] = calls[0];
      assert.ok(err instanceof Error);
      assert.equal(err.statusCode, 500);
      assert.equal(err.message.includes(shortSecret), false);
    }
  });

  test('Express integration: allows valid JWT to reach protected controller and blocks unauthorized requests', async () => {
    let controllerExecutions = 0;
    const tempApp = express();
    tempApp.get('/api/test-protected', authenticate, (req, res) => {
      controllerExecutions += 1;
      res.status(200).json({ success: true, user: req.user });
    });
    tempApp.use(errorHandler);

    const validToken = await signTestToken();

    await withServer(tempApp, async (baseUrl) => {
      const missingRes = await fetch(`${baseUrl}/api/test-protected`);
      assert.equal(missingRes.status, 401);
      assert.equal(missingRes.headers.get('www-authenticate'), 'Bearer');
      const missingBody = await missingRes.json();
      assert.deepEqual(missingBody, { success: false, message: 'Authentication required' });
      assert.equal(controllerExecutions, 0);

      const invalidRes = await fetch(`${baseUrl}/api/test-protected`, {
        headers: { Authorization: 'Bearer invalid.jwt.token' }
      });
      assert.equal(invalidRes.status, 401);
      assert.equal(invalidRes.headers.get('www-authenticate'), 'Bearer error="invalid_token"');
      const invalidBody = await invalidRes.json();
      assert.equal(invalidBody.success, false);
      assert.equal(typeof invalidBody.message, 'string');
      assert.equal(invalidBody.stack, undefined);
      assert.equal(controllerExecutions, 0);

      const okRes = await fetch(`${baseUrl}/api/test-protected`, {
        headers: { Authorization: `Bearer ${validToken}` }
      });
      assert.equal(okRes.status, 200);
      const okBody = await okRes.json();
      assert.deepEqual(okBody, { success: true, user: { id: TEST_USER_ID } });
      assert.equal(controllerExecutions, 1);

      delete process.env.JWT_SECRET;
      const misconfiguredRes = await fetch(`${baseUrl}/api/test-protected`, {
        headers: { Authorization: `Bearer ${validToken}` }
      });
      assert.equal(misconfiguredRes.status, 500);
      const misconfiguredBody = await misconfiguredRes.json();
      assert.equal(misconfiguredBody.success, false);
      assert.equal(controllerExecutions, 1);
    });
  });

  test('existing public health endpoint remains unaffected without Authorization header', async () => {
    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.success, true);
      assert.equal(body.message, 'DevFlow API is running');
      assert.equal(body.data.status, 'healthy');
    });
  });
});
