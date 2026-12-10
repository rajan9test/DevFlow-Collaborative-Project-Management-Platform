import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  createAuthenticateToken,
  verifyAccessToken,
} from '../../src/middleware/auth.middleware.js';

const secret = 'issue-44-test-secret-with-sufficient-entropy';

function createToken(payload, header = { alg: 'HS256', typ: 'JWT' }, signingSecret = secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode(header)}.${encode(payload)}`;
  const signature = createHmac('sha256', signingSecret).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

function responseDouble() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('verifyAccessToken accepts a valid HS256 token and returns claims', () => {
  const token = createToken({ sub: 'user-123', exp: 2_000_000_000 });
  assert.equal(verifyAccessToken(token, secret, 1_900_000_000).sub, 'user-123');
});

test('verifyAccessToken rejects an expired token', () => {
  const token = createToken({ sub: 'user-123', exp: 1_800_000_000 });
  assert.throws(() => verifyAccessToken(token, secret, 1_900_000_000));
});

test('verifyAccessToken rejects a token signed with another secret', () => {
  const token = createToken({ sub: 'user-123', exp: 2_000_000_000 }, undefined, 'different-secret');
  assert.throws(() => verifyAccessToken(token, secret, 1_900_000_000));
});

test('verifyAccessToken rejects unsupported algorithms', () => {
  const token = createToken(
    { sub: 'user-123', exp: 2_000_000_000 },
    { alg: 'none', typ: 'JWT' },
  );
  assert.throws(() => verifyAccessToken(token, secret, 1_900_000_000));
});

test('authenticate middleware rejects a missing bearer token', () => {
  const middleware = createAuthenticateToken({ secret });
  const res = responseDouble();
  let nextCalled = false;

  middleware({ headers: {} }, res, () => { nextCalled = true; });

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
  assert.equal(nextCalled, false);
});

test('authenticate middleware attaches the verified user identity', () => {
  const middleware = createAuthenticateToken({ secret });
  const req = {
    headers: {
      authorization: `Bearer ${createToken({ sub: 'user-123', exp: 2_000_000_000 })}`,
    },
  };
  let nextCalled = false;

  middleware(req, responseDouble(), () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.equal(req.user.id, 'user-123');
});
