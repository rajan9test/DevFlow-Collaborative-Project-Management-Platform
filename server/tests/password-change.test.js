import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { once } from 'node:events';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createPasswordRouter } from '../src/routes/password.routes.js';
import { createPasswordService } from '../src/services/password.service.js';

const jwtSecret = 'test-secret-with-at-least-thirty-two-characters';
process.env.JWT_SECRET = jwtSecret;

function createToken(subject = 'user-123', options = {}) {
  return jwt.sign({}, jwtSecret, {
    subject,
    algorithm: 'HS256',
    ...options
  });
}

async function startTestServer(t, passwordService) {
  const app = express();
  app.use(express.json());
  app.use('/api/users', createPasswordRouter({ passwordService }));
  app.use((error, _req, res, _next) => {
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message
    });
  });

  const server = app.listen(0);
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return `http://127.0.0.1:${server.address().port}/api/users/me/password`;
}

describe('password change endpoint', () => {
  it('rejects requests without a valid bearer token', async (t) => {
    const url = await startTestServer(t, async () => ({ passwordChanged: true }));
    const response = await fetch(url, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        currentPassword: 'current-password',
        newPassword: 'new-password-123'
      })
    });

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      success: false,
      message: 'Authentication required'
    });
  });

  it('rejects invalid password payloads without exposing submitted values', async (t) => {
    const url = await startTestServer(t, async () => {
      assert.fail('service must not run when validation fails');
    });
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${createToken()}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        currentPassword: '',
        newPassword: 'short',
        unexpected: 'do-not-echo-this'
      })
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.deepEqual(body, {
      success: false,
      message: 'Invalid password change request'
    });
    assert.equal(JSON.stringify(body).includes('do-not-echo-this'), false);
  });

  it('passes the verified user identity to the service and returns no credential data', async (t) => {
    let received;
    const url = await startTestServer(t, async (input) => {
      received = input;
      return { passwordChanged: true };
    });
    const response = await fetch(url, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${createToken('user-456')}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        currentPassword: 'current-password',
        newPassword: 'new-password-123'
      })
    });

    assert.equal(response.status, 200);
    assert.deepEqual(received, {
      userId: 'user-456',
      currentPassword: 'current-password',
      newPassword: 'new-password-123'
    });
    assert.deepEqual(await response.json(), {
      success: true,
      message: 'Password changed successfully',
      data: { passwordChanged: true }
    });
  });

  it('rejects malformed, expired, or non-HS256 tokens', async (t) => {
    const url = await startTestServer(t, async () => {
      assert.fail('service must not run for invalid authentication');
    });
    const tokens = [
      'not-a-token',
      createToken('user-123', { expiresIn: -1 }),
      jwt.sign({}, jwtSecret, { subject: 'user-123', algorithm: 'HS384' })
    ];

    for (const token of tokens) {
      const response = await fetch(url, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          currentPassword: 'current-password',
          newPassword: 'new-password-123'
        })
      });

      assert.equal(response.status, 401);
    }
  });
});

describe('password change service', () => {
  async function createServiceFixture() {
    const currentPassword = 'correct-current-password';
    const existingHash = await bcrypt.hash(currentPassword, 4);
    const writes = [];
    const database = {
      user: {
        async findUnique() {
          return { id: 'user-123', passwordHash: existingHash };
        },
        async updateMany(args) {
          writes.push(args);
          return { count: 1 };
        }
      }
    };

    return {
      currentPassword,
      existingHash,
      writes,
      changePassword: createPasswordService({ database, saltRounds: 4 })
    };
  }

  it('verifies the current password and stores only a new hash', async () => {
    const fixture = await createServiceFixture();
    const result = await fixture.changePassword({
      userId: 'user-123',
      currentPassword: fixture.currentPassword,
      newPassword: 'brand-new-password-123'
    });

    assert.deepEqual(result, { passwordChanged: true });
    assert.equal(fixture.writes.length, 1);
    const savedHash = fixture.writes[0].data.passwordHash;
    assert.notEqual(savedHash, fixture.existingHash);
    assert.equal(await bcrypt.compare('brand-new-password-123', savedHash), true);
    assert.equal(Object.hasOwn(result, 'passwordHash'), false);
  });

  it('does not update the password when the current password is incorrect', async () => {
    const fixture = await createServiceFixture();

    await assert.rejects(
      fixture.changePassword({
        userId: 'user-123',
        currentPassword: 'incorrect-password',
        newPassword: 'brand-new-password-123'
      }),
      { statusCode: 400, message: 'Current password is incorrect' }
    );
    assert.equal(fixture.writes.length, 0);
  });

  it('prevents reusing the current password', async () => {
    const fixture = await createServiceFixture();

    await assert.rejects(
      fixture.changePassword({
        userId: 'user-123',
        currentPassword: fixture.currentPassword,
        newPassword: fixture.currentPassword
      }),
      { statusCode: 400, message: 'New password must be different from the current password' }
    );
    assert.equal(fixture.writes.length, 0);
  });

  it('reports a conflict if another password change wins the race', async () => {
    const fixture = await createServiceFixture();
    fixture.writes.length = 0;
    fixture.changePassword = createPasswordService({
      database: {
        user: {
          async findUnique() {
            return { id: 'user-123', passwordHash: fixture.existingHash };
          },
          async updateMany(args) {
            fixture.writes.push(args);
            return { count: 0 };
          }
        }
      },
      saltRounds: 4
    });

    await assert.rejects(
      fixture.changePassword({
        userId: 'user-123',
        currentPassword: fixture.currentPassword,
        newPassword: 'brand-new-password-123'
      }),
      { statusCode: 409 }
    );
  });
});
