import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/database.js';

const secret = 'current-user-test-secret-with-enough-characters';
const user = {
  id: 'user-123',
  name: 'DevFlow User',
  email: 'user@example.com',
  passwordHash: 'private',
  isActive: true
};

let server;
let baseUrl;
const db = { user: { findUnique: async () => null } };
const originalUser = prisma.user;
const previousSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = secret;
  prisma.user = db.user;
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/users/me`;
});

after(async () => {
  prisma.user = originalUser;
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});

function bearer(expiresIn = 60) {
  return {
    Authorization: `Bearer ${jwt.sign({ orgId: 'org-context' }, secret, {
      subject: user.id,
      expiresIn
    })}`
  };
}

test('returns only the authenticated user’s safe profile fields', async (t) => {
  const lookup = t.mock.method(db.user, 'findUnique', async () => user);
  const response = await fetch(baseUrl, { headers: bearer() });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    success: true,
    message: 'Current user profile retrieved',
    data: { id: user.id, name: user.name, email: user.email }
  });
  assert.equal(lookup.mock.callCount(), 1);
  assert.deepEqual(lookup.mock.calls[0].arguments, [{ where: { id: user.id } }]);
});

test('rejects unauthenticated requests before looking up a user', async (t) => {
  const lookup = t.mock.method(db.user, 'findUnique', async () => user);

  for (const headers of [{}, { Authorization: 'Bearer malformed' }, bearer(-60)]) {
    const response = await fetch(baseUrl, { headers });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'UNAUTHENTICATED');
  }
  assert.equal(lookup.mock.callCount(), 0);
});

test('rejects a caller-supplied user ID', async (t) => {
  t.mock.method(db.user, 'findUnique', async () => user);
  const response = await fetch(`${baseUrl}?userId=another-user`, { headers: bearer() });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, 'Validation failed');
});

test('rejects tokens for missing and deactivated users', async (t) => {
  for (const record of [null, { ...user, isActive: false }]) {
    const lookup = t.mock.method(db.user, 'findUnique', async () => record);
    const response = await fetch(baseUrl, { headers: bearer() });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'UNAUTHENTICATED');
    lookup.mock.restore();
  }
});

test('rejects unexpected JSON body fields', async (t) => {
  t.mock.method(db.user, 'findUnique', async () => user);
  const payload = JSON.stringify({ userId: 'another-user' });
  const status = await new Promise((resolve, reject) => {
    const req = request(baseUrl, {
      method: 'GET',
      headers: {
        ...bearer(),
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      res.resume();
      res.once('end', () => resolve(res.statusCode));
      res.once('error', reject);
    });
    req.once('error', reject);
    req.end(payload);
  });

  assert.equal(status, 400);
});
