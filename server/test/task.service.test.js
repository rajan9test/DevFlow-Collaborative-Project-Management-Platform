import test from 'node:test';
import assert from 'node:assert/strict';
import { listProjectTasks } from '../src/services/task.service.js';
import { listTasksSchema } from '../src/routes/task.routes.js';

const projectId = '8f43c1d4-55c9-4c91-a2e7-1b8e8fc2d7e4';
const userId = '6d8bdfec-d8b4-4b61-9cb3-33cc6ee48e35';
const fixtureIds = {
  assignee: '20000000-0000-4000-8000-000000000001',
  outsider: '30000000-0000-4000-8000-000000000001',
  organization: '40000000-0000-4000-8000-000000000001',
  otherOrganization: '50000000-0000-4000-8000-000000000001',
  siblingProject: '60000000-0000-4000-8000-000000000001',
  otherOrganizationProject: '70000000-0000-4000-8000-000000000001',
  emptyProject: '80000000-0000-4000-8000-000000000001',
  alphaOne: '90000000-0000-4000-8000-000000000001',
  alphaTwo: '90000000-0000-4000-8000-000000000002',
  middle: '90000000-0000-4000-8000-000000000003',
  zulu: '90000000-0000-4000-8000-000000000004',
  siblingTask: 'a0000000-0000-4000-8000-000000000001',
  otherOrganizationTask: 'b0000000-0000-4000-8000-000000000001'
};

function createInMemoryPrisma() {
  const member = {
    id: userId,
    name: 'Project Member',
    email: 'member@integration.invalid',
    passwordHash: 'private-member-hash'
  };
  const assignee = {
    id: fixtureIds.assignee,
    name: 'Task Assignee',
    email: 'assignee@integration.invalid',
    passwordHash: 'private-assignee-hash'
  };
  const fixture = {
    users: [
      member,
      assignee,
      {
        id: fixtureIds.outsider,
        name: 'Unrelated User',
        email: 'outsider@integration.invalid',
        passwordHash: 'private-outsider-hash'
      }
    ],
    organizations: [
      { id: fixtureIds.organization, name: 'Member Organization' },
      { id: fixtureIds.otherOrganization, name: 'Other Organization' }
    ],
    memberships: [
      { userId, organizationId: fixtureIds.organization },
      { userId: fixtureIds.assignee, organizationId: fixtureIds.organization }
    ],
    projects: [
      { id: projectId, organizationId: fixtureIds.organization },
      { id: fixtureIds.siblingProject, organizationId: fixtureIds.organization },
      { id: fixtureIds.otherOrganizationProject, organizationId: fixtureIds.otherOrganization },
      { id: fixtureIds.emptyProject, organizationId: fixtureIds.organization }
    ],
    tasks: [
      {
        id: fixtureIds.alphaOne,
        projectId,
        creatorId: userId,
        title: 'Alpha',
        description: null,
        status: 'TODO',
        priority: 'LOW',
        dueDate: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee
      },
      {
        id: fixtureIds.alphaTwo,
        projectId,
        creatorId: userId,
        title: 'Alpha',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: null,
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        assignee: null
      },
      {
        id: fixtureIds.middle,
        projectId,
        creatorId: userId,
        title: 'Middle',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: null,
        createdAt: new Date('2026-01-03T00:00:00.000Z'),
        updatedAt: new Date('2026-01-03T00:00:00.000Z'),
        assignee
      },
      {
        id: fixtureIds.zulu,
        projectId,
        creatorId: userId,
        title: 'Zulu',
        description: null,
        status: 'TODO',
        priority: 'HIGH',
        dueDate: null,
        createdAt: new Date('2026-01-04T00:00:00.000Z'),
        updatedAt: new Date('2026-01-04T00:00:00.000Z'),
        assignee: null
      },
      {
        id: fixtureIds.siblingTask,
        projectId: fixtureIds.siblingProject,
        creatorId: userId,
        title: 'Sibling Project Task',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: null,
        createdAt: new Date('2026-01-05T00:00:00.000Z'),
        updatedAt: new Date('2026-01-05T00:00:00.000Z'),
        assignee: null
      },
      {
        id: fixtureIds.otherOrganizationTask,
        projectId: fixtureIds.otherOrganizationProject,
        creatorId: userId,
        title: 'Other Organization Task',
        description: null,
        status: 'TODO',
        priority: 'MEDIUM',
        dueDate: null,
        createdAt: new Date('2026-01-06T00:00:00.000Z'),
        updatedAt: new Date('2026-01-06T00:00:00.000Z'),
        assignee: null
      }
    ]
  };
  const calls = {
    projectFindFirst: [],
    taskFindMany: [],
    taskCount: []
  };

  function matchesWhere(task, where) {
    return task.projectId === where.projectId &&
      (!where.status || where.status.in.includes(task.status));
  }

  function compareValues(left, right) {
    if (left === right) return 0;
    if (left === null || left === undefined) return -1;
    if (right === null || right === undefined) return 1;
    const leftValue = left instanceof Date ? left.getTime() : left;
    const rightValue = right instanceof Date ? right.getTime() : right;
    return leftValue < rightValue ? -1 : 1;
  }

  function selectTask(task, selection) {
    const selected = {};
    for (const [field, fieldSelection] of Object.entries(selection)) {
      if (fieldSelection === true) {
        selected[field] = task[field];
      } else if (field === 'assignee') {
        selected.assignee = task.assignee
          ? Object.fromEntries(Object.keys(fieldSelection.select).map((key) => [key, task.assignee[key]]))
          : null;
      }
    }
    return selected;
  }

  const prismaClient = {
    project: {
      findFirst: async (args) => {
        calls.projectFindFirst.push(args);
        const project = fixture.projects.find(({ id }) => id === args.where.id);
        if (!project) return null;
        const requiredUserId = args.where.organization.memberships.some.userId;
        const hasMembership = fixture.memberships.some(
          (membership) => membership.organizationId === project.organizationId &&
            membership.userId === requiredUserId
        );
        return hasMembership ? { id: project.id } : null;
      }
    },
    task: {
      findMany: async (args) => {
        calls.taskFindMany.push(args);
        const rows = fixture.tasks.filter((task) => matchesWhere(task, args.where));
        rows.sort((left, right) => {
          for (const order of args.orderBy) {
            const [[field, direction]] = Object.entries(order);
            const comparison = compareValues(left[field], right[field]);
            if (comparison !== 0) return direction === 'asc' ? comparison : -comparison;
          }
          return 0;
        });
        return rows
          .slice(args.skip, args.skip + args.take)
          .map((task) => selectTask(task, args.select));
      },
      count: async (args) => {
        calls.taskCount.push(args);
        return fixture.tasks.filter((task) => matchesWhere(task, args.where)).length;
      }
    },
    $transaction: async (queries) => Promise.all(queries)
  };

  return { fixture, calls, prismaClient };
}

function getValidatedOptions(query, requestedProjectId = projectId, requestedUserId = userId) {
  const parsed = listTasksSchema.parse({
    params: { projectId: requestedProjectId },
    query
  });
  return {
    ...parsed.params,
    ...parsed.query,
    userId: requestedUserId
  };
}

test('lists only authorized project tasks and returns a safe assignee summary', async () => {
  const { fixture, calls, prismaClient } = createInMemoryPrisma();
  const result = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'asc', limit: '100' }),
    prismaClient
  });

  assert.deepEqual(result.tasks.map((task) => task.id), [
    fixtureIds.alphaOne,
    fixtureIds.alphaTwo,
    fixtureIds.middle,
    fixtureIds.zulu
  ]);
  assert.equal(result.tasks.some((task) => task.id === fixtureIds.siblingTask), false);
  assert.equal(result.tasks.some((task) => task.id === fixtureIds.otherOrganizationTask), false);
  assert.deepEqual(calls.projectFindFirst[0].where, {
    id: projectId,
    organization: { memberships: { some: { userId } } }
  });
  assert.equal(calls.taskFindMany[0].where.projectId, projectId);

  const assignedTask = result.tasks.find((task) => task.id === fixtureIds.alphaOne);
  assert.deepEqual(assignedTask.assignee, {
    id: fixture.users[1].id,
    name: fixture.users[1].name
  });
  assert.equal('email' in assignedTask.assignee, false);
  assert.equal('passwordHash' in assignedTask.assignee, false);
  assert.equal('creatorId' in assignedTask, false);
  assert.equal(result.tasks.find((task) => task.id === fixtureIds.alphaTwo).assignee, null);
});

test('returns the inaccessible-project error before querying tasks', async () => {
  const { calls, prismaClient } = createInMemoryPrisma();

  for (const [requestedProjectId, requestedUserId] of [
    [projectId, fixtureIds.outsider],
    [fixtureIds.otherOrganizationProject, userId]
  ]) {
    await assert.rejects(
      listProjectTasks({
        ...getValidatedOptions({}, requestedProjectId, requestedUserId),
        prismaClient
      }),
      (error) => error.statusCode === 404 && error.message === 'Project not found'
    );
  }

  assert.equal(calls.taskFindMany.length, 0);
  assert.equal(calls.taskCount.length, 0);
});

test('applies ascending and descending sorting, pagination, and deterministic ID tie-breaking', async () => {
  const { prismaClient } = createInMemoryPrisma();
  const ascendingFirstPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'asc', page: '1', limit: '2' }),
    prismaClient
  });
  const ascendingSecondPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'asc', page: '2', limit: '2' }),
    prismaClient
  });
  const descendingFirstPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'desc', page: '1', limit: '2' }),
    prismaClient
  });
  const descendingSecondPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'desc', page: '2', limit: '2' }),
    prismaClient
  });

  assert.deepEqual(ascendingFirstPage.tasks.map((task) => task.id), [fixtureIds.alphaOne, fixtureIds.alphaTwo]);
  assert.deepEqual(ascendingSecondPage.tasks.map((task) => task.title), ['Middle', 'Zulu']);
  assert.deepEqual(descendingFirstPage.tasks.map((task) => task.title), ['Zulu', 'Middle']);
  assert.deepEqual(descendingSecondPage.tasks.map((task) => task.id), [fixtureIds.alphaOne, fixtureIds.alphaTwo]);
  assert.deepEqual(ascendingFirstPage.pagination, { page: 1, limit: 2, total: 4, totalPages: 2 });
  assert.deepEqual(ascendingSecondPage.pagination, { page: 2, limit: 2, total: 4, totalPages: 2 });
});

test('applies multiple status filters and returns no rows for an unmatched status', async () => {
  const { calls, prismaClient } = createInMemoryPrisma();
  const filtered = await listProjectTasks({
    ...getValidatedOptions({ status: 'TODO,NO_MATCHING_STORED_STATUS', limit: '100' }),
    prismaClient
  });

  assert.equal(filtered.tasks.length, 4);
  assert.deepEqual(calls.taskFindMany[0].where.status.in, ['TODO', 'NO_MATCHING_STORED_STATUS']);
  assert.deepEqual(calls.taskCount[0].where, calls.taskFindMany[0].where);

  const unmatched = await listProjectTasks({
    ...getValidatedOptions({ status: 'NO_MATCHING_STORED_STATUS' }),
    prismaClient
  });
  assert.deepEqual(unmatched.tasks, []);
  assert.equal(unmatched.pagination.total, 0);
});

test('handles empty projects, beyond-last pages, and unassigned tasks', async () => {
  const { prismaClient } = createInMemoryPrisma();
  const emptyProject = await listProjectTasks({
    ...getValidatedOptions({}, fixtureIds.emptyProject),
    prismaClient
  });
  const beyondLastPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', page: '5', limit: '1' }),
    prismaClient
  });
  const unassignedTaskPage = await listProjectTasks({
    ...getValidatedOptions({ sortBy: 'title', sortOrder: 'asc', page: '2', limit: '1' }),
    prismaClient
  });

  assert.deepEqual(emptyProject.tasks, []);
  assert.deepEqual(emptyProject.pagination, { page: 1, limit: 20, total: 0, totalPages: 0 });
  assert.deepEqual(beyondLastPage.tasks, []);
  assert.equal(beyondLastPage.pagination.total, 4);
  assert.equal(unassignedTaskPage.tasks[0].id, fixtureIds.alphaTwo);
  assert.equal(unassignedTaskPage.tasks[0].assignee, null);
});

test('rejects invalid task-list query values', () => {
  for (const query of [
    { page: '0' },
    { limit: '101' },
    { sortBy: 'passwordHash' },
    { sortOrder: 'sideways' },
    { status: 'TODO,,TODO' },
    { unexpected: 'value' }
  ]) {
    assert.equal(
      listTasksSchema.safeParse({ params: { projectId }, query }).success,
      false,
      `expected query to be rejected: ${JSON.stringify(query)}`
    );
  }
});

test('lists project tasks with pagination and status filtering', async () => {
  let findManyArguments;
  let projectArguments;
  const publicTask = {
    id: 'a43bde8e-5f1d-44fe-9b9e-6bb9e5f38eb1',
    title: 'Prepare API specification',
    description: null,
    status: 'TODO',
    priority: 'MEDIUM',
    dueDate: null,
    createdAt: new Date('2026-12-10T10:25:39.086Z'),
    updatedAt: new Date('2026-12-10T10:25:39.086Z'),
    assignee: {
      id: userId,
      name: 'Student',
      email: 'private@example.com',
      passwordHash: 'private'
    },
    creatorId: 'private-creator',
    projectId
  };
  const prismaClient = {
    project: {
      findFirst: async (args) => {
        projectArguments = args;
        return { id: projectId };
      }
    },
    task: {
      findMany: async (args) => {
        findManyArguments = args;
        return [publicTask];
      },
      count: async () => 1
    },
    $transaction: async (queries) => Promise.all(queries)
  };

  const result = await listProjectTasks({
    projectId,
    userId,
    statuses: ['TODO', 'IN_PROGRESS'],
    page: 1,
    limit: 20,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    prismaClient
  });

  assert.equal(findManyArguments.where.status.in[0], 'TODO');
  assert.equal(findManyArguments.skip, 0);
  assert.equal(findManyArguments.take, 20);
  assert.equal(findManyArguments.where.projectId, projectId);
  assert.deepEqual(findManyArguments.orderBy, [{ createdAt: 'desc' }, { id: 'asc' }]);
  assert.deepEqual(projectArguments.where, {
    id: projectId,
    organization: { memberships: { some: { userId } } }
  });
  assert.deepEqual(result.pagination, { page: 1, limit: 20, total: 1, totalPages: 1 });
  assert.equal('email' in result.tasks[0].assignee, false);
  assert.equal('passwordHash' in result.tasks[0].assignee, false);
  assert.equal('creatorId' in result.tasks[0], false);
  assert.deepEqual(findManyArguments.select.assignee.select, { id: true, name: true });
  assert.equal(findManyArguments.select.assignee.select.email, undefined);
  assert.equal(findManyArguments.select.assignee.select.passwordHash, undefined);
});

test('uses database pagination and stable ascending sorting on later pages', async () => {
  let findManyArguments;
  const prismaClient = {
    project: { findFirst: async () => ({ id: projectId }) },
    task: {
      findMany: async (args) => {
        findManyArguments = args;
        return [];
      },
      count: async () => 101
    },
    $transaction: async (queries) => Promise.all(queries)
  };

  const result = await listProjectTasks({
    projectId,
    userId,
    statuses: [],
    page: 2,
    limit: 100,
    sortBy: 'title',
    sortOrder: 'asc',
    prismaClient
  });

  assert.equal(findManyArguments.skip, 100);
  assert.equal(findManyArguments.take, 100);
  assert.deepEqual(findManyArguments.orderBy, [{ title: 'asc' }, { id: 'asc' }]);
  assert.deepEqual(result.pagination, { page: 2, limit: 100, total: 101, totalPages: 2 });
  assert.deepEqual(result.tasks, []);
});

test('returns null assignees and empty results for pages beyond available tasks', async () => {
  const task = {
    id: 'a43bde8e-5f1d-44fe-9b9e-6bb9e5f38eb1',
    title: 'Unassigned task',
    description: null,
    status: 'TODO',
    priority: 'LOW',
    dueDate: null,
    createdAt: new Date('2026-12-10T10:25:39.086Z'),
    updatedAt: new Date('2026-12-10T10:25:39.086Z'),
    assignee: null
  };
  const prismaClient = {
    project: { findFirst: async () => ({ id: projectId }) },
    task: {
      findMany: async ({ skip }) => skip === 0 ? [task] : [],
      count: async () => 1
    },
    $transaction: async (queries) => Promise.all(queries)
  };

  const firstPage = await listProjectTasks({
    projectId,
    userId,
    statuses: [],
    page: 1,
    limit: 1,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    prismaClient
  });

  assert.equal(firstPage.tasks.length, 1);
  assert.equal(firstPage.tasks[0].assignee, null);

  const beyondAvailable = await listProjectTasks({
    projectId,
    userId,
    statuses: [],
    page: 5,
    limit: 1,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    prismaClient
  });
  assert.deepEqual(beyondAvailable.tasks, []);
  assert.equal(beyondAvailable.pagination.totalPages, 1);
});

test('returns an empty collection and zero totals for projects without tasks', async () => {
  const prismaClient = {
    project: { findFirst: async () => ({ id: projectId }) },
    task: {
      findMany: async () => [],
      count: async () => 0
    },
    $transaction: async (queries) => Promise.all(queries)
  };

  const result = await listProjectTasks({
    projectId,
    userId,
    statuses: [],
    page: 1,
    limit: 20,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    prismaClient
  });

  assert.deepEqual(result, {
    tasks: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
  });
});

test('returns 404 for a project outside the user organization membership', async () => {
  const prismaClient = {
    project: {
      findFirst: async () => null
    }
  };

  await assert.rejects(
    listProjectTasks({
      projectId,
      userId,
      statuses: [],
      page: 1,
      limit: 20,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      prismaClient
    }),
    (error) => error.statusCode === 404
  );
});

test('validates schema-compatible status strings and pagination boundaries', () => {
  const valid = listTasksSchema.safeParse({
    params: { projectId },
    query: { status: 'TODO,IN_PROGRESS', page: '1', limit: '100', sortBy: 'status', sortOrder: 'asc' }
  });
  assert.equal(valid.success, true);
  assert.deepEqual(valid.data.query.statuses, ['TODO', 'IN_PROGRESS']);

  const invalidPage = listTasksSchema.safeParse({
    params: { projectId },
    query: { page: '0' }
  });
  assert.equal(invalidPage.success, false);

  const invalidLimit = listTasksSchema.safeParse({
    params: { projectId },
    query: { limit: '101' }
  });
  assert.equal(invalidLimit.success, false);

  const unsafeOffset = listTasksSchema.safeParse({
    params: { projectId },
    query: { page: '9007199254740991', limit: '100' }
  });
  assert.equal(unsafeOffset.success, false);

  const unsupportedBySchema = listTasksSchema.safeParse({
    params: { projectId },
    query: { status: 'BLOCKED' }
  });
  assert.equal(unsupportedBySchema.success, true);

  const emptyStatus = listTasksSchema.safeParse({
    params: { projectId },
    query: { status: 'TODO,,DONE' }
  });
  assert.equal(emptyStatus.success, false);

  const invalidProjectId = listTasksSchema.safeParse({
    params: { projectId: 'not-a-uuid' },
    query: {}
  });
  assert.equal(invalidProjectId.success, false);

  const invalidSort = listTasksSchema.safeParse({
    params: { projectId },
    query: { sortBy: 'passwordHash' }
  });
  assert.equal(invalidSort.success, false);

  const invalidDirection = listTasksSchema.safeParse({
    params: { projectId },
    query: { sortOrder: 'sideways' }
  });
  assert.equal(invalidDirection.success, false);

  const unknownQuery = listTasksSchema.safeParse({
    params: { projectId },
    query: { organizationId: 'untrusted' }
  });
  assert.equal(unknownQuery.success, false);
});
