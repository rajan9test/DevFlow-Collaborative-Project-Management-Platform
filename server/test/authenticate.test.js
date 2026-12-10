import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import { authenticate, verifyJwt } from '../src/middleware/authenticate.js';

const secret = 'a-test-secret-that-is-at-least-32-characters-long';

function createToken(payload, algorithm = 'HS256') {
  const header = Buffer.from(JSON.stringify({ alg: algorithm, typ: 'JWT' })).toString('base64url');
  const claims = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${claims}`)
    .digest('base64url');
  return `${header}.${claims}.${signature}`;
}

test('requires a bearer token and rejects malformed authorization headers', () => {
  for (const authorization of [undefined, 'Basic token', 'Bearer token extra']) {
    let forwardedError;
    authenticate(
      { headers: { authorization } },
      {},
      (error) => { forwardedError = error; }
    );
    assert.equal(forwardedError.statusCode, 401);
  }
});

test('requires a finite expiration and rejects expired or tampered tokens', () => {
  const validToken = createToken({ sub: 'user-id', exp: Math.floor(Date.now() / 1000) + 60 });
  assert.deepEqual(verifyJwt(validToken, secret).userId, 'user-id');

  const missingExpirationToken = createToken({ sub: 'user-id' });
  assert.throws(() => verifyJwt(missingExpirationToken, secret), /expiration/i);

  const malformedExpirationToken = createToken({ sub: 'user-id', exp: 'tomorrow' });
  assert.throws(() => verifyJwt(malformedExpirationToken, secret), /expiration/i);

  const expiredToken = createToken({ sub: 'user-id', exp: Math.floor(Date.now() / 1000) - 1 });
  assert.throws(() => verifyJwt(expiredToken, secret), /expired/i);
  assert.throws(() => verifyJwt(`${validToken.slice(0, -1)}x`, secret), /invalid/i);
  assert.throws(() => verifyJwt(createToken({ sub: 'user-id' }, 'none'), secret), /invalid/i);
});

test('authenticates the bearer token and attaches its user ID', () => {
  process.env.JWT_SECRET = secret;
  const token = createToken({ sub: 'user-id', exp: Math.floor(Date.now() / 1000) + 60 });
  const req = { headers: { authorization: `Bearer ${token}` } };
  let nextCalled = false;

  authenticate(req, {}, (error) => {
    assert.equal(error, undefined);
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.user.userId, 'user-id');
});

test('task listing route enforces authentication and request validation', async (t) => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = secret;
  const [{ default: app }, { prisma }] = await Promise.all([
    import('../src/app.js'),
    import('../src/config/database.js')
  ]);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  });

  const address = server.address();
  const endpoint = `http://127.0.0.1:${address.port}/api/projects/8f43c1d4-55c9-4c91-a2e7-1b8e8fc2d7e4/tasks`;
  const originalConsoleError = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalConsoleError; });

  const unauthenticated = await fetch(endpoint);
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.json()).success, false);

  const token = createToken({ sub: 'user-id', exp: Math.floor(Date.now() / 1000) + 60 });
  const invalidQuery = await fetch(`${endpoint}?page=0`, {
    headers: { authorization: `Bearer ${token}` }
  });
  assert.equal(invalidQuery.status, 400);
  assert.equal((await invalidQuery.json()).success, false);
});
