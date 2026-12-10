import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { createUpdateMemberRole } from '../src/controllers/membership.controller.js';
import { createOrganizationRouter } from '../src/routes/organization.routes.js';

const secret = 'integration-test-secret-with-at-least-32-characters';
const organizationId = '11111111-1111-4111-8111-111111111111';
const memberId = '22222222-2222-4222-8222-222222222222';

function makeApp(membershipDb) {
  const authDb = {
    user: {
      findUnique: async ({ where }) => where.id === 'outsider'
        ? { id: 'outsider', name: 'Outside User', email: 'outside@example.test', isActive: true }
        : null,
    },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/organizations', createOrganizationRouter({
    auth: createRequireAuth({ db: authDb, getSecret: () => secret }),
    handler: createUpdateMemberRole({ db: membershipDb }),
  }));
  app.use((error, _req, res, _next) => {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  });
  return app;
}

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    await callback(server.address().port);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

function makeToken() {
  return jwt.sign({}, secret, {
    algorithm: 'HS256',
    subject: 'outsider',
    expiresIn: '5m',
  });
}

test('authenticated user outside the organization cannot change a member role', async () => {
  let updateCalled = false;
  const membershipDb = {
    $transaction: async (callback) => callback({
      membership: {
        findUnique: async () => null,
        findFirst: async () => ({ id: memberId, userId: 'member-2', role: 'MEMBER' }),
        count: async () => 1,
        update: async () => { updateCalled = true; },
      },
    }),
  };

  await withServer(makeApp(membershipDb), async (port) => {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/organizations/${organizationId}/members/${memberId}/role`,
      {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${makeToken()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ role: 'ADMIN' }),
      },
    );
    const body = await response.json();

    assert.equal(response.status, 403);
    assert.match(body.message, /only an organization owner/i);
    assert.equal(updateCalled, false);
  });
});

test('invalid role is rejected by validateRequest before the service runs', async () => {
  let transactionCalled = false;
  const membershipDb = {
    $transaction: async () => {
      transactionCalled = true;
      throw new Error('Service should not run for an invalid role');
    },
  };

  await withServer(makeApp(membershipDb), async (port) => {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/organizations/${organizationId}/members/${memberId}/role`,
      {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${makeToken()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ role: 'SUPERADMIN' }),
      },
    );

    assert.equal(response.status, 400);
    assert.equal(transactionCalled, false);
  });
});
