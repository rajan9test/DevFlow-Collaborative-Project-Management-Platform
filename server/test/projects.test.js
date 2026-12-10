import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createProjectReadRouter } from '../src/routes/project-read.routes.js';
import { createTaskRouter } from '../src/routes/task.routes.js';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { createErrorHandler } from '../src/middleware/error-handler.js';
import { notFound } from '../src/middleware/not-found.js';
import { createProjectService } from '../src/services/project.service.js';
import { listProjectTasks } from '../src/services/task.service.js';

const ids = {
  project: '11111111-1111-4111-8111-111111111111',
  missingProject: '22222222-2222-4222-8222-222222222222',
  organizationA: '33333333-3333-4333-8333-333333333333',
  organizationB: '44444444-4444-4444-8444-444444444444',
  memberA: '55555555-5555-4555-8555-555555555555',
  memberB: '66666666-6666-4666-8666-666666666666',
  task: '77777777-7777-4777-8777-777777777777',
  deletedTask: '88888888-8888-4888-8888-888888888888',
};
const jwtSecret = 'project-api-test-secret-with-at-least-32-characters';

function createDb() {
  const projects = new Map([
    [ids.project, {
      id: ids.project,
      name: 'Project A',
      description: 'Project A description',
      status: 'ACTIVE',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      organization: { id: ids.organizationA, name: 'Workspace A' },
    }],
  ]);
  const memberships = new Set([
    `${ids.memberA}:${ids.organizationA}`,
    `${ids.memberB}:${ids.organizationB}`,
  ]);
  const taskRecords = [
    {
      id: ids.task,
      projectId: ids.project,
      title: 'Project task',
      description: null,
      status: 'TODO',
      priority: 'HIGH',
      dueDate: new Date('2026-02-01T00:00:00.000Z'),
      deletedAt: null,
      assignee: { name: 'Alex Parker' },
    },
    {
      id: ids.deletedTask,
      projectId: ids.project,
      title: 'Deleted task',
      description: null,
      status: 'DONE',
      priority: 'LOW',
      dueDate: null,
      deletedAt: new Date('2026-01-03T00:00:00.000Z'),
      assignee: null,
    },
  ];

  const db = {
    failProjectReads: false,
    failTaskReads: false,
    user: {
      async findUnique({ where }) {
        return { id: where.id, name: 'Project API test user', email: 'test@example.com', isActive: true };
      },
    },
    project: {
      async findFirst({ where, select }) {
        if (db.failProjectReads) throw new Error('Database unavailable');
        const project = projects.get(where.id);
        const userId = where.organization.memberships.some.userId;
        if (!project || !memberships.has(`${userId}:${project.organization.id}`)) return null;
        return select.organization
          ? project
          : { id: project.id };
      },
    },
    task: {
      async findMany({ where, skip = 0, take = 20, orderBy = [] }) {
        if (db.failTaskReads) throw new Error('Task database unavailable');
        const project = projects.get(where.projectId);
        const userId = where.project.organization.memberships.some.userId;
        if (!project || !memberships.has(`${userId}:${project.organization.id}`)) return [];
        const rows = taskRecords.filter((task) =>
          task.projectId === where.projectId && task.deletedAt === null &&
          (!where.status || where.status.in.includes(task.status))
        );
        rows.sort((left, right) => {
          for (const order of orderBy) {
            const [[field, direction]] = Object.entries(order);
            const a = left[field] instanceof Date ? left[field].getTime() : left[field];
            const b = right[field] instanceof Date ? right[field].getTime() : right[field];
            if (a === b) continue;
            if (a === null || a === undefined) return direction === 'asc' ? -1 : 1;
            if (b === null || b === undefined) return direction === 'asc' ? 1 : -1;
            return (a < b ? -1 : 1) * (direction === 'asc' ? 1 : -1);
          }
          return 0;
        });
        return rows.slice(skip, skip + take);
      },
      async count({ where }) {
        if (db.failTaskReads) throw new Error('Task database unavailable');
        return taskRecords.filter((task) =>
          task.projectId === where.projectId && task.deletedAt === null &&
          (!where.status || where.status.in.includes(task.status))
        ).length;
      },
    },
  };

  return db;
}

let server;
let baseUrl;
let db;

function authorization(userId) {
  return `Bearer ${jwt.sign({ sub: userId }, jwtSecret, { expiresIn: '1h' })}`;
}

before(async () => {
  db = createDb();
  const app = express();
  app.use('/api/v1/projects', createProjectReadRouter({
    service: createProjectService(db),
    authenticate: createRequireAuth({ db, getSecret: () => jwtSecret }),
  }));
  const taskService = { listProjectTasks: (args) => listProjectTasks(args, db) };
  const authenticate = createRequireAuth({ db, getSecret: () => jwtSecret });
  app.use('/api/v1/projects/:projectId/tasks', createTaskRouter(taskService, { authenticate }));
  app.use('/api/v1/tasks', createTaskRouter(taskService, { authenticate }));
  app.use(notFound);
  app.use(createErrorHandler({ warn() {}, error() {} }));
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}/api/v1/projects`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test('project reads require a valid authenticated user', async () => {
  const response = await fetch(`${baseUrl}/${ids.project}`);
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});

test('project and task endpoints do not expose projects in another tenant', async () => {
  const headers = {
    Authorization: authorization(ids.memberB),
    'x-organization-id': ids.organizationA,
  };

  for (const path of [`/${ids.project}`, `/${ids.project}/tasks`]) {
    const response = await fetch(`${baseUrl}${path}`, { headers });
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.code, 'PROJECT_NOT_FOUND');
  }
});

test('missing projects return the same not-found response from both endpoints', async () => {
  const headers = { Authorization: authorization(ids.memberA) };

  for (const path of [`/${ids.missingProject}`, `/${ids.missingProject}/tasks`]) {
    const response = await fetch(`${baseUrl}${path}`, { headers });
    const body = await response.json();

    assert.equal(response.status, 404);
    assert.equal(body.code, 'PROJECT_NOT_FOUND');
  }
});

test('authorized project and task reads return persisted tenant-scoped data', async () => {
  const headers = { Authorization: authorization(ids.memberA) };
  const projectResponse = await fetch(`${baseUrl}/${ids.project}`, { headers });
  const projectBody = await projectResponse.json();
  const tasksResponse = await fetch(`${baseUrl}/${ids.project}/tasks`, { headers });
  const tasksBody = await tasksResponse.json();

  assert.equal(projectResponse.status, 200);
  assert.equal(projectBody.success, true);
  assert.equal(projectBody.data.project.organization.name, 'Workspace A');
  assert.equal(tasksResponse.status, 200);
  assert.deepEqual(tasksBody.data.items.map(({ id }) => id), [ids.task]);
  assert.equal(tasksBody.data.items[0].assignee.name, 'Alex Parker');
  assert.equal(tasksBody.data.pagination.total, 1);
});

test('project and task API failures remain server errors', async () => {
  const headers = { Authorization: authorization(ids.memberA) };

  db.failProjectReads = true;
  const projectResponse = await fetch(`${baseUrl}/${ids.project}`, { headers });
  db.failProjectReads = false;
  assert.equal(projectResponse.status, 500);

  db.failTaskReads = true;
  const tasksResponse = await fetch(`${baseUrl}/${ids.project}/tasks`, { headers });
  db.failTaskReads = false;
  assert.equal(tasksResponse.status, 500);
});


test('project task listing supports validated status filters and sorting', async () => {
  const headers = { Authorization: authorization(ids.memberA) };
  const filteredResponse = await fetch(
    `${baseUrl}/${ids.project}/tasks?status=TODO&sortBy=title&sortOrder=desc&page=1&limit=10`,
    { headers },
  );
  const filteredBody = await filteredResponse.json();

  assert.equal(filteredResponse.status, 200);
  assert.equal(filteredBody.success, true);
  assert.deepEqual(filteredBody.data.items.map(({ id }) => id), [ids.task]);
  assert.equal(filteredBody.data.pagination.total, 1);
});

test('project task listing rejects invalid status and sort filters', async () => {
  const headers = { Authorization: authorization(ids.memberA) };
  for (const query of ['status=TODO,,DONE', 'status=NOT_A_STATUS', 'sortBy=passwordHash', 'sortOrder=sideways']) {
    const response = await fetch(`${baseUrl}/${ids.project}/tasks?${query}`, { headers });
    const body = await response.json();
    assert.equal(response.status, 400, query);
    assert.equal(body.success, false);
  }
});

test('task listing service scopes filters to authorized project and uses stable allowlisted ordering', async () => {
  const calls = {};
  const fakeDb = {
    project: { findFirst: async () => ({ id: ids.project }) },
    task: {
      findMany: async (args) => { calls.findMany = args; return []; },
      count: async (args) => { calls.count = args; return 0; },
    },
  };

  const result = await listProjectTasks({
    projectId: ids.project,
    userId: ids.memberA,
    skip: 0,
    take: 25,
    statuses: ['TODO', 'DONE'],
    sortBy: 'title',
    sortOrder: 'desc',
  }, fakeDb);

  assert.deepEqual(result, { items: [], total: 0 });
  assert.deepEqual(calls.findMany.where.status, { in: ['TODO', 'DONE'] });
  assert.deepEqual(calls.count.where, calls.findMany.where);
  assert.deepEqual(calls.findMany.orderBy, [{ title: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }]);
  assert.equal(calls.findMany.where.projectId, ids.project);
});


test('priority sorting uses a database CASE order before pagination and scopes rows to membership', async () => {
  let priorityQuery;
  let countWhere;
  const task = {
    id: ids.task,
    projectId: ids.project,
    title: 'Priority task',
    description: null,
    status: 'TODO',
    priority: 'URGENT',
    dueDate: null,
    creatorId: ids.memberA,
    assigneeId: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    assignee: null,
  };
  const fakeDb = {
    project: { findFirst: async () => ({ id: ids.project }) },
    $queryRaw: async (query) => {
      priorityQuery = query;
      return [task];
    },
    task: {
      count: async ({ where }) => {
        countWhere = where;
        return 3;
      },
    },
  };

  const result = await listProjectTasks({
    projectId: ids.project,
    userId: ids.memberA,
    skip: 2,
    take: 1,
    statuses: ['TODO', 'IN_REVIEW'],
    sortBy: 'priority',
    sortOrder: 'asc',
  }, fakeDb);

  assert.deepEqual(result.items, [task]);
  assert.equal(result.total, 3);
  assert.deepEqual(countWhere.status, { in: ['TODO', 'IN_REVIEW'] });
  assert.equal(priorityQuery.sql.includes('CASE task."priority"'), true);
  assert.equal(priorityQuery.sql.includes("WHEN 'URGENT' THEN 0"), true);
  assert.equal(priorityQuery.sql.includes("WHEN 'HIGH' THEN 1"), true);
  assert.equal(priorityQuery.sql.includes("WHEN 'MEDIUM' THEN 2"), true);
  assert.equal(priorityQuery.sql.includes("WHEN 'LOW' THEN 3"), true);
  assert.equal(priorityQuery.sql.includes('task."deletedAt" IS NULL'), true);
  assert.equal(priorityQuery.sql.includes('membership."userId" ='), true);
  assert.equal(priorityQuery.values.includes(ids.memberA), true);
  assert.equal(priorityQuery.values.includes(ids.project), true);
  assert.equal(priorityQuery.values.includes('TODO'), true);
  assert.equal(priorityQuery.values.includes('IN_REVIEW'), true);
  assert.equal(priorityQuery.values.includes(1), true);
  assert.equal(priorityQuery.values.includes(2), true);
});

test('priority sorting supports reverse rank order while keeping stable secondary ordering', async () => {
  let priorityQuery;
  const fakeDb = {
    project: { findFirst: async () => ({ id: ids.project }) },
    $queryRaw: async (query) => { priorityQuery = query; return []; },
    task: { count: async () => 0 },
  };

  await listProjectTasks({
    projectId: ids.project,
    userId: ids.memberA,
    skip: 0,
    take: 20,
    sortBy: 'priority',
    sortOrder: 'desc',
  }, fakeDb);

  assert.equal(priorityQuery.sql.includes('END DESC'), true);
  assert.equal(priorityQuery.sql.includes('task."createdAt" ASC'), true);
  assert.equal(priorityQuery.sql.includes('task."id" ASC'), true);
});
