import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const jwtSecret = 'devflow-postgres-integration-test-secret';
const ids = {
  member: crypto.randomUUID(),
  outsider: crypto.randomUUID(),
  memberOrganization: crypto.randomUUID(),
  otherOrganization: crypto.randomUUID(),
  project: crypto.randomUUID(),
  siblingProject: crypto.randomUUID(),
  otherOrganizationProject: crypto.randomUUID(),
  emptyProject: crypto.randomUUID(),
  alphaTaskOne: crypto.randomUUID(),
  alphaTaskTwo: crypto.randomUUID(),
  middleTask: crypto.randomUUID(),
  zuluTask: crypto.randomUUID(),
  siblingTask: crypto.randomUUID(),
  otherOrganizationTask: crypto.randomUUID()
};

function parseDatabaseUrl(rawUrl, variableName) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`${variableName} must be a valid PostgreSQL URL`);
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error(`${variableName} must use the PostgreSQL protocol`);
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  } catch {
    throw new Error(`${variableName} must contain a valid URL-encoded database name`);
  }

  return {
    databaseName,
    hostname: url.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  };
}

function assertDedicatedTestDatabase(rawUrl, configuredDatabaseUrl = process.env.DATABASE_URL) {
  const testDatabase = parseDatabaseUrl(rawUrl, 'TEST_DATABASE_URL');
  if (testDatabase.databaseName !== 'devflow_test') {
    throw new Error('TEST_DATABASE_URL must target the dedicated database named devflow_test');
  }

  const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1']);
  if (!loopbackHosts.has(testDatabase.hostname)) {
    throw new Error('TEST_DATABASE_URL must use a loopback host (localhost, 127.0.0.1, or ::1)');
  }

  if (configuredDatabaseUrl) {
    const configuredDatabase = parseDatabaseUrl(configuredDatabaseUrl, 'DATABASE_URL');
    const sameHost = testDatabase.hostname === configuredDatabase.hostname;
    const bothLoopback = loopbackHosts.has(testDatabase.hostname) && loopbackHosts.has(configuredDatabase.hostname);
    if ((sameHost || bothLoopback) && testDatabase.databaseName === configuredDatabase.databaseName) {
      throw new Error('TEST_DATABASE_URL must not target the same host and database as DATABASE_URL');
    }
  }
}

if (testDatabaseUrl) assertDedicatedTestDatabase(testDatabaseUrl);
if (process.env.REQUIRE_TEST_DATABASE_URL === '1' && !testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL is required for the explicit PostgreSQL integration test command');
}

let prisma;
let server;
let baseUrl;
let app;
let fixtureCreated = false;

function createToken(userId) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    sub: userId,
    exp: Math.floor(Date.now() / 1000) + 300
  })).toString('base64url');
  const signature = crypto
    .createHmac('sha256', jwtSecret)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

async function getTasks(path, userId) {
  return fetch(`${baseUrl}${path}`, {
    headers: { authorization: `Bearer ${createToken(userId)}` }
  });
}

test('test database guard accepts only a dedicated loopback PostgreSQL database', () => {
  assert.doesNotThrow(() => assertDedicatedTestDatabase(
    'postgresql://tester:secret@localhost:5432/devflow_test?schema=public',
    'postgresql://developer:secret@localhost:5432/devflow?schema=public'
  ));
  assert.doesNotThrow(() => assertDedicatedTestDatabase(
    'postgresql://tester:secret@[::1]:5432/devflow_test',
    'postgresql://developer:secret@localhost:5432/devflow'
  ));
  assert.doesNotThrow(() => assertDedicatedTestDatabase(
    'postgresql://tester:secret@localhost:5432/devflow%5Ftest',
    'postgresql://developer:secret@localhost:5432/devflow'
  ));
});

test('test database guard rejects unsafe database names, remote hosts, and the development database', () => {
  assert.throws(
    () => assertDedicatedTestDatabase('postgresql://tester:secret@localhost:5432/production_test'),
    /dedicated database named devflow_test/
  );
  assert.throws(
    () => assertDedicatedTestDatabase('postgresql://tester:secret@db.example.com:5432/devflow_test'),
    /loopback host/
  );
  assert.throws(
    () => assertDedicatedTestDatabase(
      'postgresql://tester:secret@127.0.0.1:5432/devflow_test',
      'postgresql://developer:secret@localhost:5433/devflow_test'
    ),
    /same host and database/
  );
  assert.throws(
    () => assertDedicatedTestDatabase('mysql://tester:secret@localhost:3306/devflow_test'),
    /PostgreSQL protocol/
  );
});

describe('GET /api/projects/:projectId/tasks with PostgreSQL', {
  skip: testDatabaseUrl ? false : 'Set TEST_DATABASE_URL to an isolated, schema-initialized PostgreSQL database to run integration tests'
}, () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.JWT_SECRET = jwtSecret;

    [{ default: app }, { prisma }] = await Promise.all([
      import('../src/app.js'),
      import('../src/config/database.js')
    ]);

    await prisma.$connect();
    await prisma.user.count();

    await prisma.$transaction(async (tx) => {
      await tx.user.createMany({
        data: [
          {
            id: ids.member,
            name: 'Integration Member',
            email: `${ids.member}@integration.invalid`,
            passwordHash: 'test-only-hash'
          },
          {
            id: ids.outsider,
            name: 'Integration Outsider',
            email: `${ids.outsider}@integration.invalid`,
            passwordHash: 'test-only-hash'
          }
        ]
      });

      await tx.organization.createMany({
        data: [
          { id: ids.memberOrganization, name: 'Integration Organization', slug: `integration-${ids.memberOrganization}` },
          { id: ids.otherOrganization, name: 'Other Integration Organization', slug: `integration-${ids.otherOrganization}` }
        ]
      });

      await tx.membership.create({
        data: { userId: ids.member, organizationId: ids.memberOrganization }
      });

      await tx.project.createMany({
        data: [
          { id: ids.project, organizationId: ids.memberOrganization, name: 'Task Listing Project' },
          { id: ids.siblingProject, organizationId: ids.memberOrganization, name: 'Sibling Project' },
          { id: ids.emptyProject, organizationId: ids.memberOrganization, name: 'Empty Project' },
          { id: ids.otherOrganizationProject, organizationId: ids.otherOrganization, name: 'Other Organization Project' }
        ]
      });

      await tx.task.createMany({
        data: [
          {
            id: ids.alphaTaskOne,
            projectId: ids.project,
            creatorId: ids.member,
            assigneeId: ids.member,
            title: 'Alpha',
            status: 'TODO',
            createdAt: new Date('2025-01-01T00:00:00.000Z')
          },
          {
            id: ids.alphaTaskTwo,
            projectId: ids.project,
            creatorId: ids.member,
            assigneeId: null,
            title: 'Alpha',
            status: 'TODO',
            createdAt: new Date('2025-01-02T00:00:00.000Z')
          },
          {
            id: ids.middleTask,
            projectId: ids.project,
            creatorId: ids.member,
            assigneeId: ids.member,
            title: 'Middle',
            status: 'TODO',
            createdAt: new Date('2025-01-03T00:00:00.000Z')
          },
          {
            id: ids.zuluTask,
            projectId: ids.project,
            creatorId: ids.member,
            assigneeId: ids.member,
            title: 'Zulu',
            status: 'TODO',
            createdAt: new Date('2025-01-04T00:00:00.000Z')
          },
          {
            id: ids.siblingTask,
            projectId: ids.siblingProject,
            creatorId: ids.member,
            title: 'Sibling-only task',
            status: 'TODO'
          },
          {
            id: ids.otherOrganizationTask,
            projectId: ids.otherOrganizationProject,
            creatorId: ids.member,
            title: 'Other-organization-only task',
            status: 'TODO'
          }
        ]
      });
    });

    fixtureCreated = true;
    server = createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
    } finally {
      try {
        if (prisma && fixtureCreated) {
          await prisma.organization.deleteMany({
            where: { id: { in: [ids.memberOrganization, ids.otherOrganization] } }
          });
          await prisma.user.deleteMany({
            where: { id: { in: [ids.member, ids.outsider] } }
          });
        }
      } finally {
        if (prisma) await prisma.$disconnect();
      }
    }
  });

  test('allows an organization member to list only the requested project tasks with safe assignees', async () => {
    const response = await getTasks(
      `/api/projects/${ids.project}/tasks?sortBy=title&sortOrder=asc&limit=100`,
      ids.member
    );
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data.map((task) => task.title), ['Alpha', 'Alpha', 'Middle', 'Zulu']);
    assert.deepEqual(body.data.slice(0, 2).map((task) => task.id), [ids.alphaTaskOne, ids.alphaTaskTwo].sort());
    assert.equal(body.pagination.total, 4);
    assert.equal(body.pagination.totalPages, 1);
    const assignedTask = body.data.find((task) => task.id === ids.alphaTaskOne);
    assert.deepEqual(assignedTask.assignee, { id: ids.member, name: 'Integration Member' });
    assert.equal(body.data.find((task) => task.id === ids.alphaTaskTwo).assignee, null);
    assert.equal('email' in assignedTask.assignee, false);
    assert.equal('passwordHash' in assignedTask.assignee, false);
    assert.equal('creatorId' in assignedTask, false);
    assert.equal(body.data.some((task) => task.id === ids.siblingTask || task.id === ids.otherOrganizationTask), false);
  });

  test('applies database sorting and pagination across pages', async () => {
    const firstPageResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?sortBy=title&sortOrder=asc&page=1&limit=2`,
      ids.member
    );
    const firstPage = await firstPageResponse.json();
    const secondPageResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?sortBy=title&sortOrder=asc&page=2&limit=2`,
      ids.member
    );
    const secondPage = await secondPageResponse.json();

    assert.deepEqual(firstPage.data.map((task) => task.id), [ids.alphaTaskOne, ids.alphaTaskTwo].sort());
    assert.deepEqual(secondPage.data.map((task) => task.title), ['Middle', 'Zulu']);
    assert.equal(firstPage.pagination.total, 4);
    assert.equal(secondPage.pagination.page, 2);

    const descendingFirstPageResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?sortBy=title&sortOrder=desc&page=1&limit=2`,
      ids.member
    );
    const descendingFirstPage = await descendingFirstPageResponse.json();
    const descendingSecondPageResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?sortBy=title&sortOrder=desc&page=2&limit=2`,
      ids.member
    );
    const descendingSecondPage = await descendingSecondPageResponse.json();

    assert.deepEqual(descendingFirstPage.data.map((task) => task.title), ['Zulu', 'Middle']);
    assert.deepEqual(
      descendingSecondPage.data.map((task) => task.id),
      [ids.alphaTaskOne, ids.alphaTaskTwo].sort()
    );
  });

  test('filters tasks by a stored status value', async () => {
    const response = await getTasks(`/api/projects/${ids.project}/tasks?status=TODO`, ids.member);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.pagination.total, 4);
    assert.equal(body.data.every((task) => task.status === 'TODO'), true);

    const unmatchedResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?status=NO_MATCHING_STORED_STATUS`,
      ids.member
    );
    const unmatchedBody = await unmatchedResponse.json();
    assert.equal(unmatchedResponse.status, 200);
    assert.deepEqual(unmatchedBody.data, []);
    assert.equal(unmatchedBody.pagination.total, 0);
  });

  test('returns an empty result for an empty project and for a page beyond the last page', async () => {
    const emptyResponse = await getTasks(`/api/projects/${ids.emptyProject}/tasks`, ids.member);
    const emptyBody = await emptyResponse.json();
    assert.equal(emptyResponse.status, 200);
    assert.deepEqual(emptyBody.data, []);
    assert.equal(emptyBody.pagination.total, 0);

    const beyondLastResponse = await getTasks(
      `/api/projects/${ids.project}/tasks?page=3&limit=2`,
      ids.member
    );
    const beyondLastBody = await beyondLastResponse.json();
    assert.equal(beyondLastResponse.status, 200);
    assert.deepEqual(beyondLastBody.data, []);
    assert.equal(beyondLastBody.pagination.total, 4);
    assert.equal(beyondLastBody.pagination.totalPages, 2);
  });

  test('denies users without organization membership and members of another organization', async () => {
    const noMembershipResponse = await getTasks(`/api/projects/${ids.project}/tasks`, ids.outsider);
    const otherOrganizationResponse = await getTasks(
      `/api/projects/${ids.otherOrganizationProject}/tasks`,
      ids.member
    );

    assert.equal(noMembershipResponse.status, 404);
    assert.equal((await noMembershipResponse.json()).message, 'Project not found');
    assert.equal(otherOrganizationResponse.status, 404);
    assert.equal((await otherOrganizationResponse.json()).message, 'Project not found');
  });
});
