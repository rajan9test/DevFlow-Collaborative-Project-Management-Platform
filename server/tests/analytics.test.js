import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsController } from '../src/controllers/analytics.controller.js';

function response() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

function makePrisma({ member = true } = {}) {
  const calls = [];
  return {
    calls,
    membership: { findUnique: async (args) => { calls.push(['membership', args]); return member ? { id: 'membership-1' } : null; } },
    project: {
      count: async ({ where }) => where.status ? 1 : 2,
      findMany: async () => [{ id: 'p1', name: 'Project One', status: 'ACTIVE' }],
    },
    task: {
      count: async ({ where }) => where.status === 'DONE' ? 3 : where.dueDate ? 1 : 8,
      groupBy: async ({ by, where }) => {
        calls.push(['task.groupBy', { by, where }]);
        if (by.includes('projectId')) return [{ status: 'DONE', _count: { _all: 2 } }, { status: 'TODO', _count: { _all: 2 } }];
        return [{ status: 'DONE', _count: { _all: 3 } }, { status: 'TODO', _count: { _all: 5 } }];
      },
    },
    auditLog: { findMany: async () => [{ id: 'a1', action: 'TASK_CREATED', entityId: 't1', metadata: {}, createdAt: new Date('2026-12-10T12:00:00Z'), actor: { name: 'Ada' } }] },
  };
}

test('analytics summary returns tenant-scoped KPIs, status counts, project progress and recent activity', async () => {
  const prisma = makePrisma();
  const { getOrganizationSummary } = createAnalyticsController({ prisma, now: () => new Date('2026-12-11T12:00:00Z') });
  const res = response();
  let nextError;
  await getOrganizationSummary({ params: { organizationId: 'org-1' }, user: { id: 'user-1' } }, res, (error) => { nextError = error; });
  assert.equal(nextError, undefined);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.metrics.projects, 2);
  assert.equal(res.body.data.metrics.completedTasks, 3);
  assert.equal(res.body.data.projects[0].progress, 50);
  assert.equal(res.body.data.recentActivity[0].actorName, 'Ada');
  assert.equal(res.body.data.weeklyActivity.length, 7);
  assert.ok(prisma.calls.some(([name, args]) => name === 'membership' && args.where.userId_organizationId.organizationId === 'org-1'));
});

test('analytics summary conceals organizations the caller does not belong to', async () => {
  const { getOrganizationSummary } = createAnalyticsController({ prisma: makePrisma({ member: false }) });
  const res = response();
  let nextError;
  await getOrganizationSummary({ params: { organizationId: 'other-org' }, user: { id: 'user-1' } }, res, (error) => { nextError = error; });
  assert.equal(nextError?.statusCode, 404);
  assert.equal(res.body, null);
});

test('analytics summary rejects requests without an authenticated user', async () => {
  const { getOrganizationSummary } = createAnalyticsController({ prisma: makePrisma() });
  const res = response();
  let nextError;
  await getOrganizationSummary({ params: { organizationId: 'org-1' } }, res, (error) => { nextError = error; });
  assert.equal(nextError?.statusCode, 401);
});
