import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const hasDbEnv = Boolean(process.env.DATABASE_URL && process.env.JWT_SECRET);

let prisma;
let app;
let server;
let baseUrl;

const createdOrgIds = [];
const createdUserIds = [];

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * MS_PER_DAY);

function signToken(userId, orgIdClaim) {
  return jwt.sign(orgIdClaim ? { orgId: orgIdClaim } : {}, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: '15m',
  });
}

async function apiRequest(routePath, { method = 'GET', token, body } = {}) {
  const response = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json();
  return { status: response.status, body: json };
}

if (!hasDbEnv) {
  test(
    'HTTP/PostgreSQL retention integration tests skipped when DATABASE_URL or JWT_SECRET is unset',
    { skip: 'DATABASE_URL and JWT_SECRET are required' },
    () => {}
  );
} else {
  const suffix = randomUUID().slice(0, 8);
  const ownerAId = randomUUID();
  const adminAId = randomUUID();
  const memberAId = randomUUID();
  const ownerBId = randomUUID();
  const orgAId = randomUUID();
  const orgBId = randomUUID();
  const throwawayOrgId = randomUUID();

  createdUserIds.push(ownerAId, adminAId, memberAId, ownerBId);
  createdOrgIds.push(orgAId, orgBId, throwawayOrgId);

  before(async () => {
    ({ prisma } = await import('../src/config/database.js'));
    ({ default: app } = await import('../src/app.js'));

    // Warm up PostgreSQL connection (handles serverless cold-starts cleanly).
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        await prisma.$connect();
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    await prisma.user.createMany({
      data: [
        {
          id: ownerAId,
          name: 'Owner A',
          email: `owner-a-${suffix}@devflow.test`,
          passwordHash: 'not-used-in-jwt-tests',
          isActive: true,
        },
        {
          id: adminAId,
          name: 'Admin A',
          email: `admin-a-${suffix}@devflow.test`,
          passwordHash: 'not-used-in-jwt-tests',
          isActive: true,
        },
        {
          id: memberAId,
          name: 'Member A',
          email: `member-a-${suffix}@devflow.test`,
          passwordHash: 'not-used-in-jwt-tests',
          isActive: true,
        },
        {
          id: ownerBId,
          name: 'Owner B',
          email: `owner-b-${suffix}@devflow.test`,
          passwordHash: 'not-used-in-jwt-tests',
          isActive: true,
        },
      ],
    });

    await prisma.organization.createMany({
      data: [
        { id: orgAId, name: `Org A ${suffix}`, slug: `org-a-${suffix}` },
        { id: orgBId, name: `Org B ${suffix}`, slug: `org-b-${suffix}` },
        { id: throwawayOrgId, name: `Throwaway ${suffix}`, slug: `throwaway-${suffix}` },
      ],
    });

    await prisma.membership.createMany({
      data: [
        { userId: ownerAId, organizationId: orgAId, role: 'OWNER' },
        { userId: adminAId, organizationId: orgAId, role: 'ADMIN' },
        { userId: memberAId, organizationId: orgAId, role: 'MEMBER' },
        { userId: ownerBId, organizationId: orgBId, role: 'OWNER' },
      ],
    });

    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    if (prisma) {
      await prisma.legalHold.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.retentionRun.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.archivedAuditLog.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.membership.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      await prisma.$disconnect();
    }
  });

  test('enforces authentication, DB-backed OWNER/ADMIN roles, and cross-tenant isolation over HTTP', async () => {
    const unauth = await apiRequest(`/api/v1/organizations/${orgAId}/retention/policy`);
    assert.equal(unauth.status, 401);

    const memberForbidden = await apiRequest(`/api/v1/organizations/${orgAId}/retention/policy`, {
      token: signToken(memberAId, orgAId),
    });
    assert.equal(memberForbidden.status, 403);

    // Owner of Org B with forged orgId=orgAId claim in JWT must still be denied on Org A
    const crossTenant = await apiRequest(`/api/v1/organizations/${orgAId}/retention/runs`, {
      method: 'POST',
      token: signToken(ownerBId, orgAId),
      body: { dryRun: true },
    });
    assert.equal(crossTenant.status, 403);

    const badPagination = await apiRequest(
      `/api/v1/organizations/${orgAId}/retention/runs?page=0`,
      { token: signToken(adminAId) }
    );
    assert.equal(badPagination.status, 400);

    const policyRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/policy`, {
      token: signToken(adminAId),
    });
    assert.equal(policyRes.status, 200);
    assert.equal(policyRes.body.success, true);
    assert.equal(typeof policyRes.body.data.policy.retentionDays, 'number');
    assert.equal(policyRes.body.data.activeHoldsCount, 0);
  });

  test('dry-run, legal holds, atomic PostgreSQL purge, bounded batch retries, and tenant isolation work end-to-end', async () => {
    const orgAOldActive1 = randomUUID();
    const orgAOldActive2 = randomUUID();
    const orgAOldActive3 = randomUUID();
    const orgARecentActive = randomUUID();
    const orgAOldArchived1 = randomUUID();
    const orgAOldArchived2 = randomUUID();
    const orgBOldArchived = randomUUID();

    await prisma.auditLog.createMany({
      data: [
        {
          id: orgAOldActive1,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'TASK_CREATED',
          entityType: 'Task',
          createdAt: daysAgo(120),
        },
        {
          id: orgAOldActive2,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'TASK_CREATED',
          entityType: 'Task',
          createdAt: daysAgo(110),
        },
        {
          id: orgAOldActive3,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'TASK_CREATED',
          entityType: 'Task',
          createdAt: daysAgo(100),
        },
        {
          id: orgARecentActive,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'TASK_UPDATED',
          entityType: 'Task',
          createdAt: daysAgo(5),
        },
      ],
    });

    await prisma.archivedAuditLog.createMany({
      data: [
        {
          id: orgAOldArchived1,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'LEGACY_A1',
          entityType: 'Project',
          originalCreatedAt: daysAgo(500),
          archivedAt: daysAgo(400),
        },
        {
          id: orgAOldArchived2,
          organizationId: orgAId,
          actorId: ownerAId,
          action: 'LEGACY_A2',
          entityType: 'Project',
          originalCreatedAt: daysAgo(490),
          archivedAt: daysAgo(390),
        },
        {
          id: orgBOldArchived,
          organizationId: orgBId,
          actorId: ownerBId,
          action: 'LEGACY_B1',
          entityType: 'Project',
          originalCreatedAt: daysAgo(500),
          archivedAt: daysAgo(400),
        },
      ],
    });

    const ownerAToken = signToken(ownerAId);
    const adminAToken = signToken(adminAId);
    const ownerBToken = signToken(ownerBId);

    // 1. Dry-run reports candidates without mutating AuditLog or ArchivedAuditLog
    const dryRunRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/runs`, {
      method: 'POST',
      token: adminAToken,
      body: { mode: 'FULL', dryRun: true, batchSize: 2 },
    });
    assert.equal(dryRunRes.status, 200);
    assert.equal(dryRunRes.body.data.run.dryRun, true);
    assert.equal(dryRunRes.body.data.preview.wouldArchiveCount, 3);
    assert.equal(dryRunRes.body.data.preview.wouldPurgeCount, 2);
    assert.equal(await prisma.archivedAuditLog.count({ where: { organizationId: orgAId } }), 2);

    // 2. Place org-wide LegalHold on Org A; cross-tenant record hold fails with 404
    const crossHold = await apiRequest(`/api/v1/organizations/${orgAId}/retention/holds`, {
      method: 'POST',
      token: ownerAToken,
      body: { reason: 'Cross-tenant test', targetAuditLogId: orgBOldArchived },
    });
    assert.equal(crossHold.status, 404);

    const orgHoldRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/holds`, {
      method: 'POST',
      token: ownerAToken,
      body: { reason: 'Compliance investigation' },
    });
    assert.equal(orgHoldRes.status, 201);
    const orgHoldId = orgHoldRes.body.data.id;

    // 3. Bounded archival (batchSize=2, maxBatches=1 -> archives 2 of 3) while hold blocks purge
    const firstPassRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/runs`, {
      method: 'POST',
      token: ownerAToken,
      body: { mode: 'FULL', dryRun: false, batchSize: 2, maxBatches: 1 },
    });
    assert.equal(firstPassRes.status, 200);
    assert.equal(firstPassRes.body.data.run.archivedCount, 2);
    assert.equal(firstPassRes.body.data.run.purgedCount, 0);
    assert.equal(firstPassRes.body.data.run.skippedDueToHoldCount, 2);

    // Retry completes remaining 1 active log cleanly without duplicates; purge still blocked by hold
    const retryRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/runs`, {
      method: 'POST',
      token: ownerAToken,
      body: { mode: 'FULL', dryRun: false, batchSize: 2 },
    });
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.data.run.archivedCount, 1);
    assert.equal(retryRes.body.data.run.purgedCount, 0);
    assert.equal(retryRes.body.data.run.skippedDueToHoldCount, 2);

    // Recent Org A active log remains intact
    const recentStillThere = await prisma.auditLog.findUnique({ where: { id: orgARecentActive } });
    assert.ok(recentStillThere);

    // 4. Org A's hold must NOT block Org B from purging
    const orgBRun = await apiRequest(`/api/v1/organizations/${orgBId}/retention/runs`, {
      method: 'POST',
      token: ownerBToken,
      body: { mode: 'PURGE', dryRun: false },
    });
    assert.equal(orgBRun.status, 200);
    assert.equal(orgBRun.body.data.run.purgedCount, 1);
    assert.equal(await prisma.archivedAuditLog.count({ where: { organizationId: orgBId } }), 0);

    // 5. Cross-tenant hold release denied (404)
    const crossRelease = await apiRequest(
      `/api/v1/organizations/${orgBId}/retention/holds/${orgHoldId}/release`,
      { method: 'POST', token: ownerBToken }
    );
    assert.equal(crossRelease.status, 404);

    // 6. Place record-level hold on orgAOldArchived1, release org-wide hold, and run PURGE
    const recordHoldRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/holds`, {
      method: 'POST',
      token: adminAToken,
      body: { reason: 'Preserve single record', targetAuditLogId: orgAOldArchived1 },
    });
    assert.equal(recordHoldRes.status, 201);

    const releaseRes = await apiRequest(
      `/api/v1/organizations/${orgAId}/retention/holds/${orgHoldId}/release`,
      { method: 'POST', token: ownerAToken }
    );
    assert.equal(releaseRes.status, 200);
    assert.equal(releaseRes.body.data.status, 'RELEASED');

    const selectivePurgeRes = await apiRequest(`/api/v1/organizations/${orgAId}/retention/runs`, {
      method: 'POST',
      token: ownerAToken,
      body: { mode: 'PURGE', dryRun: false, batchSize: 10 },
    });
    assert.equal(selectivePurgeRes.status, 200);
    assert.equal(selectivePurgeRes.body.data.run.purgedCount, 1);
    assert.equal(selectivePurgeRes.body.data.run.skippedDueToHoldCount, 1);

    // orgAOldArchived1 kept by record hold; orgAOldArchived2 purged
    assert.ok(await prisma.archivedAuditLog.findUnique({ where: { id: orgAOldArchived1 } }));
    assert.equal(
      await prisma.archivedAuditLog.findUnique({ where: { id: orgAOldArchived2 } }),
      null
    );

    // 7. Paginated runs & holds endpoints return recorded history
    const runsList = await apiRequest(
      `/api/v1/organizations/${orgAId}/retention/runs?page=1&limit=2`,
      { token: adminAToken }
    );
    assert.equal(runsList.status, 200);
    assert.equal(runsList.body.data.items.length, 2);
    assert.equal(runsList.body.data.pagination.total >= 4, true);

    const holdsList = await apiRequest(
      `/api/v1/organizations/${orgAId}/retention/holds?status=ACTIVE`,
      { token: adminAToken }
    );
    assert.equal(holdsList.status, 200);
    assert.equal(holdsList.body.data.items.length, 1);
  });

  test('deleting an organization does not cascade-delete its audit or archived compliance logs', async () => {
    const preservedLogId = randomUUID();
    const preservedArchiveId = randomUUID();

    await prisma.auditLog.create({
      data: {
        id: preservedLogId,
        organizationId: throwawayOrgId,
        action: 'ORG_CREATED',
        entityType: 'Organization',
        entityId: throwawayOrgId,
      },
    });
    await prisma.archivedAuditLog.create({
      data: {
        id: preservedArchiveId,
        organizationId: throwawayOrgId,
        action: 'OLD_EVENT',
        entityType: 'Project',
        originalCreatedAt: daysAgo(200),
        archivedAt: daysAgo(50),
      },
    });

    await prisma.organization.delete({ where: { id: throwawayOrgId } });

    assert.ok(await prisma.auditLog.findUnique({ where: { id: preservedLogId } }));
    assert.ok(await prisma.archivedAuditLog.findUnique({ where: { id: preservedArchiveId } }));
  });
}
