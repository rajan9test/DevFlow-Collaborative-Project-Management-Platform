import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import app from '../src/app.js';
import { createTaskRoutes } from '../src/routes/task.routes.js';
import { notFound } from '../src/middleware/not-found.js';
import { errorHandler } from '../src/middleware/error-handler.js';

const SECRET = 'test_jwt_secret_key_with_at_least_32_characters';
const projectId = '8b4f1dd2-5053-448b-8414-5b3ea2497298';
const userId = '90e11ef5-08f7-4ef3-a554-3a6887eb69db';

function signToken(payload, { secret = SECRET, header = { alg: 'HS256', typ: 'JWT' } } = {}) {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

async function withServer(expressApp, run) {
  const previousSecret = process.env.JWT_SECRET;
  const previousEnv = process.env.NODE_ENV;
  process.env.JWT_SECRET = SECRET;
  process.env.NODE_ENV = 'test';

  const server = await new Promise((resolve) => {
    const srv = expressApp.listen(0, () => resolve(srv));
  });

  try {
    const { port } = server.address();
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  }
}

function createTestApp(database) {
  const testApp = express();
  testApp.use(express.json({ limit: '1mb' }));
  testApp.use('/api', createTaskRoutes(database));
  testApp.use(notFound);
  testApp.use(errorHandler);
  return testApp;
}

test('POST /api/projects/:projectId/tasks creates a task through the full Express pipeline', async () => {
  const calls = {};
  const db = {
    $transaction: async (callback) => callback(db),
    project: {
      findFirst: async (query) => {
        calls.projectQuery = query;
        return { id: projectId };
      },
    },
    task: {
      create: async (query) => {
        calls.createQuery = query;
        return {
          id: 'task-123',
          ...query.data,
          description: query.data.description ?? null,
          priority: query.data.priority ?? 'MEDIUM',
          status: query.data.status ?? 'TODO',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        };
      },
    },
  };

  const token = signToken({ sub: userId, exp: Math.floor(Date.now() / 1000) + 300 });
  await withServer(createTestApp(db), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: '  Implement create task API  ',
        description: '  Add endpoint and tests  ',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
      }),
    });

    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.success, true);
    assert.equal(body.message, 'Task created');
    assert.equal(body.data.title, 'Implement create task API');
    assert.equal(body.data.description, 'Add endpoint and tests');
    assert.equal(body.data.priority, 'HIGH');
    assert.equal(body.data.status, 'IN_PROGRESS');
    assert.equal(body.data.creatorId, userId);
    assert.equal(body.data.projectId, projectId);
    assert.deepEqual(calls.projectQuery.where.organization.memberships, { some: { userId } });
  });
});

test('POST /api/projects/:projectId/tasks returns 404 for non-member project access', async () => {
  let createCalled = false;
  const db = {
    project: { findFirst: async () => null },
    task: { create: async () => { createCalled = true; } },
  };

  const token = signToken({ sub: userId });
  await withServer(createTestApp(db), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Unauthorized project task' }),
    });

    assert.equal(response.status, 404);
    const body = await response.json();
    assert.equal(body.success, false);
    assert.equal(body.message, 'Project not found');
    assert.equal(createCalled, false);
  });
});

test('app rejects missing, invalid, expired, inactive, and blank-sub bearer tokens with 401', async () => {
  const now = Math.floor(Date.now() / 1000);
  const cases = [
    { name: 'missing header', headers: {} },
    { name: 'non-bearer header', headers: { Authorization: 'Basic abc' } },
    { name: 'wrong secret', headers: { Authorization: `Bearer ${signToken({ sub: userId }, { secret: 'wrong_secret_key_for_testing_1234567890' })}` } },
    { name: 'wrong alg', headers: { Authorization: `Bearer ${signToken({ sub: userId }, { header: { alg: 'HS512', typ: 'JWT' } })}` } },
    { name: 'expired token', headers: { Authorization: `Bearer ${signToken({ sub: userId, exp: now - 10 })}` } },
    { name: 'not-before in future', headers: { Authorization: `Bearer ${signToken({ sub: userId, nbf: now + 60 })}` } },
    { name: 'blank sub', headers: { Authorization: `Bearer ${signToken({ sub: '   ' })}` } },
  ];

  await withServer(app, async (baseUrl) => {
    for (const testCase of cases) {
      const response = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...testCase.headers },
        body: JSON.stringify({ title: 'Task' }),
      });

      assert.equal(response.status, 401, testCase.name);
      const body = await response.json();
      assert.equal(body.success, false, testCase.name);
    }
  });
});

test('app rejects malformed projectId, invalid payload, and malformed JSON with 400', async () => {
  const token = signToken({ sub: userId });

  await withServer(app, async (baseUrl) => {
    const badIdRes = await fetch(`${baseUrl}/api/projects/not-a-uuid/tasks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Task' }),
    });
    assert.equal(badIdRes.status, 400);
    const badIdBody = await badIdRes.json();
    assert.equal(badIdBody.success, false);
    assert.equal(badIdBody.message, 'Invalid project id');

    const badBodyRes = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Task', creatorId: 'spoofed-id' }),
    });
    assert.equal(badBodyRes.status, 400);
    const badBody = await badBodyRes.json();
    assert.equal(badBody.success, false);
    assert.equal(badBody.message, 'Invalid request data');
    assert.ok(Array.isArray(badBody.errors));

    const badJsonRes = await fetch(`${baseUrl}/api/projects/${projectId}/tasks`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{"title":',
    });
    assert.equal(badJsonRes.status, 400);
    const badJsonBody = await badJsonRes.json();
    assert.equal(badJsonBody.success, false);
  });
});
