import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import { createApp } from '../src/app.js';
import { deleteTask } from '../src/services/task.service.js';
import { signJwt } from '../src/utils/jwt.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_that_is_at_least_32_characters_long';

const IDS = {
  orgA: '11111111-1111-4111-8111-111111111111',
  orgB: '22222222-2222-4222-8222-222222222222',
  projectA1: '33333333-3333-4333-8333-333333333333',
  projectA2: '44444444-4444-4444-8444-444444444444',
  projectArchived: '55555555-5555-4555-8555-555555555555',
  ownerUser: '66666666-6666-4666-8666-666666666666',
  creatorUser: '77777777-7777-4777-8777-777777777777',
  otherMember: '88888888-8888-4888-8888-888888888888',
  outsiderUser: '99999999-9999-4999-8999-999999999999',
  taskByCreator: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  taskOwnedByOwner: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  taskAlreadyDeleted: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  taskArchivedProject: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  taskMissing: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
};

/**
 * Creates an in-memory Prisma-compatible transactional stub supporting rollback
 * on error to test positive, negative, permission, and boundary cases.
 */
function createMockDb({ failActivity = false, forceZeroUpdateCount = false } = {}) {
  const state = {
    memberships: [
      { userId: IDS.ownerUser, organizationId: IDS.orgA, role: 'OWNER' },
      { userId: IDS.creatorUser, organizationId: IDS.orgA, role: 'MEMBER' },
      { userId: IDS.otherMember, organizationId: IDS.orgA, role: 'MEMBER' },
      { userId: IDS.outsiderUser, organizationId: IDS.orgB, role: 'OWNER' }
    ],
    projects: new Map([
      [IDS.projectA1, { id: IDS.projectA1, organizationId: IDS.orgA, status: 'ACTIVE' }],
      [IDS.projectA2, { id: IDS.projectA2, organizationId: IDS.orgA, status: 'ACTIVE' }],
      [IDS.projectArchived, { id: IDS.projectArchived, organizationId: IDS.orgA, status: 'ARCHIVED' }]
    ]),
    tasks: [
      {
        id: IDS.taskByCreator,
        projectId: IDS.projectA1,
        title: 'Implement OAuth flow',
        status: 'IN_PROGRESS',
        creatorId: IDS.creatorUser,
        assigneeId: IDS.otherMember,
        deletedAt: null,
        deletedById: null
      },
      {
        id: IDS.taskOwnedByOwner,
        projectId: IDS.projectA1,
        title: 'Configure CI pipeline',
        status: 'TODO',
        creatorId: IDS.ownerUser,
        assigneeId: IDS.creatorUser,
        deletedAt: null,
        deletedById: null
      },
      {
        id: IDS.taskAlreadyDeleted,
        projectId: IDS.projectA1,
        title: 'Old deleted task',
        status: 'DONE',
        creatorId: IDS.creatorUser,
        assigneeId: null,
        deletedAt: new Date('2026-12-01T00:00:00Z'),
        deletedById: IDS.creatorUser
      },
      {
        id: IDS.taskArchivedProject,
        projectId: IDS.projectArchived,
        title: 'Archived project task',
        status: 'TODO',
        creatorId: IDS.creatorUser,
        assigneeId: null,
        deletedAt: null,
        deletedById: null
      }
    ],
    comments: [
      { id: 'c1', taskId: IDS.taskByCreator, body: 'Looks good', deletedAt: null },
      { id: 'c2', taskId: IDS.taskOwnedByOwner, body: 'Pending review', deletedAt: null }
    ],
    activities: []
  };

  function buildTx(draft) {
    return {
      task: {
        async findFirst({ where }) {
          const found = draft.tasks.find((t) => {
            if (where.id && t.id !== where.id) return false;
            if (where.projectId && t.projectId !== where.projectId) return false;
            if (where.deletedAt === null && t.deletedAt !== null) return false;
            return true;
          });
          if (!found) return null;
          return {
            ...found,
            project: draft.projects.get(found.projectId)
          };
        },
        async updateMany({ where, data }) {
          if (forceZeroUpdateCount) return { count: 0 };
          let count = 0;
          for (const t of draft.tasks) {
            if (t.id === where.id && (where.deletedAt !== null || t.deletedAt === null)) {
              t.deletedAt = data.deletedAt;
              t.deletedById = data.deletedById;
              count += 1;
            }
          }
          return { count };
        }
      },
      membership: {
        async findUnique({ where }) {
          const { userId, organizationId } = where.userId_organizationId;
          return (
            draft.memberships.find((m) => m.userId === userId && m.organizationId === organizationId) || null
          );
        }
      },
      comment: {
        async updateMany({ where, data }) {
          let count = 0;
          for (const c of draft.comments) {
            if (c.taskId === where.taskId && c.deletedAt === null) {
              c.deletedAt = data.deletedAt;
              count += 1;
            }
          }
          return { count };
        }
      },
      activity: {
        async create({ data }) {
          if (failActivity) throw new Error('Simulated DB write failure');
          const record = { id: `act-${draft.activities.length + 1}`, ...data };
          draft.activities.push(record);
          return record;
        }
      }
    };
  }

  return {
    state,
    async $transaction(fn) {
      const draft = structuredClone(state);
      const result = await fn(buildTx(draft));
      // Commit cloned draft back to state only if transaction callback succeeds
      state.tasks = draft.tasks;
      state.comments = draft.comments;
      state.activities = draft.activities;
      return result;
    }
  };
}

/**
 * Executes an HTTP request directly through the Express application pipeline
 * in-memory without binding a TCP socket.
 */
function invokeExpress(app, { method, path, headers = {} }) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = path;
    req.headers = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
    );

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      const raw = Buffer.concat(chunks).toString('utf8');
      origEnd(chunk, encoding, cb);
      try {
        resolve({ status: res.statusCode, body: JSON.parse(raw) });
      } catch (err) {
        reject(new Error(`Non-JSON response (${res.statusCode}): ${raw}`));
      }
    };

    app(req, res);
    req.push(null);
  });
}

describe('Issue #41 — DELETE /api/tasks/:taskId & task.service.deleteTask', () => {
  let db;
  let app;

  before(() => {
    db = createMockDb();
    app = createApp({
      taskService: {
        deleteTask: (params) => deleteTask(params, db)
      }
    });
  });

  function requestDelete(path, { token, headers = {} } = {}) {
    return invokeExpress(app, {
      method: 'DELETE',
      path,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers
      }
    });
  }

  it('rejects unauthenticated requests with 401', async () => {
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`);
    assert.equal(status, 401);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'UNAUTHORIZED');
  });

  it('rejects expired JWT tokens with 401', async () => {
    const expiredToken = signJwt({ sub: IDS.creatorUser }, { expiresInSeconds: -10 });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, { token: expiredToken });
    assert.equal(status, 401);
    assert.equal(body.error.code, 'UNAUTHORIZED');
  });

  it('validates taskId UUID format and returns 400 for invalid ID', async () => {
    const token = signJwt({ sub: IDS.creatorUser });
    const { status, body } = await requestDelete('/api/tasks/not-a-valid-uuid', { token });
    assert.equal(status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('validates x-organization-id header UUID format and returns 400', async () => {
    const token = signJwt({ sub: IDS.creatorUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, {
      token,
      headers: { 'x-organization-id': 'bad-org-id' }
    });
    assert.equal(status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('forbids regular member who is assignee but NOT creator or org admin (403)', async () => {
    const token = signJwt({ sub: IDS.otherMember });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, { token });
    assert.equal(status, 403);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('enforces organization tenant isolation for users outside the owning org (403)', async () => {
    const token = signJwt({ sub: IDS.outsiderUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, { token });
    assert.equal(status, 403);
    assert.equal(body.error.code, 'TENANT_FORBIDDEN');
  });

  it('rejects mismatched x-organization-id header with 403', async () => {
    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, {
      token,
      headers: { 'x-organization-id': IDS.orgB }
    });
    assert.equal(status, 403);
    assert.equal(body.error.code, 'TENANT_FORBIDDEN');
  });

  it('rejects mismatched projectId on project-scoped delete route with 404', async () => {
    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(
      `/api/projects/${IDS.projectA2}/tasks/${IDS.taskByCreator}`,
      { token }
    );
    assert.equal(status, 404);
    assert.equal(body.error.code, 'TASK_NOT_FOUND');
  });

  it('blocks deletion inside an archived project (409)', async () => {
    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskArchivedProject}`, { token });
    assert.equal(status, 409);
    assert.equal(body.error.code, 'PROJECT_ARCHIVED');
  });

  it('allows task creator (MEMBER) to soft-delete their own task and preserves comments & activity', async () => {
    const token = signJwt({ sub: IDS.creatorUser });
    const { status, body } = await requestDelete(
      `/api/projects/${IDS.projectA1}/tasks/${IDS.taskByCreator}`,
      { token, headers: { 'x-organization-id': IDS.orgA } }
    );

    assert.equal(status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.id, IDS.taskByCreator);
    assert.equal(body.data.deletedById, IDS.creatorUser);
    assert.equal(body.data.commentsPolicy, 'PRESERVED');
    assert.equal(body.data.commentsArchivedCount, 1);
    assert.equal(body.data.activityRecorded, true);

    const taskRecord = db.state.tasks.find((t) => t.id === IDS.taskByCreator);
    assert.ok(taskRecord.deletedAt instanceof Date);
    assert.equal(db.state.activities.at(-1).action, 'TASK_DELETED');
  });

  it('returns 404 when attempting to delete an already soft-deleted task', async () => {
    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskByCreator}`, { token });
    assert.equal(status, 404);
    assert.equal(body.error.code, 'TASK_NOT_FOUND');
  });

  it('allows organization OWNER to soft-delete another member task', async () => {
    const freshTaskId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    db.state.tasks.push({
      id: freshTaskId,
      projectId: IDS.projectA1,
      title: 'Member task deleted by owner',
      status: 'TODO',
      creatorId: IDS.creatorUser,
      assigneeId: null,
      deletedAt: null,
      deletedById: null
    });

    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(`/api/tasks/${freshTaskId}`, { token });
    assert.equal(status, 200);
    assert.equal(body.data.deletedById, IDS.ownerUser);
  });

  it('returns 404 for non-existent task UUID', async () => {
    const token = signJwt({ sub: IDS.ownerUser });
    const { status, body } = await requestDelete(`/api/tasks/${IDS.taskMissing}`, { token });
    assert.equal(status, 404);
    assert.equal(body.error.code, 'TASK_NOT_FOUND');
  });

  it('rolls back task soft-delete if activity write fails inside transaction', async () => {
    const failingDb = createMockDb({ failActivity: true });
    await assert.rejects(
      () => deleteTask({ taskId: IDS.taskByCreator, actorId: IDS.creatorUser }, failingDb),
      /Simulated DB write failure/
    );
    const taskRecord = failingDb.state.tasks.find((t) => t.id === IDS.taskByCreator);
    assert.equal(taskRecord.deletedAt, null);
    assert.equal(failingDb.state.comments[0].deletedAt, null);
  });

  it('rejects concurrent double-delete when atomic updateMany returns count 0', async () => {
    const raceDb = createMockDb({ forceZeroUpdateCount: true });
    await assert.rejects(
      () => deleteTask({ taskId: IDS.taskByCreator, actorId: IDS.creatorUser }, raceDb),
      (err) => err.statusCode === 404 && err.code === 'TASK_NOT_FOUND'
    );
  });
});
