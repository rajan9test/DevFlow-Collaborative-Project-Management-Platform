import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthorizeProjectAccess } from '../../src/middleware/authorize-project.middleware.js';

function responseDouble() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('project authorization scopes lookup to the authenticated organization membership', async () => {
  let query;
  const project = { id: 'project-1', organizationId: 'org-1' };
  const middleware = createAuthorizeProjectAccess({
    prismaClient: {
      project: {
        async findFirst(args) {
          query = args;
          return project;
        },
      },
    },
  });
  const req = { user: { id: 'user-1' }, params: { projectId: 'project-1' } };
  let nextCalled = false;

  await middleware(req, responseDouble(), () => { nextCalled = true; });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.project, project);
  assert.equal(query.where.id, 'project-1');
  assert.deepEqual(query.where.organization.is.memberships.some, { userId: 'user-1' });
});

test('project authorization hides projects outside the user organization', async () => {
  const middleware = createAuthorizeProjectAccess({
    prismaClient: { project: { async findFirst() { return null; } } },
  });
  const res = responseDouble();
  let nextCalled = false;

  await middleware(
    { user: { id: 'user-1' }, params: { projectId: 'other-tenant-project' } },
    res,
    () => { nextCalled = true; },
  );

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, 'Project not found');
  assert.equal(nextCalled, false);
});

test('project authorization rejects requests without an authenticated user', async () => {
  const middleware = createAuthorizeProjectAccess({
    prismaClient: { project: { async findFirst() { throw new Error('must not query'); } } },
  });
  const res = responseDouble();

  await middleware({ params: { projectId: 'project-1' } }, res, () => {});

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
});

test('project authorization forwards database errors to the error handler', async () => {
  const expectedError = new Error('database unavailable');
  const middleware = createAuthorizeProjectAccess({
    prismaClient: { project: { async findFirst() { throw expectedError; } } },
  });
  let forwardedError;

  await middleware(
    { user: { id: 'user-1' }, params: { projectId: 'project-1' } },
    responseDouble(),
    (error) => { forwardedError = error; },
  );

  assert.equal(forwardedError, expectedError);
});
