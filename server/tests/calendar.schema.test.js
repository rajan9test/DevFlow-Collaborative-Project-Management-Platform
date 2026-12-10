
import test from 'node:test';
import assert from 'node:assert/strict';
import { getCalendarEvents } from '../src/services/calendar.service.js';

function createMockDb(projects = []) {
  let receivedQuery;

  return {
    project: {
      findMany: async (query) => {
        receivedQuery = query;
        return projects;
      },
    },
    getReceivedQuery: () => receivedQuery,
  };
}

const baseQuery = {
  from: '2026-01-01',
  to: '2026-01-10',
  timezone: 'UTC',
  page: 1,
  limit: 20,
};

test('returns project deadlines, task due dates, and milestones', async () => {
  const db = createMockDb([
    {
      id: 'project-1',
      name: 'Website Project',
      deadline: new Date('2026-01-05T12:00:00.000Z'),
      tasks: [
        {
          id: 'task-1',
          title: 'Build login page',
          status: 'TODO',
          priority: 'HIGH',
          dueDate: new Date('2026-01-03T10:00:00.000Z'),
        },
      ],
      milestones: [
        {
          id: 'milestone-1',
          title: 'First Release',
          description: 'Release version one',
          dueDate: new Date('2026-01-04T10:00:00.000Z'),
        },
      ],
    },
  ]);

  const result = await getCalendarEvents({
    userId: 'user-1',
    query: baseQuery,
    db,
  });

  assert.equal(result.events.length, 3);

  assert.deepEqual(
    result.events.map((event) => event.type),
    ['TASK_DUE_DATE', 'MILESTONE', 'PROJECT_DEADLINE']
  );

  assert.equal(result.events[0].resourceId, 'task-1');
  assert.equal(result.events[1].resourceId, 'milestone-1');
  assert.equal(result.events[2].resourceId, 'project-1');

  assert.equal(result.events[0].projectId, 'project-1');
});

test('uses timezone-aware UTC boundaries for the requested local dates', async () => {
  const db = createMockDb();

  await getCalendarEvents({
    userId: 'user-1',
    query: {
      ...baseQuery,
      from: '2026-01-01',
      to: '2026-01-01',
      timezone: 'Asia/Kolkata',
    },
    db,
  });

  const dateFilter = db.getReceivedQuery().select.tasks.where.dueDate;

  assert.equal(
    dateFilter.gte.toISOString(),
    '2025-12-31T18:30:00.000Z'
  );

  assert.equal(
    dateFilter.lt.toISOString(),
    '2026-01-01T18:30:00.000Z'
  );
});

test('filters projects using the authenticated user database membership', async () => {
  const db = createMockDb();

  await getCalendarEvents({
    userId: 'user-123',
    query: baseQuery,
    db,
  });

  const query = db.getReceivedQuery();

  assert.deepEqual(
    query.where.organization.memberships.some,
    { userId: 'user-123' }
  );

  assert.equal(
    Object.hasOwn(query.where, 'organizationId'),
    false
  );
});

test('sorts events and applies pagination correctly', async () => {
  const db = createMockDb([
    {
      id: 'project-1',
      name: 'Website Project',
      deadline: new Date('2026-01-05T12:00:00.000Z'),
      tasks: [
        {
          id: 'task-2',
          title: 'Second task',
          status: 'TODO',
          priority: 'LOW',
          dueDate: new Date('2026-01-03T12:00:00.000Z'),
        },
        {
          id: 'task-1',
          title: 'First task',
          status: 'TODO',
          priority: 'HIGH',
          dueDate: new Date('2026-01-02T12:00:00.000Z'),
        },
      ],
      milestones: [],
    },
  ]);

  const result = await getCalendarEvents({
    userId: 'user-1',
    query: {
      ...baseQuery,
      page: 2,
      limit: 1,
    },
    db,
  });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].resourceId, 'task-2');

  assert.deepEqual(result.pagination, {
    page: 2,
    limit: 1,
    total: 3,
    totalPages: 3,
    hasNextPage: true,
    hasPrevPage: true,
  });
});

test('rejects a calendar date range longer than 90 days', async () => {
  const db = createMockDb();

  await assert.rejects(
    getCalendarEvents({
      userId: 'user-1',
      query: {
        ...baseQuery,
        from: '2026-01-01',
        to: '2026-04-01',
      },
      db,
    }),
    (error) => {
      assert.equal(error.statusCode, 400);
      assert.match(error.message, /cannot exceed 90 days/);
      return true;
    }
  );

  assert.equal(db.getReceivedQuery(), undefined);
});

test('rejects requests without an authenticated user', async () => {
  const db = createMockDb();

  await assert.rejects(
    getCalendarEvents({
      userId: '',
      query: baseQuery,
      db,
    }),
    (error) => {
      assert.equal(error.statusCode, 401);
      assert.equal(error.message, 'Authentication required');
      return true;
    }
  );

  assert.equal(db.getReceivedQuery(), undefined);
});

test('returns correct pagination metadata when no events exist', async () => {
  const db = createMockDb();

  const result = await getCalendarEvents({
    userId: 'user-1',
    query: baseQuery,
    db,
  });

  assert.deepEqual(result.events, []);

  assert.deepEqual(result.pagination, {
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  });
});
