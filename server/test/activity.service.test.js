import test from 'node:test';
import assert from 'node:assert/strict';
import { createActivityService } from '../src/services/activity.service.js';

function databaseFixture(actor = { id: 'user-1', name: 'Asha', isActive: true }) {
  const calls = { activity: false };
  return {
    calls,
    project: { findFirst: async () => ({ id: 'project-1' }) },
    activity: {
      findMany: async () => {
        calls.activity = true;
        return [{
          id: 'event-1', action: 'TASK_CREATED', entityType: 'TASK', entityId: 'task-1',
          metadata: { taskTitle: 'Task', privateValue: 'do-not-return' },
          createdAt: new Date('2026-12-10T10:00:00.000Z'), actor,
        }];
      },
      count: async () => 1,
    },
    $transaction: async (queries) => Promise.all(queries),
  };
}

test('returns paginated project activity and filters metadata', async () => {
  const db = databaseFixture();
  const result = await createActivityService(db).getProjectActivities({ projectId: 'project-1', userId: 'user-1' });
  assert.equal(result.activities.length, 1);
  assert.deepEqual(result.activities[0].metadata, { taskTitle: 'Task' });
  assert.deepEqual(result.activities[0].actor, { id: 'user-1', name: 'Asha', isActive: true });
  assert.deepEqual(result.pagination, { page: 1, limit: 20, total: 1, totalPages: 1 });
});

test('hides deactivated actor details', async () => {
  const result = await createActivityService(databaseFixture({ id: 'inactive', name: 'Former user', isActive: false }))
    .getProjectActivities({ projectId: 'project-1', userId: 'user-1' });
  assert.equal(result.activities[0].actor, null);
});

test('does not query activities when the user is not a project member', async () => {
  const db = databaseFixture();
  db.project.findFirst = async () => null;
  await assert.rejects(
    createActivityService(db).getProjectActivities({ projectId: 'private', userId: 'outsider' }),
    { statusCode: 404 },
  );
  assert.equal(db.calls.activity, false);
});

test('rejects invalid pagination', async () => {
  await assert.rejects(
    createActivityService(databaseFixture()).getProjectActivities({ projectId: 'project-1', userId: 'user-1', page: 0 }),
    { statusCode: 400 },
  );
});
