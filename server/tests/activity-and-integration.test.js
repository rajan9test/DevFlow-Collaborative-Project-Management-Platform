import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { requestIdMiddleware } from '../src/middleware/request-id.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { createProjectReadRouter } from '../src/routes/project-read.routes.js';
import { createTaskRouter } from '../src/routes/task.routes.js';
import { listProjectActivities } from '../src/services/activity.service.js';
import { createTask } from '../src/services/task.service.js';
import { changeTaskStatus } from '../src/services/task-status.service.js';
import { assignTask } from '../src/services/task-assignment.service.js';
import { createComment } from '../src/services/comment.service.js';
import { createInvitationService } from '../src/services/invitation.service.js';

const ids = {
  org: '11111111-1111-4111-8111-111111111111',
  project: '22222222-2222-4222-8222-222222222222',
  task: '33333333-3333-4333-8333-333333333333',
  actor: '44444444-4444-4444-8444-444444444444',
  assignee: '55555555-5555-4555-8555-555555555555',
  outsider: '66666666-6666-4666-8666-666666666666',
};

function createIntegratedDb() {
  const state = {
    projects: [{ id: ids.project, organizationId: ids.org, status: 'ACTIVE' }],
    memberships: [
      { userId: ids.actor, organizationId: ids.org, role: 'MEMBER', user: { name: 'Ada Lovelace', isActive: true } },
      { userId: ids.assignee, organizationId: ids.org, role: 'MEMBER', user: { name: 'Grace Hopper', isActive: true } },
    ],
    tasks: [],
    comments: [],
    auditLogs: [],
  };

  const tx = {
    project: {
      findFirst: async ({ where }) => {
        const matchesUser = where?.organization?.memberships?.some?.userId;
        const p = state.projects.find((item) => item.id === where.id);
        if (!p) return null;
        if (matchesUser && !state.memberships.some((m) => m.organizationId === p.organizationId && m.userId === matchesUser)) {
          return null;
        }
        return p;
      },
    },
    membership: {
      findUnique: async ({ where }) => {
        const key = where.userId_organizationId;
        return state.memberships.find((m) => m.userId === key.userId && m.organizationId === key.organizationId) || null;
      },
    },
    task: {
      create: async ({ data }) => {
        const created = {
          id: ids.task,
          ...data,
          deletedAt: null,
          updatedAt: new Date(),
          assignee: data.assigneeId
            ? { id: data.assigneeId, name: state.memberships.find((m) => m.userId === data.assigneeId)?.user.name }
            : null,
        };
        state.tasks.push(created);
        return created;
      },
      findFirst: async ({ where }) => {
        const t = state.tasks.find((item) => item.id === where.id && item.deletedAt === null && (!where.projectId || item.projectId === where.projectId));
        if (!t) return null;
        const project = state.projects.find((p) => p.id === t.projectId);
        return { ...t, project };
      },
      update: async ({ where, data }) => {
        const t = state.tasks.find((item) => item.id === where.id);
        Object.assign(t, data, { updatedAt: new Date() });
        return t;
      },
      findMany: async ({ where }) => state.tasks.filter((t) => t.projectId === where.projectId && (!where.id || t.id === where.id)),
    },
    comment: {
      create: async ({ data }) => {
        const created = { id: 'comment-1', ...data, createdAt: new Date(), updatedAt: new Date(), editedAt: null, deletedAt: null, deletedById: null, author: { id: data.authorId, name: 'Ada Lovelace' } };
        state.comments.push(created);
        return created;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        const entry = {
          id: `evt-${state.auditLogs.length + 1}`,
          ...data,
          createdAt: new Date(Date.UTC(2026, 11, 10, 12, 0, state.auditLogs.length)),
          actor: state.memberships.find((m) => m.userId === data.actorId)?.user || null,
        };
        state.auditLogs.push(entry);
        return entry;
      },
      findMany: async ({ where, skip, take }) =>
        state.auditLogs
          .filter((row) => row.organizationId === where.organizationId && row.entityType === where.entityType && where.entityId.in.includes(row.entityId))
          .slice(skip, skip + take),
      count: async ({ where }) =>
        state.auditLogs.filter((row) => row.organizationId === where.organizationId && row.entityType === where.entityType && where.entityId.in.includes(row.entityId)).length,
    },
  };

  return {
    state,
    ...tx,
    $transaction: async (fn) => fn(tx),
  };
}

test('task lifecycle actions record audit logs and expose safe project activity timeline', async () => {
  const db = createIntegratedDb();

  const created = await createTask({ projectId: ids.project, userId: ids.actor, title: 'Ship integration' }, db);
  assert.equal(created.id, ids.task);

  await assignTask({ taskId: ids.task, projectId: ids.project, actorId: ids.actor, assigneeId: ids.assignee }, db);
  await changeTaskStatus({ taskId: ids.task, projectId: ids.project, status: 'IN_PROGRESS', userId: ids.actor, db });
  await createComment({ taskId: ids.task, projectId: ids.project, actorId: ids.actor, content: 'Synced up' }, db);

  const activity = await listProjectActivities({ projectId: ids.project, userId: ids.actor }, db);
  assert.equal(activity.total, 4);
  assert.deepEqual(
    activity.items.map((item) => item.action),
    ['TASK_CREATED', 'TASK_ASSIGNED', 'STATUS_CHANGED', 'COMMENT_ADDED'],
  );
  assert.deepEqual(activity.items[1].metadata, { assignee: { name: 'Grace Hopper', isActive: true } });
  assert.deepEqual(activity.items[2].metadata, { fromStatus: 'TODO', toStatus: 'IN_PROGRESS' });

  await assert.rejects(
    () => listProjectActivities({ projectId: ids.project, userId: ids.outsider }, db),
    (error) => error.statusCode === 404 && error.code === 'PROJECT_NOT_FOUND',
  );
});

test('POST /api/v1/projects/:projectId/tasks and GET /api/v1/projects/:projectId/activities work over HTTP', async () => {
  const db = createIntegratedDb();
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());
  const auth = (req, _res, next) => {
    req.user = { id: ids.actor };
    next();
  };
  app.use('/api/v1/projects', createProjectReadRouter({
    authenticate: auth,
    activityService: {
      listProjectActivities: (args) => listProjectActivities(args, db),
    },
  }));
  app.use('/api/v1/projects/:projectId/tasks', createTaskRouter({
    createTask: (args) => createTask(args, db),
  }, { auth }));
  app.use(errorHandler);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/v1/projects/${ids.project}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Verify HTTP flow', priority: 'HIGH' }),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.success, true);
    assert.equal(createBody.data.task.title, 'Verify HTTP flow');

    const activityRes = await fetch(`${baseUrl}/api/v1/projects/${ids.project}/activities?page=1&limit=20`);
    assert.equal(activityRes.status, 200);
    const activityBody = await activityRes.json();
    assert.equal(activityBody.success, true);
    assert.equal(activityBody.data.items.length, 1);
    assert.equal(activityBody.data.items[0].action, 'TASK_CREATED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('createInvitationService uses primary origin when CLIENT_URL has comma-separated origins', async () => {
  const db = {
    membership: {
      findUnique: async () => ({ role: 'OWNER' }),
    },
    user: {
      findUnique: async () => null,
    },
    invitation: {
      findFirst: async () => null,
      create: async ({ data }) => ({
        id: 'inv-1',
        email: data.email,
        expiresAt: data.expiresAt,
        organization: { name: 'DevFlow' },
      }),
    },
  };

  const service = createInvitationService({
    db,
    getClientUrl: () => 'http://localhost:5173,http://localhost:5174',
  });
  const invite = await service.createForUser(ids.actor, ids.org, 'teammate@example.com');
  assert.match(invite.inviteUrl, /^http:\/\/localhost:5173\/invitations\/accept\?token=[a-f0-9]{64}$/);
});
