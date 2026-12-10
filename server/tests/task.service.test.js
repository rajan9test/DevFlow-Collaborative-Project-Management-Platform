import assert from 'node:assert/strict';
import test from 'node:test';
import { listProjectTasks, updateTaskStatus } from '../src/services/task.service.js';

const project = { id: 'project-1' };

test('listProjectTasks only returns tasks from a project the user belongs to', async () => {
  const calls = [];
  const db = {
    project: { findFirst: async (args) => { calls.push(args); return project; } },
    task: {
      findMany: async () => [{ id: 'task-1', status: 'TODO' }],
      count: async () => 1
    }
  };

  const result = await listProjectTasks({ db, userId: 'user-1', projectId: project.id });
  assert.deepEqual(result, { items: [{ id: 'task-1', status: 'TODO' }], total: 1 });
  assert.deepEqual(calls[0].where, {
    id: project.id,
    organization: { memberships: { some: { userId: 'user-1' } } }
  });
});

test('updateTaskStatus persists the requested status after checking membership', async () => {
  let updateArgs;
  const db = {
    task: {
      findFirst: async () => ({ id: 'task-1' }),
      update: async (args) => { updateArgs = args; return { id: 'task-1', status: args.data.status }; }
    }
  };

  const result = await updateTaskStatus({ db, userId: 'user-1', taskId: 'task-1', status: 'DONE' });
  assert.deepEqual(result, { id: 'task-1', status: 'DONE' });
  assert.deepEqual(updateArgs.data, { status: 'DONE' });
});

test('task movement rejects a task outside the user membership scope', async () => {
  const db = { task: { findFirst: async () => null } };
  await assert.rejects(
    updateTaskStatus({ db, userId: 'user-1', taskId: 'task-1', status: 'DONE' }),
    (error) => error.statusCode === 404 && error.message === 'Task not found'
  );
});
