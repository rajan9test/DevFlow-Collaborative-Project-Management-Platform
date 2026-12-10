import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeRoles, ORG_ROLES } from './role.middleware.js';

function makePrisma(result, error) {
  const calls = [];
  return {
    calls,
    membership: {
      async findUnique(args) {
        calls.push(args);
        if (error) throw error;
        return result;
      },
    },
  };
}

async function runGuard(guard, req) {
  let nextError;
  let called = false;
  await guard(req, {}, (error) => {
    nextError = error;
    called = true;
  });
  assert.equal(called, true);
  return nextError;
}

test('allows a current OWNER membership for an OWNER or ADMIN route', async () => {
  const prisma = makePrisma({
    id: 'membership-1',
    userId: 'user-1',
    organizationId: 'org-1',
    role: 'OWNER',
  });
  const req = { user: { id: 'user-1' }, params: { organizationId: 'org-1' } };

  const error = await runGuard(authorizeRoles([ORG_ROLES.OWNER, ORG_ROLES.ADMIN], { prisma }), req);

  assert.equal(error, undefined);
  assert.equal(req.membership.role, 'OWNER');
  assert.deepEqual(prisma.calls[0].where.userId_organizationId, {
    userId: 'user-1',
    organizationId: 'org-1',
  });
});

test('rejects unauthenticated requests and ignores legacy userId aliases', async () => {
  const prisma = makePrisma(null);
  const error = await runGuard(authorizeRoles(ORG_ROLES.OWNER, { prisma }), {
    user: { userId: 'user-1' },
    params: { organizationId: 'org-1' },
  });

  assert.equal(error.statusCode, 401);
  assert.equal(prisma.calls.length, 0);
});

test('requires organization scope in a route parameter, not body or query', async () => {
  const prisma = makePrisma(null);
  const error = await runGuard(authorizeRoles(ORG_ROLES.OWNER, { prisma }), {
    user: { id: 'user-1' },
    body: { organizationId: 'org-1' },
    query: { organizationId: 'org-1' },
    params: {},
  });

  assert.equal(error.statusCode, 400);
  assert.equal(prisma.calls.length, 0);
});

test('does not trust a pre-populated membership object', async () => {
  const prisma = makePrisma(null);
  const error = await runGuard(authorizeRoles(ORG_ROLES.OWNER, { prisma }), {
    user: { id: 'user-1' },
    params: { organizationId: 'org-1' },
    membership: { userId: 'user-1', organizationId: 'org-1', role: 'OWNER' },
  });

  assert.equal(error.statusCode, 403);
  assert.equal(prisma.calls.length, 1);
});

test('rejects members with insufficient role and users outside the organization', async () => {
  const prisma = makePrisma({
    id: 'membership-2',
    userId: 'user-2',
    organizationId: 'org-1',
    role: 'MEMBER',
  });
  const error = await runGuard(authorizeRoles(ORG_ROLES.OWNER, { prisma }), {
    user: { id: 'user-2' },
    params: { orgId: 'org-1' },
  });

  assert.equal(error.statusCode, 403);
});

test('passes database errors to the shared error handler', async () => {
  const databaseError = new Error('database unavailable');
  const prisma = makePrisma(null, databaseError);
  const error = await runGuard(authorizeRoles(ORG_ROLES.ADMIN, { prisma }), {
    user: { id: 'user-1' },
    params: { organizationId: 'org-1' },
  });

  assert.equal(error, databaseError);
});

test('rejects invalid role configuration at middleware creation time', () => {
  assert.throws(() => authorizeRoles(['SUPERUSER']), /valid roles/);
});
