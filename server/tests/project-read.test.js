import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectController } from '../src/controllers/project.controller.js';

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function makePrisma(projects) {
  return {
    project: {
      findMany: async ({ where, skip, take }) =>
        projects.filter((p) => p.organizationId === where.organizationId && (!where.status || p.status === where.status)).slice(skip, skip + take),
      count: async ({ where }) =>
        projects.filter((p) => p.organizationId === where.organizationId && (!where.status || p.status === where.status)).length,
      findFirst: async ({ where }) =>
        projects.find((p) => p.id === where.id && p.organizationId === where.organizationId) ?? null,
    },
  };
}

const project = (id, organizationId, status = 'ACTIVE') => ({
  id, organizationId, name: `Project ${id}`, description: null, status,
  createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
});

test('listProjects returns paginated results scoped to the route organization', async () => {
  const prisma = makePrisma([
    project('p1', 'org-a'),
    project('p2', 'org-a', 'ARCHIVED'),
    project('p3', 'org-b'),
  ]);
  const { listProjects } = createProjectController({ prisma });
  const res = response();
  let nextError;
  await listProjects({
    params: { organizationId: 'org-a' },
    validated: { params: { organizationId: 'org-a' }, query: { page: 1, limit: 1 } },
  }, res, (error) => { nextError = error; });

  assert.equal(nextError, undefined);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data.items.map((item) => item.id), ['p1']);
  assert.equal(res.body.data.pagination.total, 2);
  assert.equal(res.body.data.pagination.page, 1);
});

test('listProjects applies a validated status filter', async () => {
  const prisma = makePrisma([project('p1', 'org-a'), project('p2', 'org-a', 'ARCHIVED')]);
  const { listProjects } = createProjectController({ prisma });
  const res = response();
  await listProjects({
    params: { organizationId: 'org-a' },
    validated: { params: { organizationId: 'org-a' }, query: { status: 'ARCHIVED' } },
  }, res, (error) => { throw error; });

  assert.deepEqual(res.body.data.items.map((item) => item.id), ['p2']);
});

test('getProject never returns a project from another organization', async () => {
  const prisma = makePrisma([project('p1', 'org-a')]);
  const { getProject } = createProjectController({ prisma });
  const res = response();
  let nextError;
  await getProject({
    params: { organizationId: 'org-b', projectId: 'p1' },
    validated: { params: { organizationId: 'org-b', projectId: 'p1' } },
  }, res, (error) => { nextError = error; });

  assert.equal(nextError?.statusCode, 404);
  assert.equal(res.body, null);
});
