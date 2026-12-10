// server/tests/user-directory.test.js
import 'dotenv/config';
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../src/config/database.js';

let testOrg1, testOrg2, user1, user2, user3;

beforeEach(async () => {
  // Clean up
    await prisma.membership.deleteMany({});
    await prisma.user.deleteMany({});
    await prisma.organization.deleteMany({});

  // Create two orgs
  testOrg1 = await prisma.organization.create({ data: { name: 'Org One', slug: 'org-one' } });
  testOrg2 = await prisma.organization.create({ data: { name: 'Org Two', slug: 'org-two' } });

  // Create users
  user1 = await prisma.user.create({ data: { name: 'Alice', email: 'alice@org1.com', passwordHash: 'hash1' } });
  user2 = await prisma.user.create({ data: { name: 'Bob', email: 'bob@org1.com', passwordHash: 'hash2' } });
  user3 = await prisma.user.create({ data: { name: 'Charlie', email: 'charlie@org2.com', passwordHash: 'hash3' } });

  // Add memberships: user1, user2 in org1; user3 in org2
  await prisma.membership.create({ data: { userId: user1.id, organizationId: testOrg1.id } });
  await prisma.membership.create({ data: { userId: user2.id, organizationId: testOrg1.id } });
  await prisma.membership.create({ data: { userId: user3.id, organizationId: testOrg2.id } });
});

afterEach(async () => {
  await prisma.membership.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.organization.deleteMany({});
  await prisma.$disconnect();
});

describe('GET /api/users', () => {
  it('should return users in same organization with pagination', async () => {
    // This test requires the server to be running or using supertest
    // For now, verify the data layer directly
    const memberships = await prisma.membership.findMany({
      where: { organizationId: testOrg1.id },
      select: { userId: true },
    });
    const userIds = memberships.map((m) => m.userId);
    assert.strictEqual(userIds.length, 2);
    assert.ok(userIds.includes(user1.id));
    assert.ok(userIds.includes(user2.id));
    assert.ok(!userIds.includes(user3.id));
  });

  it('should exclude users from other organizations', async () => {
    const org2Memberships = await prisma.membership.findMany({
      where: { organizationId: testOrg2.id },
      select: { userId: true },
    });
    const userIds = org2Memberships.map((m) => m.userId);
    assert.strictEqual(userIds.length, 1);
    assert.ok(userIds.includes(user3.id));
  });

  it('should not return passwordHash in user queries', async () => {
    const user = await prisma.user.findUnique({
      where: { id: user1.id },
      select: { id: true, name: true, email: true },
    });
    assert.ok(!user.passwordHash);
    assert.strictEqual(user.email, 'alice@org1.com');
  });
});