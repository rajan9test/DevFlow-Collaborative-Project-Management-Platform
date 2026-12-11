import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe(
  'project milestones over HTTP and PostgreSQL',
  { skip: !databaseUrl && 'TEST_DATABASE_URL is not set' },
  () => {
    let db;
    let server;
    let baseUrl;
    let owner;
    let member;
    let manager;
    let outsider;
    let project;
    let otherProject;
    let milestoneId;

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

    const milestonesPath = (projectId) => `/projects/${projectId}/milestones`;

    before(async () => {
      process.env.DATABASE_URL = databaseUrl;
      process.env.JWT_SECRET ||= randomUUID() + randomUUID();
      const [{ prisma }, { default: app }] = await Promise.all([
        import('../src/config/database.js'),
        import('../src/app.js'),
      ]);
      db = prisma;

      const suffix = randomUUID();
      [owner, member, manager, outsider] = await Promise.all(
        ['owner', 'member', 'manager', 'outsider'].map((name) =>
          db.user.create({
            data: {
              name,
              email: `${name}-${suffix}@example.test`,
              passwordHash: 'not-used',
            },
          })
        )
      );

      const organization = await db.organization.create({
        data: {
          name: 'Milestone test organization',
          slug: `milestones-${suffix}`,
          memberships: {
            create: [
              { userId: owner.id, role: 'OWNER' },
              { userId: member.id, role: 'MEMBER' },
              { userId: manager.id, role: 'MEMBER' },
            ],
          },
          projects: { create: { name: 'Milestone test project' } },
        },
        include: { projects: true },
      });
      project = organization.projects[0];
      await db.projectMember.create({
        data: { projectId: project.id, userId: manager.id, role: 'MANAGER' },
      });

      const otherOrganization = await db.organization.create({
        data: {
          name: 'Other milestone organization',
          slug: `other-milestones-${suffix}`,
          memberships: { create: [{ userId: outsider.id, role: 'OWNER' }] },
          projects: { create: { name: 'Other project' } },
        },
        include: { projects: true },
      });
      otherProject = otherOrganization.projects[0];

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
      await db.organization.deleteMany({
        where: {
          id: { in: [project?.organizationId, otherProject?.organizationId].filter(Boolean) },
        },
      });
      await db.user.deleteMany({
        where: { id: { in: [owner?.id, member?.id, manager?.id, outsider?.id].filter(Boolean) } },
      });
      await db.$disconnect();
    });

    test('requires authentication and rejects invalid milestone dates', async () => {
      const path = milestonesPath(project.id);
      const unauthenticated = await api(null, 'GET', path);
      assert.equal(unauthenticated.status, 401);
      assert.equal(unauthenticated.body.code, 'UNAUTHENTICATED');

      const invalid = await api(owner, 'POST', path, {
        title: 'Impossible date',
        dueDate: '2027-02-29',
      });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.success, false);
      assert.ok(invalid.body.errors.some((issue) => issue.field === 'body.dueDate'));
    });

    test('creates, lists, and reads milestones while enforcing project and role boundaries', async () => {
      const path = milestonesPath(project.id);
      const created = await api(owner, 'POST', path, {
        title: 'Public beta',
        description: 'Release checklist',
        dueDate: '2028-02-29',
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.milestone.status, 'UPCOMING');
      assert.equal(created.body.data.milestone.dueDate, '2028-02-29T00:00:00.000Z');
      milestoneId = created.body.data.milestone.id;

      const listed = await api(member, 'GET', path);
      assert.equal(listed.status, 200);
      assert.deepEqual(
        listed.body.data.items.map((item) => item.id),
        [milestoneId]
      );

      const read = await api(member, 'GET', `${path}/${milestoneId}`);
      assert.equal(read.status, 200);
      assert.equal(read.body.data.milestone.title, 'Public beta');

      const memberCreate = await api(member, 'POST', path, {
        title: 'Unauthorized',
        dueDate: '2028-03-01',
      });
      assert.equal(memberCreate.status, 403);
      assert.equal(memberCreate.body.code, 'FORBIDDEN');

      const outsideList = await api(outsider, 'GET', path);
      assert.equal(outsideList.status, 404);
      assert.equal(outsideList.body.code, 'PROJECT_NOT_FOUND');

      const crossProjectRead = await api(
        owner,
        'GET',
        `${milestonesPath(otherProject.id)}/${milestoneId}`
      );
      assert.equal(crossProjectRead.status, 404);
      assert.equal(crossProjectRead.body.code, 'MILESTONE_NOT_FOUND');

      const crossProjectUpdate = await api(
        owner,
        'PATCH',
        `${milestonesPath(otherProject.id)}/${milestoneId}`,
        { status: 'COMPLETED' }
      );
      assert.equal(crossProjectUpdate.status, 404);
      assert.equal(crossProjectUpdate.body.code, 'PROJECT_NOT_FOUND');
    });

    test('updates with project manager permission and deletes with owner permission', async () => {
      const path = `${milestonesPath(project.id)}/${milestoneId}`;
      const denied = await api(member, 'PATCH', path, { status: 'IN_PROGRESS' });
      assert.equal(denied.status, 403);

      const updated = await api(manager, 'PATCH', path, {
        dueDate: '2028-03-01',
        status: 'COMPLETED',
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.data.milestone.status, 'COMPLETED');
      assert.equal(updated.body.data.milestone.dueDate, '2028-03-01T00:00:00.000Z');

      const crossProjectDelete = await api(
        owner,
        'DELETE',
        `${milestonesPath(otherProject.id)}/${milestoneId}`
      );
      assert.equal(crossProjectDelete.status, 404);
      assert.equal(crossProjectDelete.body.code, 'PROJECT_NOT_FOUND');

      const deleted = await api(owner, 'DELETE', path);
      assert.equal(deleted.status, 200);
      assert.deepEqual(deleted.body.data, { id: milestoneId, projectId: project.id });
      assert.equal(await db.milestone.count({ where: { id: milestoneId } }), 0);
    });
  }
);
