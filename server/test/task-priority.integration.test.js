import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe(
  'project task priority ordering with PostgreSQL',
  { skip: !databaseUrl && 'TEST_DATABASE_URL is not set' },
  () => {
    let db;
    let listProjectTasks;
    let user;
    let outsider;
    let organization;
    let project;

    const taskIds = {
      highEarly: '00000000-0000-4000-8000-000000000001',
      highLate: '00000000-0000-4000-8000-000000000002',
      medium: '00000000-0000-4000-8000-000000000003',
      low: '00000000-0000-4000-8000-000000000004',
      urgent: '00000000-0000-4000-8000-000000000005',
      deletedUrgent: '00000000-0000-4000-8000-000000000006',
    };

    before(async () => {
      process.env.DATABASE_URL = databaseUrl;
      const [{ prisma }, taskService] = await Promise.all([
        import('../src/config/database.js'),
        import('../src/services/task.service.js'),
      ]);
      db = prisma;
      listProjectTasks = taskService.listProjectTasks;

      const suffix = randomUUID();
      user = await db.user.create({
        data: { name: 'Priority member', email: `priority-${suffix}@example.test`, passwordHash: 'not-used' },
      });
      outsider = await db.user.create({
        data: { name: 'Priority outsider', email: `outsider-${suffix}@example.test`, passwordHash: 'not-used' },
      });
      organization = await db.organization.create({
        data: {
          name: 'Priority test organization',
          slug: `priority-${suffix}`,
          memberships: { create: [{ userId: user.id, role: 'MEMBER' }] },
          projects: { create: [{ name: 'Priority test project' }] },
        },
        include: { projects: true },
      });
      project = organization.projects[0];

      await db.task.createMany({
        data: [
          { id: taskIds.highEarly, projectId: project.id, creatorId: user.id, title: 'High early', priority: 'HIGH', createdAt: new Date('2026-01-01T00:00:00.000Z') },
          { id: taskIds.highLate, projectId: project.id, creatorId: user.id, title: 'High late', priority: 'HIGH', createdAt: new Date('2026-01-02T00:00:00.000Z') },
          { id: taskIds.medium, projectId: project.id, creatorId: user.id, title: 'Medium', priority: 'MEDIUM', createdAt: new Date('2026-01-01T00:00:00.000Z') },
          { id: taskIds.low, projectId: project.id, creatorId: user.id, title: 'Low', priority: 'LOW', status: 'DONE', createdAt: new Date('2026-01-01T00:00:00.000Z') },
          { id: taskIds.urgent, projectId: project.id, creatorId: user.id, title: 'Urgent', priority: 'URGENT', createdAt: new Date('2026-01-03T00:00:00.000Z') },
          { id: taskIds.deletedUrgent, projectId: project.id, creatorId: user.id, title: 'Deleted urgent', priority: 'URGENT', deletedAt: new Date('2026-01-04T00:00:00.000Z'), createdAt: new Date('2026-01-04T00:00:00.000Z') },
        ],
      });
    });

    after(async () => {
      if (!db) return;
      if (organization?.id) await db.organization.delete({ where: { id: organization.id } });
      if (user?.id || outsider?.id) {
        await db.user.deleteMany({ where: { id: { in: [user?.id, outsider?.id].filter(Boolean) } } });
      }
      await db.$disconnect();
    });

    test('orders URGENT, HIGH, MEDIUM, LOW before applying pagination with stable ties', async () => {
      const firstPage = await listProjectTasks({
        projectId: project.id,
        userId: user.id,
        skip: 0,
        take: 3,
        sortBy: 'priority',
        sortOrder: 'asc',
      }, db);
      const secondPage = await listProjectTasks({
        projectId: project.id,
        userId: user.id,
        skip: 3,
        take: 3,
        sortBy: 'priority',
        sortOrder: 'asc',
      }, db);

      assert.deepEqual(firstPage.items.map((task) => task.id), [
        taskIds.urgent,
        taskIds.highEarly,
        taskIds.highLate,
      ]);
      assert.deepEqual(secondPage.items.map((task) => task.id), [
        taskIds.medium,
        taskIds.low,
      ]);
      assert.equal(firstPage.total, 5);
      assert.equal(secondPage.total, 5);
      assert.equal(firstPage.items.some((task) => task.id === taskIds.deletedUrgent), false);
    });

    test('supports reverse priority order and applies status filters to both rows and count', async () => {
      const result = await listProjectTasks({
        projectId: project.id,
        userId: user.id,
        skip: 0,
        take: 10,
        statuses: ['DONE'],
        sortBy: 'priority',
        sortOrder: 'desc',
      }, db);

      assert.deepEqual(result.items.map((task) => task.id), [taskIds.low]);
      assert.equal(result.total, 1);
    });

    test('does not return tasks to a user outside the project organization', async () => {
      await assert.rejects(
        listProjectTasks({
          projectId: project.id,
          userId: outsider.id,
          skip: 0,
          take: 10,
          sortBy: 'priority',
          sortOrder: 'asc',
        }, db),
        (error) => error.statusCode === 404 && error.code === 'PROJECT_NOT_FOUND',
      );
    });
  },
);
