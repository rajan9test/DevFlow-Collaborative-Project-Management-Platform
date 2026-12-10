import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { authorizeRoles, ORG_ROLES } from '../src/middleware/role.middleware.js';
import { validateRequest } from '../src/middleware/validate-request.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import {
  createLegalHoldBodySchema,
  holdParamsSchema,
  listHoldsQuerySchema,
  listRunsQuerySchema,
  organizationParamsSchema,
  triggerRetentionRunBodySchema,
} from '../src/schemas/retention.schema.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const HOLD_ID = '22222222-2222-4222-8222-222222222222';
const LOG_ID = '33333333-3333-4333-8333-333333333333';
const JWT_SECRET = 'test-retention-schema-secret-with-32-chars';

test('organizationParamsSchema and holdParamsSchema validate strict UUID params', () => {
  assert.deepEqual(organizationParamsSchema.parse({ organizationId: ` ${ORG_ID} ` }), {
    organizationId: ORG_ID,
  });
  assert.deepEqual(holdParamsSchema.parse({ organizationId: ORG_ID, holdId: HOLD_ID }), {
    organizationId: ORG_ID,
    holdId: HOLD_ID,
  });

  assert.equal(organizationParamsSchema.safeParse({ organizationId: 'not-a-uuid' }).success, false);
  assert.equal(
    organizationParamsSchema.safeParse({ organizationId: ORG_ID, extra: 'nope' }).success,
    false
  );
  assert.equal(
    holdParamsSchema.safeParse({ organizationId: ORG_ID, holdId: 'bad-id' }).success,
    false
  );
});

test('triggerRetentionRunBodySchema enforces defaults, strict fields, and numeric bounds', () => {
  assert.deepEqual(triggerRetentionRunBodySchema.parse({}), { mode: 'FULL' });

  assert.deepEqual(
    triggerRetentionRunBodySchema.parse({
      mode: 'PURGE',
      dryRun: true,
      batchSize: 250,
      maxBatches: 10,
      retentionDays: 30,
      archiveRetentionDays: 180,
    }),
    {
      mode: 'PURGE',
      dryRun: true,
      batchSize: 250,
      maxBatches: 10,
      retentionDays: 30,
      archiveRetentionDays: 180,
    }
  );

  for (const invalidPayload of [
    { mode: 'DROP' },
    { batchSize: 0 },
    { batchSize: 1001 },
    { batchSize: 12.5 },
    { maxBatches: 0 },
    { maxBatches: 10001 },
    { retentionDays: 0 },
    { archiveRetentionDays: 36501 },
    { dryRun: 'true' },
    { organizationId: ORG_ID },
  ]) {
    assert.equal(
      triggerRetentionRunBodySchema.safeParse(invalidPayload).success,
      false,
      `Expected failure for payload ${JSON.stringify(invalidPayload)}`
    );
  }
});

test('createLegalHoldBodySchema validates reason and optional targetAuditLogId', () => {
  assert.deepEqual(createLegalHoldBodySchema.parse({ reason: '  Compliance investigation  ' }), {
    reason: 'Compliance investigation',
  });

  assert.deepEqual(
    createLegalHoldBodySchema.parse({
      reason: 'Preserve specific event',
      targetAuditLogId: LOG_ID,
    }),
    {
      reason: 'Preserve specific event',
      targetAuditLogId: LOG_ID,
    }
  );

  for (const invalidPayload of [
    { reason: 'ab' },
    { reason: '   ' },
    { reason: 'Valid reason', targetAuditLogId: 'invalid-uuid' },
    { reason: 'Valid reason', status: 'RELEASED' },
  ]) {
    assert.equal(createLegalHoldBodySchema.safeParse(invalidPayload).success, false);
  }
});

test('listRunsQuerySchema and listHoldsQuerySchema validate filters and allow pagination', () => {
  assert.deepEqual(
    listRunsQuerySchema.parse({
      page: '2',
      limit: '50',
      mode: 'ARCHIVE',
      status: 'COMPLETED',
      dryRun: 'true',
    }),
    {
      page: '2',
      limit: '50',
      mode: 'ARCHIVE',
      status: 'COMPLETED',
      dryRun: true,
    }
  );

  assert.deepEqual(listHoldsQuerySchema.parse({ status: 'ACTIVE', page: '1' }), {
    status: 'ACTIVE',
    page: '1',
  });

  assert.equal(listRunsQuerySchema.safeParse({ dryRun: 'maybe' }).success, false);
  assert.equal(listRunsQuerySchema.safeParse({ unknown: '1' }).success, false);
  assert.equal(listHoldsQuerySchema.safeParse({ status: 'PENDING' }).success, false);
});

test('auth, validation, and DB membership role middleware chain enforces tenant security', async () => {
  const users = new Map([
    ['owner-1', { id: 'owner-1', name: 'Owner', email: 'owner@test.dev', isActive: true }],
    ['admin-1', { id: 'admin-1', name: 'Admin', email: 'admin@test.dev', isActive: true }],
    ['member-1', { id: 'member-1', name: 'Member', email: 'member@test.dev', isActive: true }],
  ]);
  const memberships = new Map([
    [`owner-1:${ORG_ID}`, { id: 'm-1', userId: 'owner-1', organizationId: ORG_ID, role: 'OWNER' }],
    [`admin-1:${ORG_ID}`, { id: 'm-2', userId: 'admin-1', organizationId: ORG_ID, role: 'ADMIN' }],
    [
      `member-1:${ORG_ID}`,
      { id: 'm-3', userId: 'member-1', organizationId: ORG_ID, role: 'MEMBER' },
    ],
  ]);

  let membershipLookups = 0;
  const mockDb = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
    },
    membership: {
      findUnique: async ({ where }) => {
        membershipLookups += 1;
        const { userId, organizationId } = where.userId_organizationId;
        return memberships.get(`${userId}:${organizationId}`) ?? null;
      },
    },
  };

  const app = express();
  app.use(express.json());
  app.post(
    '/api/v1/organizations/:organizationId/retention/runs',
    createRequireAuth({ db: mockDb, getSecret: () => JWT_SECRET }),
    validateRequest({
      params: organizationParamsSchema,
      body: triggerRetentionRunBodySchema,
    }),
    authorizeRoles([ORG_ROLES.OWNER, ORG_ROLES.ADMIN], { prisma: mockDb }),
    (req, res) => {
      res.status(200).json({
        success: true,
        role: req.membership.role,
        validated: req.validated,
      });
    }
  );
  app.use(errorHandler);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const signFor = (userId, orgIdClaim) =>
    jwt.sign(orgIdClaim ? { orgId: orgIdClaim } : {}, JWT_SECRET, {
      algorithm: 'HS256',
      subject: userId,
      expiresIn: '10m',
    });

  try {
    // 1. Missing token -> 401
    const unauth = await fetch(`${baseUrl}/api/v1/organizations/${ORG_ID}/retention/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauth.status, 401);

    // 2. Invalid org UUID -> 400 before querying membership
    const badUuid = await fetch(`${baseUrl}/api/v1/organizations/bad-org-id/retention/runs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signFor('owner-1')}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(badUuid.status, 400);
    assert.equal(membershipLookups, 0);

    // 3. MEMBER role (even with a forged orgId claim) -> 403
    const memberRes = await fetch(`${baseUrl}/api/v1/organizations/${ORG_ID}/retention/runs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signFor('member-1', ORG_ID)}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(memberRes.status, 403);

    // 4. ADMIN role -> 200
    const adminRes = await fetch(`${baseUrl}/api/v1/organizations/${ORG_ID}/retention/runs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signFor('admin-1')}`,
      },
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.role, 'ADMIN');
    assert.equal(adminBody.validated.body.dryRun, true);
    assert.equal(adminBody.validated.body.mode, 'FULL');

    // 5. OWNER role -> 200
    const ownerRes = await fetch(`${baseUrl}/api/v1/organizations/${ORG_ID}/retention/runs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signFor('owner-1')}`,
      },
      body: JSON.stringify({ mode: 'ARCHIVE' }),
    });
    assert.equal(ownerRes.status, 200);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
