/**
 * Project and task API integration tests (issue #77).
 *
 * These tests drive the real Express app (`src/app.js`) over HTTP and cover
 * CRUD, validation, authentication, role permissions and tenant isolation for
 * the project and task endpoints under /api/v1.
 *
 * - The "authentication" suite needs no database: requests without a valid
 *   token are rejected by requireAuth before Prisma is used.
 * - The PostgreSQL suite is skipped unless TEST_DATABASE_URL is set. Prepare
 *   the database once with:
 *     DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
 *   Fixtures use random ids and are deleted again after the run.
 */
import './helpers/setup-env.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { startServer } from './helpers/http.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;

// Imported after DATABASE_URL is set so Prisma connects to the test database.
const { default: app } = await import('../src/app.js');
const { prisma } = await import('../src/config/database.js');

let server;

before(async () => {
  server = await startServer(app);
});

after(async () => {
  await server?.close();
  await prisma.$disconnect();
});

function signToken(userId, { secret = process.env.JWT_SECRET, payload = {}, ...options } = {}) {
  return jwt.sign(payload, secret, {
    subject: userId,
    algorithm: 'HS256',
    expiresIn: '1h',
    ...options,
  });
}

async function api(method, path, { token, body, headers = {} } = {}) {
  const response = await fetch(`${server.baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

function assertValidationError(response, field) {
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.equal(response.body.success, false);
  assert.equal(response.body.message, 'Validation failed');
  assert.ok(
    response.body.errors.some((error) => error.field === field),
    `expected a validation error for "${field}", got ${JSON.stringify(response.body.errors)}`
  );
}

const SAMPLE_ID = randomUUID();
const PROTECTED_ROUTES = [
  ['POST', '/api/v1/projects'],
  ['GET', `/api/v1/organizations/${SAMPLE_ID}/projects`],
  ['GET', `/api/v1/organizations/${SAMPLE_ID}/projects/${SAMPLE_ID}`],
  ['PATCH', `/api/v1/organizations/${SAMPLE_ID}/projects/${SAMPLE_ID}`],
  ['GET', `/api/v1/projects/${SAMPLE_ID}`],
  ['GET', `/api/v1/projects/${SAMPLE_ID}/tasks`],
  ['POST', `/api/v1/projects/${SAMPLE_ID}/tasks`],
  ['PATCH', `/api/v1/tasks/${SAMPLE_ID}/status`],
  ['PATCH', `/api/v1/tasks/${SAMPLE_ID}/assignee`],
  ['DELETE', `/api/v1/tasks/${SAMPLE_ID}`],
];

describe('project and task API authentication (no database required)', () => {
  test('every project and task endpoint returns 401 without a token', async () => {
    for (const [method, path] of PROTECTED_ROUTES) {
      const body = method === 'POST' || method === 'PATCH' ? {} : undefined;
      const response = await api(method, path, { body });
      assert.equal(response.status, 401, `${method} ${path}`);
      assert.equal(response.body.success, false, `${method} ${path}`);
      assert.equal(response.body.code, 'UNAUTHENTICATED', `${method} ${path}`);
    }
  });

  test('authentication runs before validation, so malformed ids still get 401', async () => {
    const response = await api('GET', '/api/v1/projects/not-a-uuid/tasks');
    assert.equal(response.status, 401);
  });

  test('rejects malformed headers and invalid, expired or wrongly signed tokens', async () => {
    const otherSecret = 'a-completely-different-secret-that-is-long-enough';
    const cases = {
      'no Bearer prefix': { headers: { Authorization: signToken(SAMPLE_ID) } },
      'wrong scheme': { headers: { Authorization: `Token ${signToken(SAMPLE_ID)}` } },
      'wrong secret': { token: signToken(SAMPLE_ID, { secret: otherSecret }) },
      'wrong algorithm': {
        token: jwt.sign({}, process.env.JWT_SECRET, {
          subject: SAMPLE_ID,
          algorithm: 'HS512',
          expiresIn: '1h',
        }),
      },
      'no expiry': {
        token: jwt.sign({}, process.env.JWT_SECRET, { subject: SAMPLE_ID, algorithm: 'HS256' }),
      },
      expired: { token: signToken(SAMPLE_ID, { expiresIn: -60 }) },
      'not a JWT': { token: 'not.a.jwt' },
    };

    for (const [name, options] of Object.entries(cases)) {
      const response = await api('GET', `/api/v1/projects/${SAMPLE_ID}/tasks`, options);
      assert.equal(response.status, 401, name);
      assert.equal(response.body.code, 'UNAUTHENTICATED', name);
    }
  });
});

describe(
  'project and task API with PostgreSQL',
  { skip: !databaseUrl && 'TEST_DATABASE_URL is not set' },
  () => {
    const suffix = randomUUID().slice(0, 8);
    const ids = {
      ownerA: randomUUID(),
      adminA: randomUUID(),
      memberA: randomUUID(),
      member2A: randomUUID(),
      inactiveA: randomUUID(),
      ownerB: randomUUID(),
      orgA: randomUUID(),
      orgB: randomUUID(),
      projectA: randomUUID(),
      archivedProjectA: randomUUID(),
      projectB: randomUUID(),
      taskB: randomUUID(),
    };
    const tokens = {};
    const created = {};

    before(async () => {
      const users = ['ownerA', 'adminA', 'memberA', 'member2A', 'inactiveA', 'ownerB'];
      await prisma.user.createMany({
        data: users.map((key) => ({
          id: ids[key],
          name: `${key} ${suffix}`,
          email: `${key.toLowerCase()}-${suffix}@issue77.test`,
          passwordHash: 'not-used-by-these-tests',
          isActive: key !== 'inactiveA',
        })),
      });
      await prisma.organization.createMany({
        data: [
          { id: ids.orgA, name: `Org A ${suffix}`, slug: `issue77-a-${suffix}` },
          { id: ids.orgB, name: `Org B ${suffix}`, slug: `issue77-b-${suffix}` },
        ],
      });
      await prisma.membership.createMany({
        data: [
          { userId: ids.ownerA, organizationId: ids.orgA, role: 'OWNER' },
          { userId: ids.adminA, organizationId: ids.orgA, role: 'ADMIN' },
          { userId: ids.memberA, organizationId: ids.orgA, role: 'MEMBER' },
          { userId: ids.member2A, organizationId: ids.orgA, role: 'MEMBER' },
          { userId: ids.inactiveA, organizationId: ids.orgA, role: 'MEMBER' },
          { userId: ids.ownerB, organizationId: ids.orgB, role: 'OWNER' },
        ],
      });
      await prisma.project.createMany({
        data: [
          { id: ids.projectA, organizationId: ids.orgA, name: 'Website Redesign' },
          {
            id: ids.archivedProjectA,
            organizationId: ids.orgA,
            name: 'Old Intranet',
            status: 'ARCHIVED',
          },
          { id: ids.projectB, organizationId: ids.orgB, name: 'Org B secret project' },
        ],
      });
      await prisma.task.create({
        data: {
          id: ids.taskB,
          projectId: ids.projectB,
          title: 'Org B secret task',
          creatorId: ids.ownerB,
        },
      });

      for (const key of users) tokens[key] = signToken(ids[key]);
    });

    after(async () => {
      const orgIds = [ids.orgA, ids.orgB];
      const userIds = Object.values(ids);
      // Audit rows and tasks reference users without cascades, so remove them first.
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
      await prisma.task.deleteMany({ where: { project: { organizationId: { in: orgIds } } } });
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    });

    describe('authentication with a database', () => {
      test('valid tokens for missing or deactivated users are rejected with 401', async () => {
        for (const token of [signToken(randomUUID()), tokens.inactiveA]) {
          const response = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, { token });
          assert.equal(response.status, 401);
          assert.equal(response.body.code, 'UNAUTHENTICATED');
        }
      });
    });

    describe('projects: create, read, list and update', () => {
      test('any organization member can create a project; fields are trimmed', async () => {
        const response = await api('POST', '/api/v1/projects', {
          token: tokens.memberA,
          body: {
            organizationId: ids.orgA,
            name: '  Mobile App  ',
            description: '  iOS and Android  ',
          },
        });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        assert.equal(response.body.success, true);
        assert.equal(response.body.data.name, 'Mobile App');
        assert.equal(response.body.data.description, 'iOS and Android');
        assert.equal(response.body.data.status, 'ACTIVE');
        assert.equal(response.body.data.organizationId, ids.orgA);
        created.mobileProject = response.body.data.id;
      });

      test('members list only their organization projects, with pagination and status filter', async () => {
        const response = await api('GET', `/api/v1/organizations/${ids.orgA}/projects`, {
          token: tokens.memberA,
        });

        assert.equal(response.status, 200);
        const { items, pagination } = response.body.data;
        const returned = items.map((project) => project.id);
        assert.ok(returned.includes(ids.projectA));
        assert.ok(returned.includes(created.mobileProject));
        assert.ok(
          !returned.includes(ids.projectB),
          'must not include another organization project'
        );
        assert.equal(pagination.total, 3);

        const paged = await api(
          'GET',
          `/api/v1/organizations/${ids.orgA}/projects?page=2&limit=2`,
          {
            token: tokens.memberA,
          }
        );
        assert.equal(paged.status, 200);
        assert.equal(paged.body.data.items.length, 1);
        assert.equal(paged.body.data.pagination.hasPrevPage, true);

        const archived = await api(
          'GET',
          `/api/v1/organizations/${ids.orgA}/projects?status=ARCHIVED`,
          {
            token: tokens.memberA,
          }
        );
        assert.deepEqual(
          archived.body.data.items.map((project) => project.id),
          [ids.archivedProjectA]
        );
      });

      test('members can read a project through both read endpoints', async () => {
        const scoped = await api(
          'GET',
          `/api/v1/organizations/${ids.orgA}/projects/${ids.projectA}`,
          {
            token: tokens.memberA,
          }
        );
        assert.equal(scoped.status, 200);
        assert.equal(scoped.body.data.id, ids.projectA);

        const direct = await api('GET', `/api/v1/projects/${ids.projectA}`, {
          token: tokens.memberA,
        });
        assert.equal(direct.status, 200);
        assert.equal(direct.body.data.project.id, ids.projectA);
        assert.equal(direct.body.data.project.organization.id, ids.orgA);
      });

      test('owners and admins can update project details', async () => {
        const byAdmin = await api(
          'PATCH',
          `/api/v1/organizations/${ids.orgA}/projects/${created.mobileProject}`,
          {
            token: tokens.adminA,
            body: { name: 'Mobile App v2', description: null, status: 'ON_HOLD' },
          }
        );
        assert.equal(byAdmin.status, 200, JSON.stringify(byAdmin.body));
        assert.equal(byAdmin.body.data.name, 'Mobile App v2');
        assert.equal(byAdmin.body.data.description, null);
        assert.equal(byAdmin.body.data.status, 'ON_HOLD');

        const byOwner = await api(
          'PATCH',
          `/api/v1/organizations/${ids.orgA}/projects/${created.mobileProject}`,
          {
            token: tokens.ownerA,
            body: { status: 'ACTIVE' },
          }
        );
        assert.equal(byOwner.status, 200);
        assert.equal(byOwner.body.data.status, 'ACTIVE');
      });

      test('a plain member cannot update a project (403) and nothing changes', async () => {
        const response = await api(
          'PATCH',
          `/api/v1/organizations/${ids.orgA}/projects/${ids.projectA}`,
          {
            token: tokens.memberA,
            body: { name: 'Hijacked' },
          }
        );

        assert.equal(response.status, 403);
        assert.equal(response.body.code, 'FORBIDDEN');
        const project = await prisma.project.findUnique({ where: { id: ids.projectA } });
        assert.equal(project.name, 'Website Redesign');
      });

      test('a project manager who is a plain organization member can update their project', async () => {
        await prisma.projectMember.create({
          data: { projectId: created.mobileProject, userId: ids.member2A, role: 'MANAGER' },
        });

        const response = await api(
          'PATCH',
          `/api/v1/organizations/${ids.orgA}/projects/${created.mobileProject}`,
          {
            token: tokens.member2A,
            body: { description: 'Managed by member2' },
          }
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.description, 'Managed by member2');
      });

      test('an unknown project id returns 404', async () => {
        const scoped = await api(
          'GET',
          `/api/v1/organizations/${ids.orgA}/projects/${randomUUID()}`,
          {
            token: tokens.memberA,
          }
        );
        const direct = await api('GET', `/api/v1/projects/${randomUUID()}`, {
          token: tokens.memberA,
        });
        assert.equal(scoped.status, 404);
        assert.equal(direct.status, 404);
        assert.equal(direct.body.code, 'PROJECT_NOT_FOUND');
      });
    });

    describe('projects: validation', () => {
      test('create rejects missing, blank or too long names, unknown fields and bad ids', async () => {
        const cases = [
          [{ organizationId: ids.orgA }, 'body.name'],
          [{ organizationId: ids.orgA, name: '   ' }, 'body.name'],
          [{ organizationId: ids.orgA, name: 'x'.repeat(121) }, 'body.name'],
          [
            { organizationId: ids.orgA, name: 'ok', description: 'x'.repeat(501) },
            'body.description',
          ],
          [{ organizationId: 'not-a-uuid', name: 'ok' }, 'body.organizationId'],
          [{ name: 'ok' }, 'body.organizationId'],
          [{ organizationId: ids.orgA, name: 'ok', status: 'ARCHIVED' }, 'body'],
        ];

        for (const [body, field] of cases) {
          assertValidationError(
            await api('POST', '/api/v1/projects', { token: tokens.ownerA, body }),
            field
          );
        }
      });

      test('update rejects an empty body, unknown fields and unsupported statuses', async () => {
        const path = `/api/v1/organizations/${ids.orgA}/projects/${ids.projectA}`;
        assertValidationError(await api('PATCH', path, { token: tokens.ownerA, body: {} }), 'body');
        assertValidationError(
          await api('PATCH', path, { token: tokens.ownerA, body: { organizationId: ids.orgB } }),
          'body'
        );
        assertValidationError(
          await api('PATCH', path, { token: tokens.ownerA, body: { status: 'DELETED' } }),
          'body.status'
        );

        const project = await prisma.project.findUnique({ where: { id: ids.projectA } });
        assert.equal(project.organizationId, ids.orgA);
      });

      test('list rejects invalid pagination and status values', async () => {
        for (const query of ['page=0', 'limit=101', 'limit=abc', 'status=DELETED', 'unknown=1']) {
          const response = await api('GET', `/api/v1/organizations/${ids.orgA}/projects?${query}`, {
            token: tokens.memberA,
          });
          assert.equal(response.status, 400, query);
        }
      });

      test('non-UUID ids are rejected with 400', async () => {
        assertValidationError(
          await api('GET', `/api/v1/organizations/${ids.orgA}/projects/123`, {
            token: tokens.memberA,
          }),
          'params.projectId'
        );
        assertValidationError(
          await api('GET', '/api/v1/projects/123', { token: tokens.memberA }),
          'params.projectId'
        );
      });
    });

    describe('projects: tenant isolation', () => {
      test('a non-member cannot create a project in another organization', async () => {
        const response = await api('POST', '/api/v1/projects', {
          token: tokens.ownerB,
          body: { organizationId: ids.orgA, name: 'Intruder project' },
        });
        assert.equal(response.status, 403);
        assert.equal(await prisma.project.count({ where: { name: 'Intruder project' } }), 0);
      });

      test('a non-member cannot list, read or update projects through the organization routes', async () => {
        const base = `/api/v1/organizations/${ids.orgA}/projects`;
        const list = await api('GET', base, { token: tokens.ownerB });
        const read = await api('GET', `${base}/${ids.projectA}`, { token: tokens.ownerB });
        const update = await api('PATCH', `${base}/${ids.projectA}`, {
          token: tokens.ownerB,
          body: { name: 'Hacked' },
        });

        for (const response of [list, read, update]) {
          assert.equal(response.status, 403);
          assert.equal(response.body.message, 'You are not a member of this organization');
        }
        const project = await prisma.project.findUnique({ where: { id: ids.projectA } });
        assert.equal(project.name, 'Website Redesign');
      });

      test('using your own organization in the URL does not reach another organization project (404)', async () => {
        const base = `/api/v1/organizations/${ids.orgB}/projects/${ids.projectA}`;
        const read = await api('GET', base, { token: tokens.ownerB });
        const update = await api('PATCH', base, { token: tokens.ownerB, body: { name: 'Hacked' } });

        assert.equal(read.status, 404);
        assert.equal(update.status, 404);
        assert.equal(update.body.code, 'PROJECT_NOT_FOUND');
      });

      test('a cross-tenant project looks exactly like a missing project on the direct read route', async () => {
        const crossTenant = await api('GET', `/api/v1/projects/${ids.projectB}`, {
          token: tokens.ownerA,
        });
        const missing = await api('GET', `/api/v1/projects/${randomUUID()}`, {
          token: tokens.ownerA,
        });

        assert.equal(crossTenant.status, 404);
        assert.equal(crossTenant.body.code, missing.body.code);
        assert.equal(crossTenant.body.message, missing.body.message);
      });

      test('an orgId claim in the token does not grant access without a membership', async () => {
        const forged = signToken(ids.ownerB, { payload: { orgId: ids.orgA } });
        const response = await api('GET', `/api/v1/organizations/${ids.orgA}/projects`, {
          token: forged,
        });
        assert.equal(response.status, 403);
      });
    });

    describe('tasks: create, list, status, assignment and delete', () => {
      test('a member creates a task with defaults; creator comes from the token', async () => {
        const response = await api('POST', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.memberA,
          body: { title: '  Design homepage  ' },
        });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        const { task } = response.body.data;
        assert.equal(task.title, 'Design homepage');
        assert.equal(task.status, 'TODO');
        assert.equal(task.priority, 'MEDIUM');
        assert.equal(task.projectId, ids.projectA);
        assert.equal(task.creatorId, ids.memberA);
        assert.equal(task.assigneeId, null);
        created.taskByMember = task.id;
      });

      test('a task can be created with every optional field and a same-organization assignee', async () => {
        const response = await api('POST', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.adminA,
          body: {
            title: 'Write copy',
            description: 'Homepage hero text',
            priority: 'URGENT',
            dueDate: '2027-01-15',
            assigneeId: ids.member2A,
          },
        });

        assert.equal(response.status, 201, JSON.stringify(response.body));
        const { task } = response.body.data;
        assert.equal(task.priority, 'URGENT');
        assert.equal(task.dueDate, '2027-01-15T00:00:00.000Z');
        assert.equal(task.assigneeId, ids.member2A);
        assert.equal(task.assignee.id, ids.member2A);
        created.taskByAdmin = task.id;
      });

      test('members list only the tasks of the requested project, with filters and pagination', async () => {
        const response = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.member2A,
        });

        assert.equal(response.status, 200);
        const { items, pagination } = response.body.data;
        assert.deepEqual(
          new Set(items.map((task) => task.id)),
          new Set([created.taskByMember, created.taskByAdmin])
        );
        assert.ok(items.every((task) => task.projectId === ids.projectA));
        assert.equal(pagination.total, 2);

        const byPriority = await api(
          'GET',
          `/api/v1/projects/${ids.projectA}/tasks?sortBy=priority`,
          {
            token: tokens.member2A,
          }
        );
        assert.equal(byPriority.body.data.items[0].id, created.taskByAdmin, 'URGENT sorts first');

        const paged = await api('GET', `/api/v1/projects/${ids.projectA}/tasks?limit=1`, {
          token: tokens.member2A,
        });
        assert.equal(paged.body.data.items.length, 1);
        assert.equal(paged.body.data.pagination.hasNextPage, true);
      });

      test('status changes follow the workflow rules', async () => {
        const path = `/api/v1/tasks/${created.taskByMember}/status`;
        const started = await api('PATCH', path, {
          token: tokens.member2A,
          body: { status: 'IN_PROGRESS' },
        });
        assert.equal(started.status, 200, JSON.stringify(started.body));
        assert.equal(started.body.data.task.status, 'IN_PROGRESS');

        const filtered = await api(
          'GET',
          `/api/v1/projects/${ids.projectA}/tasks?status=IN_PROGRESS`,
          {
            token: tokens.member2A,
          }
        );
        assert.deepEqual(
          filtered.body.data.items.map((task) => task.id),
          [created.taskByMember]
        );

        const done = await api('PATCH', path, { token: tokens.member2A, body: { status: 'DONE' } });
        assert.equal(done.status, 200);

        const invalid = await api('PATCH', path, {
          token: tokens.member2A,
          body: { status: 'TODO' },
        });
        assert.equal(invalid.status, 409);
        assert.equal(invalid.body.code, 'INVALID_STATUS_TRANSITION');
      });

      test('tasks can be assigned to an active member and unassigned again', async () => {
        const path = `/api/v1/tasks/${created.taskByMember}/assignee`;
        const assigned = await api('PATCH', path, {
          token: tokens.memberA,
          body: { assigneeId: ids.adminA },
        });
        assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
        assert.equal(assigned.body.data.assigneeId, ids.adminA);

        const unassigned = await api('PATCH', path, {
          token: tokens.memberA,
          body: { assigneeId: null },
        });
        assert.equal(unassigned.status, 200);
        assert.equal(unassigned.body.data.assigneeId, null);
      });

      test('a member who did not create a task cannot delete it (403)', async () => {
        const response = await api('DELETE', `/api/v1/tasks/${created.taskByMember}`, {
          token: tokens.member2A,
        });
        assert.equal(response.status, 403);
        assert.equal(response.body.code, 'FORBIDDEN');
        const task = await prisma.task.findUnique({ where: { id: created.taskByMember } });
        assert.equal(task.deletedAt, null);
      });

      test('the creator can soft-delete their task; it disappears from lists and cannot be deleted twice', async () => {
        const response = await api('DELETE', `/api/v1/tasks/${created.taskByMember}`, {
          token: tokens.memberA,
        });
        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.equal(response.body.data.deletedById, ids.memberA);

        const stored = await prisma.task.findUnique({ where: { id: created.taskByMember } });
        assert.notEqual(stored.deletedAt, null, 'soft delete keeps the row');

        const list = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.memberA,
        });
        assert.ok(!list.body.data.items.some((task) => task.id === created.taskByMember));

        const again = await api('DELETE', `/api/v1/tasks/${created.taskByMember}`, {
          token: tokens.memberA,
        });
        assert.equal(again.status, 404);

        const statusAfterDelete = await api(
          'PATCH',
          `/api/v1/tasks/${created.taskByMember}/status`,
          {
            token: tokens.memberA,
            body: { status: 'IN_PROGRESS' },
          }
        );
        assert.equal(statusAfterDelete.status, 404);
      });

      test('an admin can delete a task created by someone else', async () => {
        const task = await prisma.task.create({
          data: { projectId: ids.projectA, title: 'Someone else task', creatorId: ids.member2A },
        });
        const response = await api('DELETE', `/api/v1/tasks/${task.id}`, { token: tokens.adminA });
        assert.equal(response.status, 200);
      });
    });

    describe('tasks: validation and business rules', () => {
      test('create rejects invalid fields', async () => {
        const cases = [
          [{}, 'body.title'],
          [{ title: '   ' }, 'body.title'],
          [{ title: 'x'.repeat(201) }, 'body.title'],
          [{ title: 'ok', priority: 'CRITICAL' }, 'body.priority'],
          [{ title: 'ok', dueDate: '15/01/2027' }, 'body.dueDate'],
          [{ title: 'ok', assigneeId: 'not-a-uuid' }, 'body.assigneeId'],
          [{ title: 'ok', status: 'DONE' }, 'body'],
          [{ title: 'ok', projectId: ids.projectB }, 'body'],
          [{ title: 'ok', creatorId: ids.ownerA }, 'body'],
        ];

        for (const [body, field] of cases) {
          const response = await api('POST', `/api/v1/projects/${ids.projectA}/tasks`, {
            token: tokens.memberA,
            body,
          });
          assertValidationError(response, field);
        }
      });

      test('assignees must be active members of the project organization (422)', async () => {
        for (const assigneeId of [ids.ownerB, ids.inactiveA, randomUUID()]) {
          const onCreate = await api('POST', `/api/v1/projects/${ids.projectA}/tasks`, {
            token: tokens.memberA,
            body: { title: 'Bad assignee', assigneeId },
          });
          assert.equal(onCreate.status, 422, assigneeId);
          assert.equal(onCreate.body.code, 'INVALID_ASSIGNEE');

          const onAssign = await api('PATCH', `/api/v1/tasks/${created.taskByAdmin}/assignee`, {
            token: tokens.memberA,
            body: { assigneeId },
          });
          assert.equal(onAssign.status, 422, assigneeId);
        }

        assert.equal(await prisma.task.count({ where: { title: 'Bad assignee' } }), 0);
        const task = await prisma.task.findUnique({ where: { id: created.taskByAdmin } });
        assert.equal(task.assigneeId, ids.member2A);
      });

      test('tasks cannot be created in an archived project (409)', async () => {
        const response = await api('POST', `/api/v1/projects/${ids.archivedProjectA}/tasks`, {
          token: tokens.ownerA,
          body: { title: 'Too late' },
        });
        assert.equal(response.status, 409);
        assert.equal(response.body.code, 'PROJECT_ARCHIVED');
      });

      test('status, assignee and list requests reject invalid input', async () => {
        assertValidationError(
          await api('PATCH', `/api/v1/tasks/${created.taskByAdmin}/status`, {
            token: tokens.memberA,
            body: { status: 'FINISHED' },
          }),
          'body.status'
        );
        assertValidationError(
          await api('PATCH', `/api/v1/tasks/${created.taskByAdmin}/assignee`, {
            token: tokens.memberA,
            body: { assigneeId: ids.adminA, role: 'ADMIN' },
          }),
          'body'
        );
        assertValidationError(
          await api('GET', `/api/v1/projects/${ids.projectA}/tasks?status=FINISHED`, {
            token: tokens.memberA,
          }),
          'query.status'
        );
        assertValidationError(
          await api('GET', `/api/v1/projects/${ids.projectA}/tasks?sortBy=secret`, {
            token: tokens.memberA,
          }),
          'query.sortBy'
        );
        assertValidationError(
          await api('DELETE', '/api/v1/tasks/abc', { token: tokens.memberA }),
          'params.taskId'
        );
        assertValidationError(
          await api('DELETE', `/api/v1/tasks/${created.taskByAdmin}`, {
            token: tokens.memberA,
            headers: { 'x-organization-id': 'not-a-uuid' },
          }),
          'headers.x-organization-id'
        );
      });

      test('an unknown project or task id returns 404', async () => {
        const list = await api('GET', `/api/v1/projects/${randomUUID()}/tasks`, {
          token: tokens.memberA,
        });
        const create = await api('POST', `/api/v1/projects/${randomUUID()}/tasks`, {
          token: tokens.memberA,
          body: { title: 'Orphan' },
        });
        const status = await api('PATCH', `/api/v1/tasks/${randomUUID()}/status`, {
          token: tokens.memberA,
          body: { status: 'IN_PROGRESS' },
        });
        assert.equal(list.status, 404);
        assert.equal(create.status, 404);
        assert.equal(status.status, 404);
      });
    });

    describe('tasks: tenant isolation', () => {
      test('another organization cannot list or create tasks in a project (404, like a missing project)', async () => {
        const list = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.ownerB,
        });
        const create = await api('POST', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.ownerB,
          body: { title: 'Intruder task' },
        });

        assert.equal(list.status, 404);
        assert.equal(list.body.code, 'PROJECT_NOT_FOUND');
        assert.equal(create.status, 404);
        assert.equal(await prisma.task.count({ where: { title: 'Intruder task' } }), 0);
      });

      test('another organization cannot change, assign or delete a task (403) and nothing changes', async () => {
        const status = await api('PATCH', `/api/v1/tasks/${ids.taskB}/status`, {
          token: tokens.ownerA,
          body: { status: 'IN_PROGRESS' },
        });
        const assign = await api('PATCH', `/api/v1/tasks/${ids.taskB}/assignee`, {
          token: tokens.ownerA,
          body: { assigneeId: ids.ownerA },
        });
        const remove = await api('DELETE', `/api/v1/tasks/${ids.taskB}`, { token: tokens.ownerA });

        for (const response of [status, assign, remove]) assert.equal(response.status, 403);

        const task = await prisma.task.findUnique({ where: { id: ids.taskB } });
        assert.equal(task.status, 'TODO');
        assert.equal(task.assigneeId, null);
        assert.equal(task.deletedAt, null);
      });

      test('a task cannot be deleted through a mismatched organization scope header', async () => {
        const response = await api('DELETE', `/api/v1/tasks/${created.taskByAdmin}`, {
          token: tokens.ownerA,
          headers: { 'x-organization-id': ids.orgB },
        });
        assert.equal(response.status, 403);
        assert.equal(response.body.code, 'TENANT_FORBIDDEN');
      });

      test('a user removed from the organization immediately loses access', async () => {
        const before = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.member2A,
        });
        assert.equal(before.status, 200);

        await prisma.membership.delete({
          where: { userId_organizationId: { userId: ids.member2A, organizationId: ids.orgA } },
        });

        const list = await api('GET', `/api/v1/projects/${ids.projectA}/tasks`, {
          token: tokens.member2A,
        });
        const projects = await api('GET', `/api/v1/organizations/${ids.orgA}/projects`, {
          token: tokens.member2A,
        });
        const status = await api('PATCH', `/api/v1/tasks/${created.taskByAdmin}/status`, {
          token: tokens.member2A,
          body: { status: 'IN_PROGRESS' },
        });
        assert.equal(list.status, 404);
        assert.equal(projects.status, 403);
        assert.equal(status.status, 403);
      });
    });
  }
);
