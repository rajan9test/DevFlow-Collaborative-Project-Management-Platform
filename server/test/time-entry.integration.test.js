import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';

// Runs only against a disposable database, so a developer's DATABASE_URL is never written to.
const databaseUrl = process.env.TEST_DATABASE_URL;

describe(
  'time entries over HTTP and PostgreSQL',
  { skip: !databaseUrl && 'TEST_DATABASE_URL is not set' },
  () => {
    let db;
    let server;
    let baseUrl;
    const users = {};
    const orgA = {};
    const orgB = {};

    const tokenFor = (user) =>
      jwt.sign({}, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        subject: user.id,
        expiresIn: '5m',
      });

    async function api(user, method, path, body) {
      const response = await fetch(`${baseUrl}/api/v1${path}`, {
        method,
        headers: {
          ...(user ? { authorization: `Bearer ${tokenFor(user)}` } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    }

    const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

    before(async () => {
      // Point the app's Prisma client at the test database before it is loaded.
      process.env.DATABASE_URL = databaseUrl;
      process.env.JWT_SECRET ||= randomUUID() + randomUUID();
      const [{ prisma }, { default: app }] = await Promise.all([
        import('../src/config/database.js'),
        import('../src/app.js'),
      ]);
      db = prisma;

      const suffix = randomUUID();
      for (const name of ['alice', 'carol', 'admin', 'bob']) {
        users[name] = await db.user.create({
          data: { name, email: `${name}-${suffix}@example.test`, passwordHash: 'not-used' },
        });
      }

      // Org A: alice and carol are members, admin is an ADMIN. Org B: bob only.
      for (const [org, label, members] of [
        [
          orgA,
          'a',
          [
            ['alice', 'MEMBER'],
            ['carol', 'MEMBER'],
            ['admin', 'ADMIN'],
          ],
        ],
        [orgB, 'b', [['bob', 'MEMBER']]],
      ]) {
        const organization = await db.organization.create({
          data: {
            name: `Org ${label}`,
            slug: `org-${label}-${suffix}`,
            memberships: {
              create: members.map(([name, role]) => ({ userId: users[name].id, role })),
            },
            projects: { create: { name: `Project ${label}` } },
          },
          include: { projects: true },
        });
        org.id = organization.id;
        org.projectId = organization.projects[0].id;
        org.tasks = [];
        for (const title of ['First task', 'Second task']) {
          const task = await db.task.create({
            data: { projectId: org.projectId, title, creatorId: users[members[0][0]].id },
          });
          org.tasks.push(task.id);
        }
      }

      server = app.listen(0, '127.0.0.1');
      await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (!db) return;
      // Organizations cascade to projects, tasks and entries; then remove the users.
      await db.organization.deleteMany({
        where: { id: { in: [orgA.id, orgB.id].filter(Boolean) } },
      });
      await db.user.deleteMany({
        where: { id: { in: Object.values(users).map((user) => user.id) } },
      });
      await db.$disconnect();
    });

    test('requires authentication', async () => {
      const { status } = await api(
        null,
        'GET',
        `/organizations/${orgA.id}/tasks/${orgA.tasks[0]}/time-entries`
      );
      assert.equal(status, 401);
    });

    test('concurrent timer starts leave exactly one running timer', async () => {
      const path = `/organizations/${orgA.id}/tasks/${orgA.tasks[0]}/time-entries/start`;
      const results = await Promise.all(
        Array.from({ length: 5 }, () => api(users.alice, 'POST', path))
      );

      const statuses = results.map((result) => result.status).sort();
      assert.deepEqual(statuses, [201, 409, 409, 409, 409]);
      assert.equal(
        await db.timeEntry.count({ where: { userId: users.alice.id, endedAt: null } }),
        1
      );

      // Starting on another task is also blocked while the timer runs.
      const other = await api(
        users.alice,
        'POST',
        `/organizations/${orgA.id}/tasks/${orgA.tasks[1]}/time-entries/start`
      );
      assert.equal(other.status, 409);

      const entry = results.find((result) => result.status === 201).body.data;
      const stopped = await api(
        users.alice,
        'POST',
        `/organizations/${orgA.id}/time-entries/${entry.id}/stop`
      );
      assert.equal(stopped.status, 200);
      assert.ok(stopped.body.data.endedAt);
      assert.equal(typeof stopped.body.data.durationSeconds, 'number');

      const again = await api(
        users.alice,
        'POST',
        `/organizations/${orgA.id}/time-entries/${entry.id}/stop`
      );
      assert.equal(again.status, 409);
    });

    test('concurrent stops of the same timer succeed only once', async () => {
      const started = await api(
        users.carol,
        'POST',
        `/organizations/${orgA.id}/tasks/${orgA.tasks[0]}/time-entries/start`
      );
      assert.equal(started.status, 201);

      const path = `/organizations/${orgA.id}/time-entries/${started.body.data.id}/stop`;
      const results = await Promise.all(
        Array.from({ length: 3 }, () => api(users.carol, 'POST', path))
      );
      assert.deepEqual(results.map((result) => result.status).sort(), [200, 409, 409]);
    });

    test('overlapping manual entries for the same user are rejected', async () => {
      const path = `/organizations/${orgA.id}/tasks/${orgA.tasks[1]}/time-entries`;
      const first = await api(users.carol, 'POST', path, {
        startedAt: minutesAgo(300),
        durationSeconds: 3600,
      });
      assert.equal(first.status, 201);

      const overlapping = await api(users.carol, 'POST', path, {
        startedAt: minutesAgo(270),
        durationSeconds: 600,
      });
      assert.equal(overlapping.status, 409);

      // Another user may log the same time window.
      const otherUser = await api(users.admin, 'POST', path, {
        startedAt: minutesAgo(270),
        durationSeconds: 600,
      });
      assert.equal(otherUser.status, 201);
    });

    test('durations are validated by the server', async () => {
      const path = `/organizations/${orgA.id}/tasks/${orgA.tasks[1]}/time-entries`;
      for (const body of [
        { startedAt: minutesAgo(600), durationSeconds: -60 },
        { startedAt: minutesAgo(600), durationSeconds: 0 },
        { startedAt: minutesAgo(600), durationSeconds: 86_401 },
        { startedAt: minutesAgo(5), durationSeconds: 3600 },
      ]) {
        const { status } = await api(users.alice, 'POST', path, body);
        assert.equal(status, 400, JSON.stringify(body));
      }
    });

    test('only the author or an organization admin can edit and delete an entry', async () => {
      const created = await api(
        users.alice,
        'POST',
        `/organizations/${orgA.id}/tasks/${orgA.tasks[1]}/time-entries`,
        { startedAt: minutesAgo(1000), durationSeconds: 1200 }
      );
      assert.equal(created.status, 201);
      const entryPath = `/organizations/${orgA.id}/time-entries/${created.body.data.id}`;

      assert.equal((await api(users.carol, 'PATCH', entryPath, { note: 'not mine' })).status, 403);
      assert.equal((await api(users.carol, 'DELETE', entryPath)).status, 403);

      const ownEdit = await api(users.alice, 'PATCH', entryPath, { durationSeconds: 1800 });
      assert.equal(ownEdit.status, 200);
      assert.equal(ownEdit.body.data.durationSeconds, 1800);

      assert.equal((await api(users.admin, 'PATCH', entryPath, { note: 'Corrected' })).status, 200);
      assert.equal((await api(users.admin, 'DELETE', entryPath)).status, 204);
      assert.equal(await db.timeEntry.count({ where: { id: created.body.data.id } }), 0);
    });

    test('members of another organization cannot see or change entries', async () => {
      const created = await api(
        users.alice,
        'POST',
        `/organizations/${orgA.id}/tasks/${orgA.tasks[1]}/time-entries`,
        { startedAt: minutesAgo(2000), durationSeconds: 60 }
      );
      const entryId = created.body.data.id;
      const taskA = orgA.tasks[1];

      // Using Org A in the URL: bob is not a member there.
      for (const [method, path] of [
        ['GET', `/organizations/${orgA.id}/tasks/${taskA}/time-entries`],
        ['GET', `/organizations/${orgA.id}/projects/${orgA.projectId}/time-summary`],
        ['PATCH', `/organizations/${orgA.id}/time-entries/${entryId}`],
      ]) {
        const { status } = await api(
          users.bob,
          method,
          path,
          method === 'PATCH' ? { note: 'x' } : undefined
        );
        assert.equal(status, 403, `${method} ${path}`);
      }

      // Using his own Org B in the URL with Org A's ids: nothing is found.
      for (const [method, path, body] of [
        ['POST', `/organizations/${orgB.id}/tasks/${taskA}/time-entries/start`],
        [
          'POST',
          `/organizations/${orgB.id}/tasks/${taskA}/time-entries`,
          { startedAt: minutesAgo(3000), durationSeconds: 60 },
        ],
        ['GET', `/organizations/${orgB.id}/tasks/${taskA}/time-entries`],
        ['GET', `/organizations/${orgB.id}/tasks/${taskA}/time-summary`],
        ['GET', `/organizations/${orgB.id}/projects/${orgA.projectId}/time-summary`],
        ['POST', `/organizations/${orgB.id}/time-entries/${entryId}/stop`],
        ['PATCH', `/organizations/${orgB.id}/time-entries/${entryId}`, { note: 'x' }],
        ['DELETE', `/organizations/${orgB.id}/time-entries/${entryId}`],
      ]) {
        const { status } = await api(users.bob, method, path, body);
        assert.equal(status, 404, `${method} ${path}`);
      }

      assert.equal(await db.timeEntry.count({ where: { userId: users.bob.id } }), 0);
      const untouched = await db.timeEntry.findUnique({ where: { id: entryId } });
      assert.equal(untouched.note, null);
    });

    test('task and project totals match the recorded entries', async () => {
      // A fresh task in Org B keeps this test independent of the others.
      const task = await db.task.create({
        data: { projectId: orgB.projectId, title: 'Totals', creatorId: users.bob.id },
      });
      const otherTask = orgB.tasks[0];

      for (const [taskId, startedAt, durationSeconds] of [
        [task.id, minutesAgo(600), 600],
        [task.id, minutesAgo(500), 1200],
        [task.id, minutesAgo(400), 1800],
        [otherTask, minutesAgo(300), 900],
      ]) {
        const { status } = await api(
          users.bob,
          'POST',
          `/organizations/${orgB.id}/tasks/${taskId}/time-entries`,
          {
            startedAt,
            durationSeconds,
          }
        );
        assert.equal(status, 201);
      }

      // A running timer is not counted until it stops.
      await api(users.bob, 'POST', `/organizations/${orgB.id}/tasks/${task.id}/time-entries/start`);

      const taskSummary = await api(
        users.bob,
        'GET',
        `/organizations/${orgB.id}/tasks/${task.id}/time-summary`
      );
      assert.deepEqual(taskSummary.body.data, {
        taskId: task.id,
        totalSeconds: 3600,
        entryCount: 3,
      });

      const projectSummary = await api(
        users.bob,
        'GET',
        `/organizations/${orgB.id}/projects/${orgB.projectId}/time-summary`
      );
      assert.equal(projectSummary.body.data.totalSeconds, 4500);
      assert.equal(projectSummary.body.data.entryCount, 4);

      const list = await api(
        users.bob,
        'GET',
        `/organizations/${orgB.id}/tasks/${task.id}/time-entries?limit=2`
      );
      assert.equal(list.status, 200);
      assert.equal(list.body.data.items.length, 2);
      assert.equal(list.body.data.pagination.total, 4);
    });
  }
);
