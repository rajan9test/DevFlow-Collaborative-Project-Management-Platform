import test from 'node:test';
import assert from 'node:assert/strict';
import { assignTask } from '../src/services/task-assignment.service.js';
import { taskAssignmentBodySchema } from '../src/schemas/task-assignment.schema.js';

const ids = {
  organizationA: '11111111-1111-4111-8111-111111111111',
  organizationB: '22222222-2222-4222-8222-222222222222',
  project: '33333333-3333-4333-8333-333333333333',
  otherProject: '44444444-4444-4444-8444-444444444444',
  actor: '55555555-5555-4555-8555-555555555555',
  member: '66666666-6666-4666-8666-666666666666',
  outsider: '77777777-7777-4777-8777-777777777777',
  inactive: '88888888-8888-4888-8888-888888888888',
  task: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

function createDb({ archived = false, deleted = false } = {}) {
  const state = {
    task: {
      id: ids.task,
      projectId: ids.project,
      assigneeId: null,
      deletedAt: deleted ? new Date() : null,
      project: {
        organizationId: ids.organizationA,
        status: archived ? 'ARCHIVED' : 'ACTIVE',
      },
      updatedAt: new Date('2026-12-10T10:00:00.000Z'),
    },
    memberships: [
      { userId: ids.actor, organizationId: ids.organizationA, role: 'MEMBER', user: { isActive: true } },
      { userId: ids.member, organizationId: ids.organizationA, role: 'MEMBER', user: { isActive: true } },
      { userId: ids.inactive, organizationId: ids.organizationA, role: 'MEMBER', user: { isActive: false } },
      { userId: ids.outsider, organizationId: ids.organizationB, role: 'MEMBER', user: { isActive: true } },
    ],
  };

  const db = {
    state,
    async $transaction(callback) {
      const tx = {
        task: {
          async findFirst({ where }) {
            if (state.task.id !== where.id || state.task.deletedAt !== null) return null;
            if (where.projectId && state.task.projectId !== where.projectId) return null;
            return {
              id: state.task.id,
              projectId: state.task.projectId,
              assigneeId: state.task.assigneeId,
              project: state.task.project,
            };
          },
          async update({ data }) {
            state.task.assigneeId = data.assigneeId;
            state.task.updatedAt = new Date('2026-12-10T11:00:00.000Z');
            return {
              id: state.task.id,
              projectId: state.task.projectId,
              assigneeId: state.task.assigneeId,
              updatedAt: state.task.updatedAt,
            };
          },
        },
        membership: {
          async findUnique({ where }) {
            const { userId, organizationId } = where.userId_organizationId;
            return state.memberships.find((membership) =>
              membership.userId === userId && membership.organizationId === organizationId,
            ) || null;
          },
        },
      };
      return callback(tx);
    },
  };

  return db;
}

test('assigns a task to an active member of the task organization', async () => {
  const db = createDb();
  const result = await assignTask({
    taskId: ids.task,
    actorId: ids.actor,
    assigneeId: ids.member,
  }, db);

  assert.equal(result.assigneeId, ids.member);
  assert.equal(result.organizationId, ids.organizationA);
  assert.equal(db.state.task.assigneeId, ids.member);
});

test('allows a task to be unassigned with a null assigneeId', async () => {
  const db = createDb();
  db.state.task.assigneeId = ids.member;
  const result = await assignTask({
    taskId: ids.task,
    actorId: ids.actor,
    assigneeId: null,
  }, db);

  assert.equal(result.assigneeId, null);
  assert.equal(db.state.task.assigneeId, null);
});

test('rejects an assignee who belongs to a different organization', async () => {
  const db = createDb();
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      actorId: ids.actor,
      assigneeId: ids.outsider,
    }, db),
    (error) => error.statusCode === 422 && error.code === 'INVALID_ASSIGNEE',
  );
  assert.equal(db.state.task.assigneeId, null);
});

test('rejects an inactive organization member as assignee', async () => {
  const db = createDb();
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      actorId: ids.actor,
      assigneeId: ids.inactive,
    }, db),
    (error) => error.statusCode === 422 && error.code === 'INVALID_ASSIGNEE',
  );
});

test('rejects an actor who is not a member of the task organization', async () => {
  const db = createDb();
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      actorId: ids.outsider,
      assigneeId: ids.member,
    }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
});

test('does not assign a task through a different project route', async () => {
  const db = createDb();
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      projectId: ids.otherProject,
      actorId: ids.actor,
      assigneeId: ids.member,
    }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('rejects tasks in archived projects', async () => {
  const db = createDb({ archived: true });
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      actorId: ids.actor,
      assigneeId: ids.member,
    }, db),
    (error) => error.statusCode === 409 && error.code === 'PROJECT_ARCHIVED',
  );
});

test('does not assign deleted or missing tasks', async () => {
  const db = createDb({ deleted: true });
  await assert.rejects(
    () => assignTask({
      taskId: ids.task,
      actorId: ids.actor,
      assigneeId: ids.member,
    }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});

test('requires an authenticated actor', async () => {
  const db = createDb();
  await assert.rejects(
    () => assignTask({ taskId: ids.task, assigneeId: ids.member }, db),
    (error) => error.statusCode === 401 && error.code === 'UNAUTHENTICATED',
  );
});

test('validates assigneeId as a UUID or null and rejects extra fields', () => {
  assert.equal(taskAssignmentBodySchema.safeParse({ assigneeId: ids.member }).success, true);
  assert.equal(taskAssignmentBodySchema.safeParse({ assigneeId: null }).success, true);
  assert.equal(taskAssignmentBodySchema.safeParse({ assigneeId: 'not-a-uuid' }).success, false);
  assert.equal(taskAssignmentBodySchema.safeParse({ assigneeId: ids.member, organizationId: ids.organizationA }).success, false);
  assert.equal(taskAssignmentBodySchema.safeParse({}).success, false);
});
