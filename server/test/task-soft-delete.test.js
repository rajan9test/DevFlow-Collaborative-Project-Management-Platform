import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteTask } from '../src/services/task.service.js';

const ids = {
  organizationA: '11111111-1111-4111-8111-111111111111',
  organizationB: '22222222-2222-4222-8222-222222222222',
  projectActive: '33333333-3333-4333-8333-333333333333',
  projectArchived: '44444444-4444-4444-8444-444444444444',
  owner: '55555555-5555-4555-8555-555555555555',
  creator: '66666666-6666-4666-8666-666666666666',
  member: '77777777-7777-4777-8777-777777777777',
  outsider: '88888888-8888-4888-8888-888888888888',
  task: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  archivedTask: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  deletedTask: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
};

function createDb({ updateCountOverride } = {}) {
  const state = {
    projects: [
      { id: ids.projectActive, organizationId: ids.organizationA, status: 'ACTIVE' },
      { id: ids.projectArchived, organizationId: ids.organizationA, status: 'ARCHIVED' },
    ],
    memberships: [
      { userId: ids.owner, organizationId: ids.organizationA, role: 'OWNER' },
      { userId: ids.creator, organizationId: ids.organizationA, role: 'MEMBER' },
      { userId: ids.member, organizationId: ids.organizationA, role: 'MEMBER' },
      { userId: ids.outsider, organizationId: ids.organizationB, role: 'OWNER' },
    ],
    tasks: [
      {
        id: ids.task,
        projectId: ids.projectActive,
        creatorId: ids.creator,
        title: 'Build feature',
        status: 'TODO',
        deletedAt: null,
        deletedById: null,
      },
      {
        id: ids.archivedTask,
        projectId: ids.projectArchived,
        creatorId: ids.creator,
        title: 'Archived task',
        status: 'TODO',
        deletedAt: null,
        deletedById: null,
      },
      {
        id: ids.deletedTask,
        projectId: ids.projectActive,
        creatorId: ids.creator,
        title: 'Already deleted',
        status: 'TODO',
        deletedAt: new Date('2026-12-01T00:00:00Z'),
        deletedById: ids.owner,
      },
    ],
  };

  const db = {
    state,
    async $transaction(callback) {
      const draft = structuredClone(state);
      const tx = {
        task: {
          async findFirst({ where }) {
            const task = draft.tasks.find((candidate) =>
              candidate.id === where.id &&
              candidate.deletedAt === null &&
              (!where.projectId || candidate.projectId === where.projectId),
            );
            if (!task) return null;
            return {
              ...task,
              project: draft.projects.find((project) => project.id === task.projectId),
            };
          },
          async updateMany({ where, data }) {
            if (updateCountOverride !== undefined) return { count: updateCountOverride };
            const task = draft.tasks.find((candidate) =>
              candidate.id === where.id && candidate.deletedAt === null,
            );
            if (!task) return { count: 0 };
            task.deletedAt = data.deletedAt;
            task.deletedById = data.deletedById;
            return { count: 1 };
          },
        },
        membership: {
          async findUnique({ where }) {
            const { userId, organizationId } = where.userId_organizationId;
            return draft.memberships.find((membership) =>
              membership.userId === userId && membership.organizationId === organizationId,
            ) || null;
          },
        },
      };

      const result = await callback(tx);
      state.tasks = draft.tasks;
      return result;
    },
  };

  return db;
}

test('task creator can soft-delete own task and records actor/time', async () => {
  const db = createDb();
  const result = await deleteTask({ taskId: ids.task, actorId: ids.creator }, db);

  assert.equal(result.id, ids.task);
  assert.equal(result.organizationId, ids.organizationA);
  assert.equal(result.deletedById, ids.creator);
  assert.ok(Number.isFinite(Date.parse(result.deletedAt)));

  const stored = db.state.tasks.find((task) => task.id === ids.task);
  assert.equal(stored.deletedById, ids.creator);
  assert.equal(stored.deletedAt.toISOString(), result.deletedAt);
});

test('organization owner can delete a task created by another member', async () => {
  const db = createDb();
  const result = await deleteTask({ taskId: ids.task, actorId: ids.owner }, db);
  assert.equal(result.deletedById, ids.owner);
});

test('ordinary member who is not the creator cannot delete a task', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({ taskId: ids.task, actorId: ids.member }, db),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN',
  );
  assert.equal(db.state.tasks.find((task) => task.id === ids.task).deletedAt, null);
});

test('membership from another organization cannot authorize access', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({ taskId: ids.task, actorId: ids.outsider }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
});

test('client-supplied organization ID is only a consistency check', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({
      taskId: ids.task,
      actorId: ids.owner,
      organizationId: ids.organizationB,
    }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
  assert.equal(db.state.tasks.find((task) => task.id === ids.task).deletedAt, null);
});

test('project-scoped route cannot delete a task from another project', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({
      taskId: ids.task,
      projectId: ids.projectArchived,
      actorId: ids.owner,
    }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('tasks in archived projects cannot be deleted', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({ taskId: ids.archivedTask, actorId: ids.owner }, db),
    (error) => error.statusCode === 409 && error.code === 'PROJECT_ARCHIVED',
  );
});

test('already deleted tasks are not returned as deletable', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({ taskId: ids.deletedTask, actorId: ids.owner }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('conditional update prevents a concurrent second delete', async () => {
  const db = createDb({ updateCountOverride: 0 });
  await assert.rejects(
    () => deleteTask({ taskId: ids.task, actorId: ids.creator }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('actor identity is required even when the task exists', async () => {
  const db = createDb();
  await assert.rejects(
    () => deleteTask({ taskId: ids.task }, db),
    (error) => error.statusCode === 401 && error.code === 'UNAUTHENTICATED',
  );
});
