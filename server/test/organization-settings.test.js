import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrganizationService } from '../src/services/organization.service.js';
import { updateOrganizationSchema } from '../src/schemas/organization.schema.js';

const ids = {
  organizationA: '11111111-1111-4111-8111-111111111111',
  organizationB: '22222222-2222-4222-8222-222222222222',
  owner: '33333333-3333-4333-8333-333333333333',
  admin: '44444444-4444-4444-8444-444444444444',
  member: '55555555-5555-4555-8555-555555555555',
  guest: '66666666-6666-4666-8666-666666666666',
};

function seed() {
  const now = new Date('2026-12-10T00:00:00.000Z');
  return {
    organizations: [
      {
        id: ids.organizationA,
        name: 'Acme Engineering',
        slug: 'acme-engineering',
        settings: {
          description: 'Engineering workspace',
          timezone: 'UTC',
          defaultProjectVisibility: 'ORGANIZATION',
          defaultTaskPriority: 'MEDIUM',
          allowMemberProjectCreate: true,
          allowMemberInvites: false,
          requireTaskDueDate: false,
          privateBillingKey: 'must-not-leak',
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: ids.organizationB,
        name: 'Beta Labs',
        slug: 'beta-labs',
        settings: {},
        createdAt: now,
        updatedAt: now,
      },
    ],
    memberships: [
      { userId: ids.owner, organizationId: ids.organizationA, role: 'OWNER' },
      { userId: ids.admin, organizationId: ids.organizationA, role: 'ADMIN' },
      { userId: ids.member, organizationId: ids.organizationA, role: 'MEMBER' },
      { userId: ids.guest, organizationId: ids.organizationA, role: 'GUEST' },
      { userId: ids.owner, organizationId: ids.organizationB, role: 'MEMBER' },
    ],
    auditLogs: [],
  };
}

function createPrismaMock({ failAudit = false } = {}) {
  const state = seed();

  function memberFor(draft, organizationId, userId) {
    return draft.memberships.find((membership) =>
      membership.organizationId === organizationId && membership.userId === userId,
    ) || null;
  }

  function project(organization, userId) {
    const membership = memberFor(state, organization.id, userId);
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      settings: structuredClone(organization.settings),
      createdAt: organization.createdAt,
      updatedAt: organization.updatedAt,
      memberships: membership ? [{ role: membership.role }] : [],
    };
  }

  const prisma = {
    state,
    organization: {
      async findFirst({ where }) {
        const organization = state.organizations.find((candidate) =>
          candidate.id === where.id && memberFor(state, candidate.id, where.memberships.some.userId),
        );
        return organization ? project(organization, where.memberships.some.userId) : null;
      },
    },
    async $transaction(callback) {
      const draft = structuredClone(state);
      const tx = {
        organization: {
          async findFirst({ where }) {
            const userId = where.memberships.some.userId;
            const organization = draft.organizations.find((candidate) =>
              candidate.id === where.id && memberFor(draft, candidate.id, userId),
            );
            if (!organization) return null;
            const membership = memberFor(draft, organization.id, userId);
            return {
              ...organization,
              memberships: membership ? [{ role: membership.role }] : [],
            };
          },
          async update({ where, data }) {
            const organization = draft.organizations.find((candidate) =>
              candidate.id === where.id &&
              memberFor(draft, candidate.id, where.memberships.some.userId)?.role &&
              ['OWNER', 'ADMIN'].includes(memberFor(draft, candidate.id, where.memberships.some.userId).role),
            );
            if (!organization) {
              const error = new Error('Record not found');
              error.code = 'P2025';
              throw error;
            }
            Object.assign(organization, data, { updatedAt: new Date('2026-12-10T01:00:00.000Z') });
            return {
              id: organization.id,
              name: organization.name,
              slug: organization.slug,
              settings: structuredClone(organization.settings),
              createdAt: organization.createdAt,
              updatedAt: organization.updatedAt,
            };
          },
        },
        auditLog: {
          async create({ data }) {
            if (failAudit) throw new Error('Audit store unavailable');
            const record = { id: `audit-${draft.auditLogs.length + 1}`, ...data };
            draft.auditLogs.push(record);
            return record;
          },
        },
      };

      const result = await callback(tx);
      state.organizations = draft.organizations;
      state.auditLogs = draft.auditLogs;
      return result;
    },
  };

  return prisma;
}

test('member can read own organization without leaking unknown settings', async () => {
  const prisma = createPrismaMock();
  const service = createOrganizationService(prisma);
  const organization = await service.getOrganization({
    organizationId: ids.organizationA,
    userId: ids.member,
  });

  assert.equal(organization.role, 'MEMBER');
  assert.equal(organization.name, 'Acme Engineering');
  assert.equal(organization.settings.timezone, 'UTC');
  assert.equal('privateBillingKey' in organization.settings, false);
});

test('cross-tenant organization reads return 404', async () => {
  const prisma = createPrismaMock();
  const service = createOrganizationService(prisma);

  await assert.rejects(
    () => service.getOrganization({ organizationId: ids.organizationB, userId: ids.owner }),
    (error) => error.statusCode === 404 && error.code === 'ORGANIZATION_NOT_FOUND',
  );
});

test('OWNER can update name and partial settings with atomic audit entry', async () => {
  const prisma = createPrismaMock();
  const service = createOrganizationService(prisma);
  const result = await service.updateOrganization({
    organizationId: ids.organizationA,
    userId: ids.owner,
    payload: {
      name: 'Acme Platform',
      settings: { timezone: 'Asia/Kolkata', allowMemberInvites: true },
    },
  });

  assert.equal(result.name, 'Acme Platform');
  assert.equal(result.settings.timezone, 'Asia/Kolkata');
  assert.equal(result.settings.allowMemberInvites, true);
  assert.equal(result.settings.allowMemberProjectCreate, true);
  assert.equal('privateBillingKey' in result.settings, false);
  assert.equal(prisma.state.auditLogs.length, 1);
  assert.equal(prisma.state.auditLogs[0].action, 'ORGANIZATION_UPDATED');
  assert.deepEqual(prisma.state.auditLogs[0].metadata.updatedFields, ['name', 'settings']);
});

test('ADMIN can update settings; ordinary MEMBER and GUEST cannot', async () => {
  const prisma = createPrismaMock();
  const service = createOrganizationService(prisma);
  const updated = await service.updateOrganization({
    organizationId: ids.organizationA,
    userId: ids.admin,
    payload: { name: 'Admin Updated' },
  });
  assert.equal(updated.name, 'Admin Updated');

  for (const userId of [ids.member, ids.guest]) {
    await assert.rejects(
      () => service.updateOrganization({
        organizationId: ids.organizationA,
        userId,
        payload: { name: 'Unauthorized' },
      }),
      (error) => error.statusCode === 403 && error.code === 'FORBIDDEN',
    );
  }
  assert.equal(prisma.state.auditLogs.length, 1);
});

test('update is rolled back if audit log persistence fails', async () => {
  const prisma = createPrismaMock({ failAudit: true });
  const service = createOrganizationService(prisma);

  await assert.rejects(
    () => service.updateOrganization({
      organizationId: ids.organizationA,
      userId: ids.owner,
      payload: { name: 'Must Roll Back' },
    }),
    /Audit store unavailable/,
  );
  assert.equal(prisma.state.organizations[0].name, 'Acme Engineering');
  assert.equal(prisma.state.auditLogs.length, 0);
});

test('update schema rejects mass assignment, unsafe settings, and empty payloads', () => {
  assert.equal(updateOrganizationSchema.safeParse({}).success, false);
  assert.equal(updateOrganizationSchema.safeParse({ name: 'Valid Name', slug: 'hijack' }).success, false);
  assert.equal(
    updateOrganizationSchema.safeParse({ settings: { billingPlan: 'FREE' } }).success,
    false,
  );
  assert.equal(updateOrganizationSchema.safeParse({ settings: { timezone: 'Mars/Olympus_Mons' } }).success, false);
  assert.equal(updateOrganizationSchema.safeParse({ settings: { allowMemberInvites: 'yes' } }).success, false);
  assert.equal(updateOrganizationSchema.safeParse({ name: 'Valid Name' }).success, true);
});
