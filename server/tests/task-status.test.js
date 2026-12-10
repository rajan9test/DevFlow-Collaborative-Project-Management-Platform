import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import {
  ALLOWED_STATUS_TRANSITIONS,
  TASK_STATUSES,
  changeTaskStatus,
  isValidStatusTransition,
} from '../src/services/task-status.service.js';
import { createTaskRouter } from '../src/routes/task.routes.js';
import { createTaskController } from '../src/controllers/task.controller.js';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { errorHandler } from '../src/middleware/error-handler.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const TASK_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const ORG_ID = '44444444-4444-4444-8444-444444444444';
const PROJECT_ID = '55555555-5555-4555-8555-555555555555';

function createMockDb({ taskStatus = 'TODO', isMember = true } = {}) {
  let txCalled = false;
  let updatedData = null;

  const tx = {
    task: {
      findUnique: async ({ where }) => {
        if (where.id !== TASK_ID) return null;
        return {
          id: TASK_ID,
          projectId: PROJECT_ID,
          title: 'Implement status endpoint',
          status: taskStatus,
          project: {
            id: PROJECT_ID,
            organizationId: ORG_ID,
          },
        };
      },
      update: async ({ where, data }) => {
        updatedData = { where, data };
        return {
          id: where.id,
          projectId: PROJECT_ID,
          title: 'Implement status endpoint',
          status: data.status,
        };
      },
    },
    membership: {
      findUnique: async ({ where }) => {
        const key = where.userId_organizationId;
        if (!isMember || key.userId !== USER_ID || key.organizationId !== ORG_ID) {
          return null;
        }
        return { id: 'mem-1', userId: USER_ID, organizationId: ORG_ID, role: 'MEMBER' };
      },
    },
  };

  return {
    wasTransactionCalled: () => txCalled,
    getUpdatedData: () => updatedData,
    user: {
      findUnique: async ({ where }) => {
        if (where.id === USER_ID || where.id === OTHER_USER_ID) {
          return { id: where.id, name: 'Test User', email: 'test@example.com', isActive: true };
        }
        return null;
      },
    },
    $transaction: async (fn) => {
      txCalled = true;
      return fn(tx);
    },
  };
}

test('isValidStatusTransition allows documented transitions and rejects invalid ones', () => {
  assert.equal(isValidStatusTransition('TODO', 'IN_PROGRESS'), true);
  assert.equal(isValidStatusTransition('TODO', 'BLOCKED'), true);
  assert.equal(isValidStatusTransition('TODO', 'DONE'), false);
  assert.equal(isValidStatusTransition('IN_PROGRESS', 'DONE'), true);
  assert.equal(isValidStatusTransition('DONE', 'IN_PROGRESS'), true);
  assert.equal(isValidStatusTransition('TODO', 'TODO'), true);
  assert.equal(isValidStatusTransition('TODO', 'ARCHIVED'), false);
  assert.ok(TASK_STATUSES.every((s) => Array.isArray(ALLOWED_STATUS_TRANSITIONS[s])));
});

test('changeTaskStatus updates status inside a transaction for authorized member', async () => {
  const db = createMockDb({ taskStatus: 'TODO', isMember: true });
  const updated = await changeTaskStatus({
    taskId: TASK_ID,
    status: 'IN_PROGRESS',
    userId: USER_ID,
    db,
  });

  assert.equal(db.wasTransactionCalled(), true);
  assert.equal(updated.status, 'IN_PROGRESS');
  assert.deepEqual(db.getUpdatedData(), {
    where: { id: TASK_ID },
    data: { status: 'IN_PROGRESS' },
  });
});

test('changeTaskStatus is idempotent when target status equals current status', async () => {
  const db = createMockDb({ taskStatus: 'TODO', isMember: true });
  const result = await changeTaskStatus({
    taskId: TASK_ID,
    status: 'TODO',
    userId: USER_ID,
    db,
  });

  assert.equal(result.status, 'TODO');
  assert.equal(db.getUpdatedData(), null);
});

test('changeTaskStatus rejects unsupported status, missing task, non-member, and invalid transition', async () => {
  const db = createMockDb({ taskStatus: 'TODO', isMember: true });

  await assert.rejects(
    () => changeTaskStatus({ taskId: TASK_ID, status: 'INVALID', userId: USER_ID, db }),
    (err) => err.statusCode === 400 && err.code === 'INVALID_TASK_STATUS'
  );

  await assert.rejects(
    () => changeTaskStatus({ taskId: '99999999-9999-4999-8999-999999999999', status: 'IN_PROGRESS', userId: USER_ID, db }),
    (err) => err.statusCode === 404 && err.code === 'TASK_NOT_FOUND'
  );

  await assert.rejects(
    () => changeTaskStatus({ taskId: TASK_ID, status: 'IN_PROGRESS', userId: OTHER_USER_ID, db }),
    (err) => err.statusCode === 403 && err.code === 'FORBIDDEN'
  );

  await assert.rejects(
    () => changeTaskStatus({ taskId: TASK_ID, status: 'DONE', userId: USER_ID, db }),
    (err) => err.statusCode === 409 && err.code === 'INVALID_STATUS_TRANSITION'
  );
});

test('PATCH /api/v1/tasks/:taskId/status HTTP integration covers auth, validation, permissions, and transitions', async () => {
  const db = createMockDb({ taskStatus: 'TODO', isMember: true });
  const requireAuth = createRequireAuth({ db, getSecret: () => JWT_SECRET });
  const controller = createTaskController({
    changeStatus: (args) => changeTaskStatus({ ...args, db }),
  });

  const app = express();
  app.use(express.json());
  app.use('/api/v1/tasks', createTaskRouter({ requireAuth, controller }));
  app.use(errorHandler);

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const memberToken = jwt.sign({ sub: USER_ID }, JWT_SECRET, { expiresIn: '1h' });
  const outsiderToken = jwt.sign({ sub: OTHER_USER_ID }, JWT_SECRET, { expiresIn: '1h' });

  try {
    // 401 unauthenticated
    const unauthRes = await fetch(`${baseUrl}/api/v1/tasks/${TASK_ID}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(unauthRes.status, 401);

    // 400 invalid UUID
    const badIdRes = await fetch(`${baseUrl}/api/v1/tasks/not-a-uuid/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(badIdRes.status, 400);

    // 400 unsupported status
    const badStatusRes = await fetch(`${baseUrl}/api/v1/tasks/${TASK_ID}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
      },
      body: JSON.stringify({ status: 'UNKNOWN' }),
    });
    assert.equal(badStatusRes.status, 400);

    // 403 non-member
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/tasks/${TASK_ID}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${outsiderToken}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(forbiddenRes.status, 403);

    // 409 invalid transition (TODO -> DONE)
    const conflictRes = await fetch(`${baseUrl}/api/v1/tasks/${TASK_ID}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
      },
      body: JSON.stringify({ status: 'DONE' }),
    });
    assert.equal(conflictRes.status, 409);

    // 200 valid transition (TODO -> IN_PROGRESS)
    const okRes = await fetch(`${baseUrl}/api/v1/tasks/${TASK_ID}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${memberToken}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.success, true);
    assert.equal(okBody.data.task.status, 'IN_PROGRESS');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
