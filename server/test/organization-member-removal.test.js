import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganizationService } from '../src/services/organization.service.js';

const organizationId = '11111111-1111-4111-8111-111111111111';
const actorUserId = '22222222-2222-4222-8222-222222222222';
const targetUserId = '33333333-3333-4333-8333-333333333333';

function makeDb({
  actor = { userId: actorUserId, organizationId, role: 'ADMIN' },
  target = { id: 'membership-target', userId: targetUserId, organizationId, role: 'MEMBER' },
  ownerCount = 1,
  transactionError = null,
} = {}) {
  const calls = { lookups: [], deletes: [], audits: [], options: null };
  const tx = {
    membership: {
      findUnique: async ({ where }) => {
        calls.lookups.push(where.userId_organizationId);
        return where.userId_organizationId.userId === actorUserId ? actor : target;
      },
      count: async ({ where }) => {
        assert.deepEqual(where, { organizationId, role: 'OWNER' });
        return ownerCount;
      },
      delete: async ({ where }) => { calls.deletes.push(where); return target; },
    },
    auditLog: {
      create: async ({ data }) => { calls.audits.push(data); return data; },
    },
  };
  const db = {
    calls,
    $transaction: async (callback, options) => {
      calls.options = options;
      if (transactionError) throw transactionError;
      return callback(tx);
    },
  };
  return db;
}

test('removes a member and writes an audit event atomically', async () => {
  const db = makeDb();
  const result = await createOrganizationService(db).removeOrganizationMember({
    organizationId, targetUserId, actorUserId,
  });
  assert.deepEqual(result, { organizationId, userId: targetUserId });
  assert.equal(db.calls.deletes.length, 1);
  assert.equal(db.calls.audits[0].action, 'ORGANIZATION_MEMBER_REMOVED');
  assert.deepEqual(db.calls.options, { isolationLevel: 'Serializable' });
  assert.equal(db.calls.lookups[1].organizationId, organizationId);
});

test('rejects a caller who is not an organization member', async () => {
  const db = makeDb({ actor: null });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN',
  );
  assert.equal(db.calls.deletes.length, 0);
});

test('rejects MEMBER role callers', async () => {
  const db = makeDb({ actor: { userId: actorUserId, organizationId, role: 'MEMBER' } });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 403,
  );
  assert.equal(db.calls.deletes.length, 0);
});

test('returns not found when target is not in the requested organization', async () => {
  const db = makeDb({ target: null });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 404 && error.code === 'MEMBER_NOT_FOUND',
  );
  assert.equal(db.calls.deletes.length, 0);
});

test('does not allow an ADMIN to remove an OWNER', async () => {
  const db = makeDb({ target: { id: 'owner-membership', userId: targetUserId, organizationId, role: 'OWNER' }, ownerCount: 2 });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 403,
  );
  assert.equal(db.calls.deletes.length, 0);
});

test('does not allow removing the last OWNER', async () => {
  const db = makeDb({
    actor: { userId: actorUserId, organizationId, role: 'OWNER' },
    target: { id: 'owner-membership', userId: targetUserId, organizationId, role: 'OWNER' },
    ownerCount: 1,
  });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 409 && error.code === 'LAST_OWNER',
  );
  assert.equal(db.calls.deletes.length, 0);
});

test('allows an OWNER to remove another OWNER when an owner remains', async () => {
  const db = makeDb({
    actor: { userId: actorUserId, organizationId, role: 'OWNER' },
    target: { id: 'owner-membership', userId: targetUserId, organizationId, role: 'OWNER' },
    ownerCount: 2,
  });
  await createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId });
  assert.equal(db.calls.deletes.length, 1);
  assert.equal(db.calls.audits.length, 1);
});

test('maps serializable transaction conflicts to a retryable conflict response', async () => {
  const db = makeDb({ transactionError: Object.assign(new Error('write conflict'), { code: 'P2034' }) });
  await assert.rejects(
    createOrganizationService(db).removeOrganizationMember({ organizationId, targetUserId, actorUserId }),
    (error) => error.statusCode === 409 && error.code === 'TRANSACTION_CONFLICT',
  );
});
