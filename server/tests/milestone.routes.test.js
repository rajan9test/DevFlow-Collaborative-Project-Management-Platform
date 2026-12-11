import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createMilestoneRouter } from '../src/routes/milestone.routes.js';
import { errorHandler } from '../src/middleware/error-handler.js';

const projectId = '11111111-1111-4111-8111-111111111111';
const milestoneId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';

async function withServer(app, callback) {
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    await callback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

function createApp(service, authenticate) {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/projects/:projectId/milestones',
    createMilestoneRouter({
      service,
      authenticate:
        authenticate ??
        ((req, _res, next) => {
          req.user = { id: userId };
          next();
        }),
    })
  );
  app.use(errorHandler);
  return app;
}

test('creates milestones through the project-scoped endpoint using the success envelope', async () => {
  let received;
  const milestone = { id: milestoneId, projectId, title: 'Public beta' };
  const app = createApp({
    async createMilestone(input) {
      received = input;
      return milestone;
    },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/projects/${projectId}/milestones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Public beta', dueDate: '2027-03-15' }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.success, true);
    assert.deepEqual(body.data.milestone, milestone);
  });
  assert.deepEqual(received, {
    projectId,
    userId,
    data: { title: 'Public beta', dueDate: '2027-03-15' },
  });
});

test('rejects invalid date boundaries with the standard validation error envelope', async () => {
  const app = createApp({
    async createMilestone() {
      assert.fail('invalid request must not reach the service');
    },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/projects/${projectId}/milestones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Public beta', dueDate: '2027-02-29' }),
    });
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Validation failed');
    assert.ok(body.errors.some((issue) => issue.field === 'body.dueDate'));
  });
});

test('rejects malformed project identifiers before calling the service', async () => {
  const app = createApp({
    async listProjectMilestones() {
      assert.fail('invalid project ID must not reach the service');
    },
  });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/projects/not-a-uuid/milestones`);
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, 'Validation failed');
  });
});

test('serves list, read, update, and delete through project-scoped routes', async () => {
  const milestone = {
    id: milestoneId,
    projectId,
    title: 'Public beta',
    dueDate: '2027-03-15T00:00:00.000Z',
    status: 'UPCOMING',
  };
  const app = createApp({
    async listProjectMilestones(input) {
      assert.deepEqual(input, { projectId, userId, skip: 0, take: 20 });
      return { items: [milestone], total: 1 };
    },
    async getMilestone(input) {
      assert.deepEqual(input, { projectId, milestoneId, userId });
      return milestone;
    },
    async updateMilestone(input) {
      assert.deepEqual(input, {
        projectId,
        milestoneId,
        userId,
        updates: { status: 'COMPLETED' },
      });
      return { ...milestone, status: 'COMPLETED' };
    },
    async deleteMilestone(input) {
      assert.deepEqual(input, { projectId, milestoneId, userId });
      return { id: milestoneId, projectId };
    },
  });

  await withServer(app, async (baseUrl) => {
    const collection = await fetch(`${baseUrl}/api/v1/projects/${projectId}/milestones`);
    const collectionBody = await collection.json();
    assert.equal(collection.status, 200);
    assert.equal(collectionBody.success, true);
    assert.deepEqual(collectionBody.data.items, [milestone]);
    assert.equal(collectionBody.data.pagination.total, 1);

    const item = await fetch(`${baseUrl}/api/v1/projects/${projectId}/milestones/${milestoneId}`);
    const itemBody = await item.json();
    assert.equal(item.status, 200);
    assert.deepEqual(itemBody.data.milestone, milestone);

    const update = await fetch(
      `${baseUrl}/api/v1/projects/${projectId}/milestones/${milestoneId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'COMPLETED' }),
      }
    );
    const updateBody = await update.json();
    assert.equal(update.status, 200);
    assert.equal(updateBody.data.milestone.status, 'COMPLETED');

    const remove = await fetch(
      `${baseUrl}/api/v1/projects/${projectId}/milestones/${milestoneId}`,
      {
        method: 'DELETE',
      }
    );
    const removeBody = await remove.json();
    assert.equal(remove.status, 200);
    assert.deepEqual(removeBody.data, { id: milestoneId, projectId });
  });
});

test('requires authentication for project milestone endpoints', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/projects/:projectId/milestones', createMilestoneRouter({ service: {} }));
  app.use(errorHandler);

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/projects/${projectId}/milestones`);
    const body = await response.json();
    assert.equal(response.status, 401);
    assert.equal(body.success, false);
    assert.equal(body.code, 'UNAUTHENTICATED');
  });
});
