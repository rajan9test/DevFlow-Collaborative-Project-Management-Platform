/**
 * End-to-end test against a real PostgreSQL database, proving the Prisma
 * transaction commits and rolls back as intended.
 *
 * Skipped unless TEST_DATABASE_URL is set. Prepare the database once with:
 *   DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
 */
import './helpers/setup-env.js';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { startServer, signToken, postDeactivate, buildTestApp } from './helpers/http.js';

const url = process.env.TEST_DATABASE_URL;

describe(
  'account deactivation with PostgreSQL',
  { skip: !url && 'TEST_DATABASE_URL not set' },
  () => {
    const run = randomUUID().slice(0, 8);
    const ids = { users: [], orgs: [] };
    let db;
    let server;

    const createUser = async (label) => {
      const user = await db.user.create({
        data: { name: label, email: `${label}-${run}@example.test`, passwordHash: 'x' },
      });
      ids.users.push(user.id);
      return user;
    };
    const createOrg = async (label, members) => {
      const org = await db.organization.create({
        data: { name: label, slug: `${label}-${run}`, memberships: { create: members } },
      });
      ids.orgs.push(org.id);
      return org;
    };

    before(async () => {
      db = new PrismaClient({ datasourceUrl: url });
      server = await startServer(buildTestApp(db));
    });

    after(async () => {
      // Deleting organizations cascades to memberships, projects and tasks.
      await db.organization.deleteMany({ where: { id: { in: ids.orgs } } });
      await db.user.deleteMany({ where: { id: { in: ids.users } } });
      await server.close();
      await db.$disconnect();
    });

    it('commits all changes and blocks the token afterwards', async () => {
      const alice = await createUser('alice');
      const bob = await createUser('bob');
      const org = await createOrg('acme', [
        { userId: alice.id, role: 'MEMBER' },
        { userId: bob.id, role: 'OWNER' },
      ]);
      const project = await db.project.create({ data: { organizationId: org.id, name: 'Web' } });
      const open = await db.task.create({
        data: { projectId: project.id, title: 'open', creatorId: bob.id, assigneeId: alice.id },
      });
      const done = await db.task.create({
        data: {
          projectId: project.id,
          title: 'done',
          status: 'DONE',
          creatorId: bob.id,
          assigneeId: alice.id,
        },
      });
      const bobs = await db.task.create({
        data: { projectId: project.id, title: 'bob', creatorId: alice.id, assigneeId: bob.id },
      });
      const deleted = await db.task.create({
        data: {
          projectId: project.id,
          title: 'deleted',
          creatorId: bob.id,
          assigneeId: alice.id,
          deletedAt: new Date(),
          deletedById: bob.id,
        },
      });

      const token = signToken(alice.id);
      const res = await postDeactivate(server.baseUrl, {
        token,
        body: { confirmation: 'DEACTIVATE' },
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.data.membershipsRemoved, 1);
      assert.equal(res.body.data.tasksUnassigned, 1);

      const stored = await db.user.findUnique({ where: { id: alice.id } });
      assert.equal(stored.isActive, false);
      assert.ok(stored.deactivatedAt instanceof Date);
      assert.equal(await db.membership.count({ where: { userId: alice.id } }), 0);
      assert.equal(await db.membership.count({ where: { userId: bob.id } }), 1);
      assert.equal((await db.task.findUnique({ where: { id: open.id } })).assigneeId, null);
      assert.equal((await db.task.findUnique({ where: { id: done.id } })).assigneeId, alice.id);
      assert.equal((await db.task.findUnique({ where: { id: bobs.id } })).creatorId, alice.id);
      assert.equal((await db.task.findUnique({ where: { id: deleted.id } })).assigneeId, alice.id); // history kept

      const again = await postDeactivate(server.baseUrl, {
        token,
        body: { confirmation: 'DEACTIVATE' },
      });
      assert.equal(again.status, 401);
      assert.equal(again.body.code, 'UNAUTHENTICATED');
      assert.match(again.body.message, /deactivated/i);
    });

    it('rolls back the whole transaction for a sole owner', async () => {
      const dave = await createUser('dave');
      const erin = await createUser('erin');
      const org = await createOrg('initech', [
        { userId: dave.id, role: 'OWNER' },
        { userId: erin.id, role: 'MEMBER' },
      ]);
      const project = await db.project.create({ data: { organizationId: org.id, name: 'TPS' } });
      const task = await db.task.create({
        data: { projectId: project.id, title: 't', creatorId: erin.id, assigneeId: dave.id },
      });

      const res = await postDeactivate(server.baseUrl, {
        token: signToken(dave.id),
        body: { confirmation: 'DEACTIVATE' },
      });

      assert.equal(res.status, 409);
      assert.equal(
        res.body.message,
        `Transfer ownership of these organizations before deactivating your account: ${org.name}`
      );
      const stored = await db.user.findUnique({ where: { id: dave.id } });
      assert.equal(stored.isActive, true); // step 1 was rolled back
      assert.equal(stored.deactivatedAt, null);
      assert.equal(await db.membership.count({ where: { userId: dave.id } }), 1);
      assert.equal((await db.task.findUnique({ where: { id: task.id } })).assigneeId, dave.id);
    });

    it('handles two simultaneous requests safely (exactly one succeeds)', async () => {
      const frank = await createUser('frank');
      const grace = await createUser('grace');
      await createOrg('solo', [
        { userId: frank.id, role: 'MEMBER' },
        { userId: grace.id, role: 'OWNER' },
      ]);

      // Call the service directly twice in parallel (the HTTP layer would reject the
      // second once the first has committed, so this exercises the row lock itself).
      const { deactivateAccount } = await import('../src/services/users.service.js');
      const results = await Promise.allSettled([
        deactivateAccount(db, frank.id),
        deactivateAccount(db, frank.id),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.equal(rejected[0].reason.code, 'ALREADY_DEACTIVATED');
    });

    it('never leaves an organization without an owner when both co-owners deactivate concurrently', async () => {
      const { deactivateAccount } = await import('../src/services/users.service.js');
      const ROUNDS = 15; // repeat to give the race many chances to appear

      for (let round = 0; round < ROUNDS; round += 1) {
        const ownerA = await createUser(`owner-a-${round}`);
        const ownerB = await createUser(`owner-b-${round}`);
        const member = await createUser(`member-${round}`);
        const org = await createOrg(`coowned-${round}`, [
          { userId: ownerA.id, role: 'OWNER' },
          { userId: ownerB.id, role: 'OWNER' },
          { userId: member.id, role: 'MEMBER' },
        ]);

        const results = await Promise.allSettled([
          deactivateAccount(db, ownerA.id),
          deactivateAccount(db, ownerB.id),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        assert.equal(
          fulfilled.length,
          1,
          `round ${round}: exactly one co-owner should be deactivated`
        );
        assert.equal(rejected.length, 1, `round ${round}: the other must be refused`);
        assert.equal(
          rejected[0].reason.code,
          'SOLE_OWNER',
          `round ${round}: got ${rejected[0].reason.code || rejected[0].reason.message}`
        );
        const owners = await db.membership.count({
          where: { organizationId: org.id, role: 'OWNER' },
        });
        assert.equal(owners, 1, `round ${round}: organization must keep exactly one owner`);
      }
    });
  }
);
