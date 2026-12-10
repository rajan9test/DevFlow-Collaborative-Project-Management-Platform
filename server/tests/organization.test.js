
import test from 'node:test';
import assert from 'node:assert/strict';
import { removeOrganizationMember } from '../src/services/organization.service.js';

const organizationId = 'org-123';
const actorUserId = 'admin-123';
const targetUserId = 'member-456';

function createMockDb({
  actorMembership = { userId: actorUserId, role: 'ADMIN' },
  targetMembership = { userId: targetUserId, role: 'MEMBER' },
  owners = [{ role: 'OWNER' }],
} = {}) {
  const calls = { deleted: [], findUnique: [], findMany: [] };

  const tx = {
    membership: {
      findUnique: async (args) => {
        calls.findUnique.push(args);
        if (args.where.userId_organizationId.userId === actorUserId) {
          return actorMembership;
        }
        if (args.where.userId_organizationId.userId === targetUserId) {
          return targetMembership;
        }
        return null;
      },
      findMany: async (args) => {
        calls.findMany.push(args);
        return owners;
      },
      delete: async (args) => {
        calls.deleted.push(args);
        return { userId: targetUserId, organizationId };
      },
    },
  };

  return {
    calls,
    $transaction: async (callback) => callback(tx),
  };
}

test('removes an organization member successfully', async () => {
  const db = createMockDb();

  const result = await removeOrganizationMember({
    organizationId,
    targetUserId,
    actorUserId,
    db,
  });

  assert.equal(result.organizationId, organizationId);
  assert.equal(result.userId, targetUserId);
  assert.equal(db.calls.deleted.length, 1);
});
test('allows an OWNER to remove an organization member', async () => {
  const db = createMockDb({
    actorMembership: { userId: actorUserId, role: 'OWNER' },
  });

  const result = await removeOrganizationMember({
    organizationId,
    targetUserId,
    actorUserId,
    db,
  });

  assert.equal(result.userId, targetUserId);
  assert.equal(db.calls.deleted.length, 1);
});

test('rejects a user who is not a member of the organization', async () => {
  const db = createMockDb({ actorMembership: null });

  await assert.rejects(
    removeOrganizationMember({
      organizationId,
      targetUserId,
      actorUserId,
      db,
    }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );

  assert.equal(db.calls.deleted.length, 0);
});

test('rejects a MEMBER attempting to remove another member', async () => {
  const db = createMockDb({
    actorMembership: { userId: actorUserId, role: 'MEMBER' },
  });

  await assert.rejects(
    removeOrganizationMember({
      organizationId,
      targetUserId,
      actorUserId,
      db,
    }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );

  assert.equal(db.calls.deleted.length, 0);
});

test('returns MEMBER_NOT_FOUND when target is not in the organization', async () => {
  const db = createMockDb({ targetMembership: null });

  await assert.rejects(
    removeOrganizationMember({
      organizationId,
      targetUserId,
      actorUserId,
      db,
    }),
    (error) =>
      error.statusCode === 404 && error.code === 'MEMBER_NOT_FOUND'
  );

  assert.equal(db.calls.deleted.length, 0);
});

test('does not remove the last organization owner', async () => {
  const db = createMockDb({
    targetMembership: { userId: targetUserId, role: 'OWNER' },
    owners: [{ role: 'OWNER' }],
  });

  await assert.rejects(
    removeOrganizationMember({
      organizationId,
      targetUserId,
      actorUserId,
      db,
    }),
    (error) => error.statusCode === 409 && error.code === 'LAST_OWNER'
  );

  assert.equal(db.calls.deleted.length, 0);
});

test('allows removing an owner when another owner remains', async () => {
  const db = createMockDb({
    targetMembership: { userId: targetUserId, role: 'OWNER' },
    owners: [{ role: 'OWNER' }, { role: 'owner' }],
  });

  const result = await removeOrganizationMember({
    organizationId,
    targetUserId,
    actorUserId,
    db,
  });

  assert.equal(result.userId, targetUserId);
  assert.equal(db.calls.deleted.length, 1);
});

test('scopes target membership lookup to the requested organization', async () => {
  const db = createMockDb({ targetMembership: null });

  await assert.rejects(
    removeOrganizationMember({
      organizationId: 'another-org',
      targetUserId,
      actorUserId,
      db,
    }),
    (error) => error.statusCode === 403 || error.statusCode === 404
  );

  const targetLookup = db.calls.findUnique.find(
    (call) =>
      call.where.userId_organizationId.userId === targetUserId
  );

  assert.equal(
    targetLookup.where.userId_organizationId.organizationId,
    'another-org'
  );
  assert.equal(db.calls.deleted.length, 0);
});
