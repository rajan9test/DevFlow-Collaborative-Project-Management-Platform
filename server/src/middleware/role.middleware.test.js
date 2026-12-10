import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeRoles, ORG_ROLES } from './role.middleware.js';

function createMockPrisma(membershipResultOrError) {
  return {
    membership: {
      async findUnique() {
        if (membershipResultOrError instanceof Error) {
          throw membershipResultOrError;
        }
        return membershipResultOrError;
      }
    }
  };
}

test('positive: allows OWNER when OWNER or ADMIN is required', async () => {
  const prisma = createMockPrisma({
    id: 'm-1',
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'OWNER'
  });

  const guard = authorizeRoles([ORG_ROLES.OWNER, ORG_ROLES.ADMIN], { prisma });
  const req = {
    user: { id: 'user-1' },
    params: { organizationId: 'org-1' }
  };

  let receivedError = null;
  let nextCalled = false;

  await guard(req, {}, (err) => {
    receivedError = err || null;
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(receivedError, null);
  assert.equal(req.membership.role, 'OWNER');
});

test('negative: returns 401 when user is not authenticated', async () => {
  const guard = authorizeRoles([ORG_ROLES.OWNER], { prisma: createMockPrisma(null) });
  const req = {
    params: { organizationId: 'org-1' }
  };

  let capturedError = null;
  await guard(req, {}, (err) => {
    capturedError = err;
  });

  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 401);
});

test('negative: returns 400 when organizationId is missing', async () => {
  const guard = authorizeRoles([ORG_ROLES.OWNER], { prisma: createMockPrisma(null) });
  const req = {
    user: { id: 'user-1' },
    params: {}
  };

  let capturedError = null;
  await guard(req, {}, (err) => {
    capturedError = err;
  });

  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 400);
});

test('negative: returns 403 when MEMBER tries to access OWNER-only route', async () => {
  const prisma = createMockPrisma({
    id: 'm-2',
    userId: 'user-2',
    organizationId: 'org-1',
    role: 'MEMBER'
  });

  const guard = authorizeRoles([ORG_ROLES.OWNER], { prisma });
  const req = {
    user: { id: 'user-2' },
    params: { orgId: 'org-1' }
  };

  let capturedError = null;
  await guard(req, {}, (err) => {
    capturedError = err;
  });

  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 403);
});

test('negative: returns 403 when user is not a member of the organization', async () => {
  const guard = authorizeRoles([ORG_ROLES.MEMBER], { prisma: createMockPrisma(null) });
  const req = {
    user: { id: 'user-3' },
    body: { organizationId: 'org-99' }
  };

  let capturedError = null;
  await guard(req, {}, (err) => {
    capturedError = err;
  });

  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 403);
});

test('negative: returns 500 when membership lookup fails unexpectedly', async () => {
  const prisma = createMockPrisma(new Error('DB connection lost'));
  const guard = authorizeRoles([ORG_ROLES.ADMIN], { prisma });
  const req = {
    user: { id: 'user-1' },
    query: { organizationId: 'org-1' }
  };

  let capturedError = null;
  await guard(req, {}, (err) => {
    capturedError = err;
  });

  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 500);
});

test('negative: throws on invalid role configuration', () => {
  assert.throws(() => {
    authorizeRoles(['SUPERUSER']);
  });
});
