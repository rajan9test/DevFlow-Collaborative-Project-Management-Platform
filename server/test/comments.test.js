import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createComment,
  listComments,
  editComment,
  deleteComment,
} from '../src/services/comment.service.js';

const ids = {
  orgA: '11111111-1111-4111-8111-111111111111',
  orgB: '22222222-2222-4222-8222-222222222222',
  projectA: '33333333-3333-4333-8333-333333333333',
  projectB: '44444444-4444-4444-8444-444444444444',
  taskA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  taskB: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  deletedTask: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  memberA: '55555555-5555-4555-8555-555555555555',
  memberB: '66666666-6666-4666-8666-666666666666',
  outsider: '77777777-7777-4777-8777-777777777777',
  adminA: '88888888-8888-4888-8888-888888888888',
};

function makeDb() {
  const state = {
    tasks: [
      { id: ids.taskA, projectId: ids.projectA, deletedAt: null },
      { id: ids.taskB, projectId: ids.projectB, deletedAt: null },
      { id: ids.deletedTask, projectId: ids.projectA, deletedAt: new Date('2026-12-01T00:00:00Z') },
    ],
    projects: [
      { id: ids.projectA, organizationId: ids.orgA },
      { id: ids.projectB, organizationId: ids.orgB },
    ],
    memberships: [
      { userId: ids.memberA, organizationId: ids.orgA, role: 'MEMBER' },
      { userId: ids.memberB, organizationId: ids.orgB, role: 'ADMIN' },
      { userId: ids.adminA, organizationId: ids.orgA, role: 'ADMIN' },
    ],
    comments: [],
  };

  const tx = {
    task: {
      findFirst: async ({ where }) => {
        const task = state.tasks.find((item) =>
          item.id === where.id &&
          item.deletedAt === null &&
          (!where.projectId || item.projectId === where.projectId),
        );
        if (!task) return null;
        const project = state.projects.find((item) => item.id === task.projectId);
        return { id: task.id, projectId: task.projectId, project: { organizationId: project.organizationId } };
      },
    },
    membership: {
      findUnique: async ({ where }) => {
        const key = where.userId_organizationId;
        return state.memberships.find((item) =>
          item.userId === key.userId && item.organizationId === key.organizationId,
        ) || null;
      },
    },
    comment: {
      create: async ({ data }) => {
        const record = {
          id: 'comment-' + (state.comments.length + 1),
          ...data,
          editedAt: null,
          deletedAt: null,
          deletedById: null,
          createdAt: new Date(Date.UTC(2026, 11, 10, 12, 0, state.comments.length)),
          updatedAt: new Date(Date.UTC(2026, 11, 10, 12, 0, state.comments.length)),
          author: { id: data.authorId, name: 'Member' },
        };
        state.comments.push(record);
        return record;
      },
      findMany: async ({ where, skip, take }) => state.comments
        .filter((item) => item.taskId === where.taskId)
        .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
        .slice(skip, skip + take),
      count: async ({ where }) => state.comments.filter((item) => item.taskId === where.taskId).length,
      findFirst: async ({ where }) => {
        const record = state.comments.find((item) => item.id === where.id && item.deletedAt === null);
        if (!record) return null;
        const task = state.tasks.find((item) => item.id === record.taskId);
        if (where.task?.is?.deletedAt === null && (!task || task.deletedAt !== null)) return null;
        const project = state.projects.find((item) => item.id === task.projectId);
        return {
          ...record,
          task: {
            id: task.id,
            deletedAt: task.deletedAt,
            project: { organizationId: project.organizationId },
          },
        };
      },
      update: async ({ where, data }) => {
        const record = state.comments.find((item) => item.id === where.id);
        Object.assign(record, data);
        return record;
      },
      updateMany: async ({ where, data }) => {
        const record = state.comments.find((item) => item.id === where.id && item.deletedAt === null);
        if (!record) return { count: 0 };
        const task = state.tasks.find((item) => item.id === record.taskId);
        if (where.task?.is?.deletedAt === null && (!task || task.deletedAt !== null)) return { count: 0 };
        Object.assign(record, data);
        return { count: 1 };
      },
    },
  };

  return { state, $transaction: async (callback) => callback(tx) };
}

test('an authenticated organization member can create a canonical Comment', async () => {
  const db = makeDb();
  const result = await createComment({
    taskId: ids.taskA,
    actorId: ids.memberA,
    content: 'Comment body',
  }, db);

  assert.equal(result.taskId, ids.taskA);
  assert.equal(result.authorId, ids.memberA);
  assert.equal(result.content, 'Comment body');
  assert.equal(result.deletedAt, null);
  assert.ok(result.createdAt instanceof Date);
});

test('listing is task-scoped, newest-first, and paginated', async () => {
  const db = makeDb();
  await createComment({ taskId: ids.taskA, actorId: ids.memberA, content: 'First' }, db);
  await createComment({ taskId: ids.taskA, actorId: ids.memberA, content: 'Second' }, db);
  await createComment({ taskId: ids.taskB, actorId: ids.memberB, content: 'Other tenant' }, db);

  const result = await listComments({
    taskId: ids.taskA, actorId: ids.memberA, skip: 0, take: 1,
  }, db);

  assert.equal(result.total, 2);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].content, 'Second');
});

test('deleted comments remain as redacted audit tombstones in paginated history', async () => {
  const db = makeDb();
  const created = await createComment({
    taskId: ids.taskA, actorId: ids.memberA, content: 'retained audit text',
  }, db);
  db.state.comments[0].deletedAt = new Date('2026-12-10T12:00:00.000Z');
  db.state.comments[0].deletedById = ids.adminA;

  const result = await listComments({
    taskId: ids.taskA, actorId: ids.memberA, skip: 0, take: 10,
  }, db);

  assert.equal(result.total, 1);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, created.id);
  assert.equal(result.items[0].content, null);
  assert.equal(result.items[0].deletedById, ids.adminA);
  assert.ok(result.items[0].deletedAt instanceof Date);
  assert.equal(db.state.comments[0].content, 'retained audit text');
});

test('a member of another organization cannot create or list comments', async () => {
  const db = makeDb();
  await assert.rejects(
    () => createComment({ taskId: ids.taskA, actorId: ids.memberB, content: 'forbidden' }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
  await assert.rejects(
    () => listComments({ taskId: ids.taskA, actorId: ids.memberB, skip: 0, take: 10 }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
  assert.equal(db.state.comments.length, 0);
});

test('a client-supplied organization cannot grant cross-tenant access', async () => {
  const db = makeDb();
  await assert.rejects(
    () => createComment({
      taskId: ids.taskA,
      actorId: ids.memberA,
      organizationId: ids.orgB,
      content: 'forbidden',
    }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );
  assert.equal(db.state.comments.length, 0);
});

test('soft-deleted tasks cannot accept or expose comments', async () => {
  const db = makeDb();
  db.state.comments.push({
    id: 'old-comment',
    taskId: ids.deletedTask,
    authorId: ids.memberA,
    content: 'must remain hidden',
    deletedAt: null,
    createdAt: new Date(),
  });

  await assert.rejects(
    () => createComment({ taskId: ids.deletedTask, actorId: ids.memberA, content: 'no' }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
  await assert.rejects(
    () => listComments({ taskId: ids.deletedTask, actorId: ids.memberA, skip: 0, take: 10 }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
  assert.equal(db.state.comments.length, 1);
});

test('comment edit and delete also reject comments attached to soft-deleted tasks', async () => {
  const db = makeDb();
  db.state.comments.push({
    id: 'orphaned-visible-only-if-bug',
    taskId: ids.deletedTask,
    authorId: ids.memberA,
    content: 'hidden',
    deletedAt: null,
    deletedById: null,
  });

  await assert.rejects(
    () => editComment({ commentId: 'orphaned-visible-only-if-bug', actorId: ids.memberA, content: 'change' }, db),
    (error) => error.statusCode === 404 && error.code === 'COMMENT_NOT_FOUND',
  );
  await assert.rejects(
    () => deleteComment({ commentId: 'orphaned-visible-only-if-bug', actorId: ids.memberA }, db),
    (error) => error.statusCode === 404 && error.code === 'COMMENT_NOT_FOUND',
  );
});

test('only the author can edit and author or organization admin can soft-delete comments', async () => {
  const db = makeDb();
  const created = await createComment({
    taskId: ids.taskA, actorId: ids.memberA, content: 'before',
  }, db);

  await assert.rejects(
    () => editComment({ commentId: created.id, actorId: ids.memberB, content: 'unauthorized' }, db),
    (error) => error.statusCode === 404 || error.statusCode === 403,
  );

  const edited = await editComment({
    commentId: created.id, actorId: ids.memberA, content: 'after',
  }, db);
  assert.equal(edited.content, 'after');
  assert.ok(edited.editedAt instanceof Date);

  const moderated = await deleteComment({
    commentId: created.id, actorId: ids.memberA,
  }, db);
  assert.equal(moderated.id, created.id);
  assert.equal(moderated.deletedById, ids.memberA);
  assert.ok(moderated.deletedAt);
  assert.equal(db.state.comments[0].content, 'after');
});

test('an organization admin can moderate another member comment, but an outsider cannot', async () => {
  const db = makeDb();
  const created = await createComment({
    taskId: ids.taskA, actorId: ids.memberA, content: 'moderation target',
  }, db);

  await assert.rejects(
    () => deleteComment({ commentId: created.id, actorId: ids.outsider }, db),
    (error) => error.statusCode === 403 && error.code === 'TENANT_FORBIDDEN',
  );

  const deleted = await deleteComment({
    commentId: created.id, actorId: ids.adminA,
  }, db);
  assert.equal(deleted.deletedById, ids.adminA);
  assert.ok(deleted.deletedAt);
});

test('project-scoped task routes must match the task project', async () => {
  const db = makeDb();
  await assert.rejects(
    () => createComment({
      taskId: ids.taskA,
      projectId: ids.projectB,
      actorId: ids.memberA,
      content: 'wrong project',
    }, db),
    (error) => error.statusCode === 404 && error.code === 'TASK_NOT_FOUND',
  );
});
