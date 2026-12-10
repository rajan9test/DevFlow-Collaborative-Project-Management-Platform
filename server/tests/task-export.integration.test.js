
import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

const enabled = process.env.RUN_EXPORT_INTEGRATION === '1';

test(
  'CSV export HTTP and PostgreSQL integration',
  { skip: !enabled, timeout: 60000 },
  async (t) => {
    const databaseUrl = new URL(process.env.DATABASE_URL);

    // Protect other databases from test operations.
    assert.equal(databaseUrl.hostname, 'localhost');
    assert.equal(databaseUrl.port, '5433');
    assert.equal(databaseUrl.pathname, '/devflow');

    const { prisma } = await import(
      '../src/config/database.js'
    );

    const { default: app } = await import(
      '../src/app.js'
    );

    const userIds = [];
    const organizationIds = [];
    let server;

    try {
      const suffix = randomUUID();

      const createUser = async (label) => {
        const user = await prisma.user.create({
          data: {
            name: `Integration User ${label}`,
            email: `export-${label}-${suffix}@example.com`,
            passwordHash: 'integration-test-only',
          },
        });

        userIds.push(user.id);
        return user;
      };

      const createOrganization = async (label) => {
        const organization =
          await prisma.organization.create({
            data: {
              name: `Integration Organization ${label}`,
              slug: `export-${label}-${suffix}`,
            },
          });

        organizationIds.push(organization.id);
        return organization;
      };

      const userA = await createUser('a');
      const userB = await createUser('b');
      const guest = await createUser('guest');

      const orgA = await createOrganization('a');
      const orgB = await createOrganization('b');

      await prisma.membership.createMany({
        data: [
          {
            userId: userA.id,
            organizationId: orgA.id,
            role: 'OWNER',
          },
          {
            userId: userB.id,
            organizationId: orgB.id,
            role: 'OWNER',
          },
          {
            userId: guest.id,
            organizationId: orgA.id,
            role: 'GUEST',
          },
        ],
      });

      const projectA = await prisma.project.create({
        data: {
          name: 'Integration Project A',
          organizationId: orgA.id,
        },
      });

      const projectB = await prisma.project.create({
        data: {
          name: 'Integration Project B',
          organizationId: orgB.id,
        },
      });

      await prisma.task.createMany({
        data: [
          {
            title: 'Public test task',
            projectId: projectA.id,
            creatorId: userA.id,
            status: 'TODO',
            priority: 'HIGH',
          },
          {
            title: '=SUM(1,2)',
            projectId: projectA.id,
            creatorId: userA.id,
            status: 'TODO',
            priority: 'LOW',
          },
          {
            title: 'Completed task',
            projectId: projectA.id,
            creatorId: userA.id,
            status: 'DONE',
          },
          {
            title: 'Deleted task',
            projectId: projectA.id,
            creatorId: userA.id,
            deletedAt: new Date(),
          },
          {
            title: 'Private tenant task',
            projectId: projectB.id,
            creatorId: userB.id,
          },
        ],
      });

      const signToken = (userId, claims = {}) =>
        jwt.sign(
          { ...claims, sub: userId },
          process.env.JWT_SECRET,
          {
            algorithm: 'HS256',
            expiresIn: '15m',
          },
        );

      const tokenA = signToken(userA.id);
      const guestToken = signToken(guest.id);

      // Start a separate HTTP server on a free port.
      server = await new Promise((resolve, reject) => {
        const instance = app.listen(
          0,
          '127.0.0.1',
          () => resolve(instance),
        );

        instance.once('error', reject);
      });

      const base =
        `http://127.0.0.1:${server.address().port}` +
        '/api/v1/projects';

      const request = (
        projectId,
        token,
        query = '',
      ) =>
        fetch(
          `${base}/${projectId}/tasks/export${query}`,
          {
            headers: token
              ? { Authorization: `Bearer ${token}` }
              : {},
          },
        );

      await t.test('rejects missing JWT', async () => {
        const response = await request(projectA.id);
        assert.equal(response.status, 401);
        await response.text();
      });

      await t.test('rejects invalid JWT', async () => {
        const response = await request(
          projectA.id,
          'invalid-token',
        );

        assert.equal(response.status, 401);
        await response.text();
      });

      await t.test('exports authorized tasks', async () => {
        const response = await request(
          projectA.id,
          tokenA,
        );

        assert.equal(response.status, 200);

        assert.match(
          response.headers.get('content-type'),
          /text\/csv/,
        );

        assert.match(
          response.headers.get('content-disposition'),
          /attachment/,
        );

        assert.equal(
          response.headers.get('cache-control'),
          'no-store',
        );

        const csv = await response.text();

        assert.ok(csv.includes('Public test task'));
        assert.ok(csv.includes('Completed task'));
        assert.ok(!csv.includes('Deleted task'));
        assert.ok(!csv.includes('Private tenant task'));
        assert.ok(!csv.includes('passwordHash'));
      });

      await t.test('blocks cross-tenant export', async () => {
        const response = await request(
          projectB.id,
          tokenA,
        );

        assert.equal(response.status, 404);
        await response.text();
      });

      await t.test('ignores JWT organization claims', async () => {
        const forgedOrgClaim = signToken(userA.id, {
          orgId: orgB.id,
        });

        const response = await request(
          projectB.id,
          forgedOrgClaim,
        );

        assert.equal(response.status, 404);
        await response.text();
      });

      await t.test('rejects insufficient roles', async () => {
        const response = await request(
          projectA.id,
          guestToken,
        );

        assert.equal(response.status, 403);
        await response.text();
      });

      await t.test('rejects sensitive fields', async () => {
        const response = await request(
          projectA.id,
          tokenA,
          '?fields=passwordHash',
        );

        assert.equal(response.status, 400);
        await response.text();
      });

      await t.test('rejects duplicate fields', async () => {
        const response = await request(
          projectA.id,
          tokenA,
          '?fields=title,title',
        );

        assert.equal(response.status, 400);
        await response.text();
      });

      await t.test('applies status filter', async () => {
        const response = await request(
          projectA.id,
          tokenA,
          '?fields=title,status&status=TODO',
        );

        assert.equal(response.status, 200);

        const csv = await response.text();

        assert.ok(csv.startsWith('"title","status"'));
        assert.ok(csv.includes('Public test task'));
        assert.ok(!csv.includes('Completed task'));
      });

      await t.test('neutralizes CSV injection', async () => {
        const response = await request(
          projectA.id,
          tokenA,
          '?fields=title',
        );

        assert.equal(response.status, 200);

        const csv = await response.text();

        assert.ok(csv.includes("'=SUM(1,2)"));
      });

      await t.test('exports multiple database batches', async () => {
        const count = 250;

        await prisma.task.createMany({
          data: Array.from(
            { length: count },
            (_, index) => ({
              title: `Batch task ${index + 1}`,
              projectId: projectA.id,
              creatorId: userA.id,
              status: 'BATCH_TEST',
            }),
          ),
        });

        const response = await request(
          projectA.id,
          tokenA,
          '?fields=title&status=BATCH_TEST',
        );

        assert.equal(response.status, 200);

        const csv = await response.text();

        const rows = csv
          .trimEnd()
          .split('\r\n')
          .slice(1);

        assert.equal(rows.length, count);
        assert.equal(new Set(rows).size, count);
      });
    } finally {
      try {
        if (server) {
          await new Promise((resolve) =>
            server.close(resolve),
          );
        }
      } finally {
        try {
          await prisma.organization.deleteMany({
            where: {
              id: { in: organizationIds },
            },
          });

          await prisma.user.deleteMany({
            where: {
              id: { in: userIds },
            },
          });
        } finally {
          await prisma.$disconnect();
        }
      }
    }
  },
);
