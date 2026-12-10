import './helpers/setup-env.js';
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { deactivateAccount, MAX_TRANSACTION_ATTEMPTS } from '../src/services/users.service.js';
import { createFakeDb, buildSeed } from './helpers/fake-db.js';
import { startServer, signToken, postDeactivate, buildTestApp } from './helpers/http.js';

const CONFIRM = { confirmation: 'DEACTIVATE' };

let server;
let db;

// Each test gets a fresh in-memory database and its own server.
beforeEach(async () => {
  db = createFakeDb(buildSeed());
  server = await startServer(buildTestApp(db));
});
afterEach(async () => {
  await server.close();
});

const findUser = (id) => db.state.users.find((u) => u.id === id);
const findTask = (id) => db.state.tasks.find((t) => t.id === id);
const membershipsOf = (userId) => db.state.memberships.filter((m) => m.userId === userId);

describe('route registration in the real app', () => {
  for (const path of ['/api/v1/users/me/deactivate', '/api/users/me/deactivate']) {
    it(`mounts POST ${path} behind the shared requireAuth`, async () => {
      const real = await startServer(app);
      try {
        const res = await postDeactivate(real.baseUrl, { path, body: CONFIRM });
        assert.equal(res.status, 401);
        assert.equal(res.body.code, 'UNAUTHENTICATED');
      } finally {
        await real.close();
      }
    });
  }
});

describe('POST /api/v1/users/me/deactivate: success', () => {
  it('deactivates the account, removes memberships and unassigns unfinished tasks', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.message, 'Account deactivated');
    assert.equal(res.body.data.user.id, 'alice');
    assert.equal(res.body.data.user.isActive, false);
    assert.ok(!Number.isNaN(Date.parse(res.body.data.user.deactivatedAt)));
    assert.equal(res.body.data.membershipsRemoved, 2);
    assert.equal(res.body.data.tasksUnassigned, 3); // t1, t2, t4

    assert.equal(findUser('alice').isActive, false);
    assert.ok(findUser('alice').deactivatedAt instanceof Date);
    assert.deepEqual(membershipsOf('alice'), []);
    assert.equal(findTask('t1').assigneeId, null);
    assert.equal(findTask('t2').assigneeId, null);
    assert.equal(findTask('t4').assigneeId, null);
  });

  it('keeps DONE tasks assigned and leaves created tasks and other users untouched', async () => {
    await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });

    assert.equal(findTask('t3').assigneeId, 'alice'); // DONE: history preserved
    assert.equal(findTask('t2').creatorId, 'alice'); // creator preserved
    assert.equal(findTask('t5').assigneeId, 'bob');
    assert.equal(findUser('bob').isActive, true);
    assert.equal(membershipsOf('bob').length, 1);
    assert.equal(membershipsOf('carol').length, 1);
  });

  it('keeps soft-deleted tasks assigned so task history is preserved', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(res.status, 200);
    assert.equal(findTask('t8').assigneeId, 'alice'); // soft-deleted, not DONE, still kept
    assert.ok(findTask('t8').deletedAt instanceof Date);
  });

  it('allows an owner to deactivate when another owner exists', async () => {
    // alice co-owns Globex with carol
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(res.status, 200);
    assert.equal(db.state.memberships.filter((m) => m.organizationId === 'org-globex').length, 1);
  });

  it('allows the sole owner of an organization with no other members', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('frank'), body: CONFIRM });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.membershipsRemoved, 1);
    assert.equal(findUser('frank').isActive, false);
  });

  it('works for a user with no memberships or tasks', async () => {
    db.state.users.push({
      id: 'newbie',
      name: 'n',
      email: 'n@example.com',
      passwordHash: 'x',
      isActive: true,
      deactivatedAt: null,
    });
    const res = await postDeactivate(server.baseUrl, { token: signToken('newbie'), body: CONFIRM });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.membershipsRemoved, 0);
    assert.equal(res.body.data.tasksUnassigned, 0);
  });
});

describe('access after deactivation', () => {
  it('rejects the same, still-unexpired token with 401 (account deactivated)', async () => {
    const token = signToken('alice');
    assert.equal((await postDeactivate(server.baseUrl, { token, body: CONFIRM })).status, 200);

    const again = await postDeactivate(server.baseUrl, { token, body: CONFIRM });
    assert.equal(again.status, 401);
    assert.equal(again.body.success, false);
    assert.equal(again.body.code, 'UNAUTHENTICATED');
    assert.match(again.body.message, /deactivated/i);
  });

  it('rejects a freshly issued token for a deactivated account', async () => {
    await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'UNAUTHENTICATED');
    assert.match(res.body.message, /deactivated/i);
  });
});

describe('permissions and authentication', () => {
  it('returns 401 without a token', async () => {
    const res = await postDeactivate(server.baseUrl, { body: CONFIRM });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'UNAUTHENTICATED');
  });

  it('returns 401 for a non-Bearer authorization header', async () => {
    const res = await postDeactivate(server.baseUrl, {
      body: CONFIRM,
      headers: { Authorization: `Basic ${signToken('alice')}` },
    });
    assert.equal(res.status, 401);
  });

  it('returns 401 for a token signed with the wrong secret', async () => {
    const forged = jwt.sign({}, 'some_other_secret_that_is_long_enough_1234', { subject: 'alice' });
    const res = await postDeactivate(server.baseUrl, { token: forged, body: CONFIRM });
    assert.equal(res.status, 401);
    assert.equal(findUser('alice').isActive, true);
  });

  it('returns 401 for an unsigned (alg "none") token', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'alice' })}.`;
    const res = await postDeactivate(server.baseUrl, { token: unsigned, body: CONFIRM });
    assert.equal(res.status, 401);
    assert.equal(findUser('alice').isActive, true);
  });

  it('returns 401 for an expired token', async () => {
    const expired = signToken('alice', { expiresIn: -10 });
    const res = await postDeactivate(server.baseUrl, { token: expired, body: CONFIRM });
    assert.equal(res.status, 401);
  });

  it('returns 401 for a token without a subject', async () => {
    const noSub = jwt.sign({ foo: 'bar' }, process.env.JWT_SECRET, { algorithm: 'HS256' });
    const res = await postDeactivate(server.baseUrl, { token: noSub, body: CONFIRM });
    assert.equal(res.status, 401);
  });

  it('ignores client-supplied identity headers (x-user-id / x-org-id) without a token', async () => {
    const res = await postDeactivate(server.baseUrl, {
      body: CONFIRM,
      headers: { 'x-user-id': 'bob', 'x-org-id': 'org-acme' },
    });
    assert.equal(res.status, 401);
    assert.equal(findUser('bob').isActive, true);
  });

  it('uses only the token identity even when x-user-id names someone else', async () => {
    const res = await postDeactivate(server.baseUrl, {
      token: signToken('alice'),
      body: CONFIRM,
      headers: { 'x-user-id': 'bob' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.id, 'alice');
    assert.equal(findUser('alice').isActive, false);
    assert.equal(findUser('bob').isActive, true);
  });

  it('cannot target another user via the body', async () => {
    const res = await postDeactivate(server.baseUrl, {
      token: signToken('alice'),
      body: { ...CONFIRM, userId: 'bob' },
    });
    assert.equal(res.status, 400);
    assert.equal(findUser('bob').isActive, true);
    assert.equal(findUser('alice').isActive, true);
  });

  it('does not expose a route to deactivate another user by id', async () => {
    const res = await fetch(`${server.baseUrl}/api/v1/users/bob/deactivate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${signToken('alice')}`,
      },
      body: JSON.stringify(CONFIRM),
    });
    assert.equal(res.status, 404);
    assert.equal(findUser('bob').isActive, true);
  });

  it('returns 409 SOLE_OWNER and changes nothing when the user is the only owner of an org with members', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('dave'), body: CONFIRM });

    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /Transfer ownership .*: Initech$/);
    // Rolled back: still active, membership and task assignment intact.
    assert.equal(findUser('dave').isActive, true);
    assert.equal(findUser('dave').deactivatedAt, null);
    assert.equal(membershipsOf('dave').length, 1);
    assert.equal(findTask('t7').assigneeId, 'dave');
  });
});

describe('tenant isolation', () => {
  it("only touches tasks inside the user's own organizations", async () => {
    // t6 belongs to Initech, where alice is not a member.
    await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(findTask('t6').assigneeId, 'alice');
    assert.equal(findTask('t7').assigneeId, 'dave');
  });

  it('only removes memberships of the authenticated user', async () => {
    const before = db.state.memberships.filter((m) => m.userId !== 'alice');
    await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.deepEqual(db.state.memberships, before);
  });

  it('response contains counts only, not data from other organizations', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.deepEqual(Object.keys(res.body.data).sort(), [
      'membershipsRemoved',
      'tasksUnassigned',
      'user',
    ]);
    assert.deepEqual(Object.keys(res.body.data.user).sort(), ['deactivatedAt', 'id', 'isActive']);
  });
});

describe('shared error contract', () => {
  it('uses the shared { success, message, requestId } shape for business errors', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('dave'), body: CONFIRM });
    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
    assert.equal(typeof res.body.message, 'string');
    assert.equal(typeof res.body.requestId, 'string');
    // The shared error handler includes trusted machine-readable codes and redacted details.
    assert.equal(res.body.code, 'SOLE_OWNER');
    assert.deepEqual(res.body.details, {
      organizations: [{ id: 'org-initech', name: 'Initech' }],
    });
    if (res.body.stack !== undefined) assert.equal(typeof res.body.stack, 'string');
  });

  it('service attaches a machine-readable code and the blocking organizations to SOLE_OWNER', async () => {
    await assert.rejects(deactivateAccount(db, 'dave'), {
      statusCode: 409,
      code: 'SOLE_OWNER',
      details: { organizations: [{ id: 'org-initech', name: 'Initech' }] },
    });
  });
});

describe('missing records', () => {
  it('returns 401 when the token belongs to a user that no longer exists', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('ghost'), body: CONFIRM });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'UNAUTHENTICATED');
  });

  it('service returns 404 USER_NOT_FOUND if the user disappears before the transaction', async () => {
    await assert.rejects(deactivateAccount(db, 'ghost'), {
      statusCode: 404,
      code: 'USER_NOT_FOUND',
    });
  });

  it('service returns 409 ALREADY_DEACTIVATED for a concurrent second request', async () => {
    await deactivateAccount(db, 'alice');
    await assert.rejects(deactivateAccount(db, 'alice'), {
      statusCode: 409,
      code: 'ALREADY_DEACTIVATED',
    });
  });
});

describe('validation and boundary cases', () => {
  const invalidBodies = [
    ['an empty body', {}],
    ['a lowercase confirmation', { confirmation: 'deactivate' }],
    ['a confirmation with surrounding spaces', { confirmation: ' DEACTIVATE ' }],
    ['an empty confirmation', { confirmation: '' }],
    ['a boolean confirmation', { confirmation: true }],
    ['a null confirmation', { confirmation: null }],
    ['an unknown extra field', { confirmation: 'DEACTIVATE', reason: 'bye' }],
  ];

  for (const [label, body] of invalidBodies) {
    it(`returns 400 validation error for ${label}`, async () => {
      const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body });
      assert.equal(res.status, 400);
      assert.equal(res.body.success, false);
      assert.equal(res.body.message, 'Validation failed');
      assert.ok(Array.isArray(res.body.errors) && res.body.errors.length > 0);
      assert.ok(res.body.errors.every((e) => e.field.startsWith('body')));
      assert.equal(findUser('alice').isActive, true);
    });
  }

  it('returns 400 for malformed JSON', async () => {
    const res = await postDeactivate(server.baseUrl, {
      token: signToken('alice'),
      body: '{"confirmation":',
    });
    assert.equal(res.status, 400);
    assert.equal(findUser('alice').isActive, true);
  });

  it('checks authentication before validation (no info leak to anonymous callers)', async () => {
    const res = await postDeactivate(server.baseUrl, { body: { confirmation: 'nope' } });
    assert.equal(res.status, 401);
  });
});

describe('atomicity', () => {
  for (const op of ['task.updateMany', 'membership.deleteMany']) {
    it(`rolls back every change when ${op} fails`, async () => {
      db.failOn = op;
      const res = await postDeactivate(server.baseUrl, {
        token: signToken('alice'),
        body: CONFIRM,
      });

      assert.equal(res.status, 500);
      assert.equal(findUser('alice').isActive, true);
      assert.equal(findUser('alice').deactivatedAt, null);
      assert.equal(membershipsOf('alice').length, 2);
      assert.equal(findTask('t1').assigneeId, 'alice');
    });
  }
});

describe('concurrency handling', () => {
  it('runs the transaction with SERIALIZABLE isolation', async () => {
    await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(db.transactionCalls.length, 1);
    assert.equal(db.transactionCalls[0].isolationLevel, 'Serializable');
  });

  it('retries after a serialization conflict and then succeeds', async () => {
    db.conflictsToSimulate = MAX_TRANSACTION_ATTEMPTS - 1;
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });

    assert.equal(res.status, 200);
    assert.equal(db.transactionCalls.length, MAX_TRANSACTION_ATTEMPTS);
    assert.equal(findUser('alice').isActive, false);
  });

  it('gives up with 409 CONCURRENT_UPDATE after the maximum attempts and changes nothing', async () => {
    db.conflictsToSimulate = MAX_TRANSACTION_ATTEMPTS;
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });

    assert.equal(res.status, 409);
    assert.match(res.body.message, /Please try again/);
    assert.equal(db.transactionCalls.length, MAX_TRANSACTION_ATTEMPTS);
    assert.equal(findUser('alice').isActive, true);
    assert.equal(membershipsOf('alice').length, 2);
  });

  it('does not retry business-rule errors such as SOLE_OWNER', async () => {
    const res = await postDeactivate(server.baseUrl, { token: signToken('dave'), body: CONFIRM });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /Transfer ownership/);
    assert.equal(db.transactionCalls.length, 1);
  });

  it('does not retry unexpected errors', async () => {
    db.failOn = 'membership.deleteMany';
    const res = await postDeactivate(server.baseUrl, { token: signToken('alice'), body: CONFIRM });
    assert.equal(res.status, 500);
    assert.equal(db.transactionCalls.length, 1);
  });
});
