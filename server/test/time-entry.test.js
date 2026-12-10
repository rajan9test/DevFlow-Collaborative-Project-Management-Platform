import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTimeEntryService } from '../src/services/time-entry.service.js';
import { createTimeEntryHandlers } from '../src/controllers/time-entry.controller.js';
import {
  MAX_ENTRY_SECONDS,
  manualEntrySchema,
  taskParamsSchema,
  updateEntrySchema,
} from '../src/schemas/time-entry.schema.js';

const ORG = '00000000-0000-4000-8000-000000000001';
const TASK = '00000000-0000-4000-8000-000000000002';
const PROJECT = '00000000-0000-4000-8000-000000000003';
const ENTRY = '00000000-0000-4000-8000-000000000004';
const fixedNow = new Date('2026-12-10T12:00:00.000Z');

const alice = { userId: 'alice', role: 'MEMBER' };
const bob = { userId: 'bob', role: 'MEMBER' };
const admin = { userId: 'admin', role: 'ADMIN' };

const overlapError = () =>
  new Error('conflicting key value violates exclusion constraint "TimeEntry_no_overlap"');

function runningEntry(overrides = {}) {
  return {
    id: ENTRY,
    taskId: TASK,
    userId: alice.userId,
    startedAt: new Date('2026-12-10T11:00:00.000Z'),
    endedAt: null,
    durationSeconds: null,
    note: null,
    ...overrides,
  };
}

function finishedEntry(overrides = {}) {
  return runningEntry({
    endedAt: new Date('2026-12-10T11:30:00.000Z'),
    durationSeconds: 1800,
    ...overrides,
  });
}

// Fake Prisma client: each test overrides only the calls it cares about.
function makeService({ task, project, timeEntry } = {}) {
  const calls = [];
  const record = (name, fn) => async (args) => {
    calls.push({ name, args });
    return fn(args);
  };
  const db = {
    task: { findFirst: record('task.findFirst', task ?? (() => ({ id: TASK }))) },
    project: { findFirst: record('project.findFirst', project ?? (() => ({ id: PROJECT }))) },
    timeEntry: Object.fromEntries(
      Object.entries({
        findFirst: () => null,
        findUnique: () => finishedEntry(),
        create: ({ data }) => ({ id: ENTRY, ...data }),
        updateMany: () => ({ count: 1 }),
        update: ({ data }) => ({ id: ENTRY, ...data }),
        deleteMany: () => ({ count: 1 }),
        findMany: () => [],
        count: () => 0,
        aggregate: () => ({ _sum: { durationSeconds: null }, _count: { _all: 0 } }),
        groupBy: () => [],
        ...timeEntry,
      }).map(([name, fn]) => [name, record(`timeEntry.${name}`, fn)])
    ),
  };
  const service = createTimeEntryService({ db, now: () => fixedNow });
  const callsTo = (name) => calls.filter((call) => call.name === name);
  return { service, callsTo };
}

describe('time entry service: tenant scoping', () => {
  test('task lookups are scoped to the organization from the route', async () => {
    const { service, callsTo } = makeService();
    await service.getTaskSummary({ organizationId: ORG, taskId: TASK });
    assert.deepEqual(callsTo('task.findFirst')[0].args.where, {
      id: TASK,
      project: { organizationId: ORG },
    });
  });

  test('a task from another organization is reported as not found', async () => {
    const { service, callsTo } = makeService({ task: () => null });
    await assert.rejects(service.startTimer({ organizationId: ORG, taskId: TASK, actor: alice }), {
      statusCode: 404,
      message: 'Task not found',
    });
    assert.equal(callsTo('timeEntry.create').length, 0);
  });

  test('entry lookups are scoped through task and project to the organization', async () => {
    const { service, callsTo } = makeService({
      timeEntry: { findFirst: () => runningEntry() },
    });
    await service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: alice });
    assert.deepEqual(callsTo('timeEntry.findFirst')[0].args.where, {
      id: ENTRY,
      task: { project: { organizationId: ORG } },
    });
  });

  test('an entry from another organization is reported as not found', async () => {
    const { service } = makeService();
    await assert.rejects(
      service.updateEntry({
        organizationId: ORG,
        entryId: ENTRY,
        actor: alice,
        changes: { note: 'x' },
      }),
      { statusCode: 404 }
    );
  });

  test('a project from another organization is reported as not found', async () => {
    const { service } = makeService({ project: () => null });
    await assert.rejects(service.getProjectSummary({ organizationId: ORG, projectId: PROJECT }), {
      statusCode: 404,
      message: 'Project not found',
    });
  });
});

describe('time entry service: timers', () => {
  test('starting a timer records the server time for the acting user', async () => {
    const { service, callsTo } = makeService();
    await service.startTimer({ organizationId: ORG, taskId: TASK, actor: alice, note: 'Review' });
    assert.deepEqual(callsTo('timeEntry.create')[0].args.data, {
      taskId: TASK,
      userId: alice.userId,
      startedAt: fixedNow,
      note: 'Review',
    });
  });

  test('a second timer is rejected while one is running', async () => {
    const { service, callsTo } = makeService({
      timeEntry: { findFirst: () => ({ id: 'other-entry' }) },
    });
    await assert.rejects(service.startTimer({ organizationId: ORG, taskId: TASK, actor: alice }), {
      statusCode: 409,
    });
    assert.equal(callsTo('timeEntry.create').length, 0);
  });

  test('a concurrent start that loses the database race returns 409', async () => {
    const { service } = makeService({
      timeEntry: {
        create: () => {
          throw overlapError();
        },
      },
    });
    await assert.rejects(service.startTimer({ organizationId: ORG, taskId: TASK, actor: alice }), {
      statusCode: 409,
      message: 'You already have a running timer',
    });
  });

  test('unrelated database errors are not masked as conflicts', async () => {
    const { service } = makeService({
      timeEntry: {
        create: () => {
          throw new Error('connection lost');
        },
      },
    });
    await assert.rejects(service.startTimer({ organizationId: ORG, taskId: TASK, actor: alice }), {
      message: 'connection lost',
    });
  });

  test('stopping computes whole seconds from the server clock', async () => {
    const { service, callsTo } = makeService({
      timeEntry: { findFirst: () => runningEntry() },
    });
    await service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: alice });
    assert.deepEqual(callsTo('timeEntry.updateMany')[0].args, {
      where: { id: ENTRY, endedAt: null },
      data: { endedAt: fixedNow, durationSeconds: 3600 },
    });
  });

  test("another member cannot stop someone else's timer", async () => {
    const { service } = makeService({ timeEntry: { findFirst: () => runningEntry() } });
    await assert.rejects(service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: bob }), {
      statusCode: 403,
    });
  });

  test("an organization admin can stop someone else's timer", async () => {
    const { service } = makeService({ timeEntry: { findFirst: () => runningEntry() } });
    await service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: admin });
  });

  test('stopping an already stopped timer returns 409', async () => {
    const { service } = makeService({ timeEntry: { findFirst: () => finishedEntry() } });
    await assert.rejects(service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: alice }), {
      statusCode: 409,
    });
  });

  test('a concurrent stop that finds the timer already stopped returns 409', async () => {
    const { service } = makeService({
      timeEntry: { findFirst: () => runningEntry(), updateMany: () => ({ count: 0 }) },
    });
    await assert.rejects(service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: alice }), {
      statusCode: 409,
    });
  });

  test('a timer running longer than the maximum cannot be stopped automatically', async () => {
    const startedAt = new Date(fixedNow.getTime() - (MAX_ENTRY_SECONDS + 1) * 1000);
    const { service, callsTo } = makeService({
      timeEntry: { findFirst: () => runningEntry({ startedAt }) },
    });
    await assert.rejects(service.stopTimer({ organizationId: ORG, entryId: ENTRY, actor: alice }), {
      statusCode: 400,
    });
    assert.equal(callsTo('timeEntry.updateMany').length, 0);
  });
});

describe('time entry service: manual entries and edits', () => {
  test('a manual entry derives its end from the start and duration', async () => {
    const { service, callsTo } = makeService();
    const startedAt = new Date('2026-12-10T09:00:00.000Z');
    await service.createManualEntry({
      organizationId: ORG,
      taskId: TASK,
      actor: alice,
      startedAt,
      durationSeconds: 5400,
    });
    const { data } = callsTo('timeEntry.create')[0].args;
    assert.equal(data.userId, alice.userId);
    assert.equal(data.endedAt.toISOString(), '2026-12-10T10:30:00.000Z');
    assert.equal(data.durationSeconds, 5400);
  });

  test('a manual entry that ends in the future is rejected', async () => {
    const { service } = makeService();
    await assert.rejects(
      service.createManualEntry({
        organizationId: ORG,
        taskId: TASK,
        actor: alice,
        startedAt: new Date('2026-12-10T11:30:00.000Z'),
        durationSeconds: 3600,
      }),
      { statusCode: 400, message: 'Time entries cannot end in the future' }
    );
  });

  test('a manual entry overlapping another entry returns 409', async () => {
    const { service } = makeService({
      timeEntry: {
        create: () => {
          throw overlapError();
        },
      },
    });
    await assert.rejects(
      service.createManualEntry({
        organizationId: ORG,
        taskId: TASK,
        actor: alice,
        startedAt: new Date('2026-12-10T09:00:00.000Z'),
        durationSeconds: 60,
      }),
      { statusCode: 409 }
    );
  });

  test('changing the duration recomputes the end time', async () => {
    const { service, callsTo } = makeService({ timeEntry: { findFirst: () => finishedEntry() } });
    await service.updateEntry({
      organizationId: ORG,
      entryId: ENTRY,
      actor: alice,
      changes: { durationSeconds: 600 },
    });
    const { data } = callsTo('timeEntry.update')[0].args;
    assert.equal(data.endedAt.toISOString(), '2026-12-10T11:10:00.000Z');
    assert.equal(data.durationSeconds, 600);
  });

  test('editing only the note leaves the recorded times untouched', async () => {
    const { service, callsTo } = makeService({ timeEntry: { findFirst: () => finishedEntry() } });
    await service.updateEntry({
      organizationId: ORG,
      entryId: ENTRY,
      actor: alice,
      changes: { note: null },
    });
    assert.deepEqual(callsTo('timeEntry.update')[0].args.data, { note: null });
  });

  test('setting a duration on a running timer finishes it', async () => {
    const { service, callsTo } = makeService({ timeEntry: { findFirst: () => runningEntry() } });
    await service.updateEntry({
      organizationId: ORG,
      entryId: ENTRY,
      actor: alice,
      changes: { durationSeconds: 1200 },
    });
    const { data } = callsTo('timeEntry.update')[0].args;
    assert.equal(data.endedAt.toISOString(), '2026-12-10T11:20:00.000Z');
  });

  test("a member cannot edit or delete someone else's entry", async () => {
    const { service, callsTo } = makeService({ timeEntry: { findFirst: () => finishedEntry() } });
    await assert.rejects(
      service.updateEntry({
        organizationId: ORG,
        entryId: ENTRY,
        actor: bob,
        changes: { note: 'x' },
      }),
      { statusCode: 403 }
    );
    await assert.rejects(service.deleteEntry({ organizationId: ORG, entryId: ENTRY, actor: bob }), {
      statusCode: 403,
    });
    assert.equal(callsTo('timeEntry.update').length, 0);
    assert.equal(callsTo('timeEntry.deleteMany').length, 0);
  });

  test("owners and admins can edit and delete anyone's entry", async () => {
    const { service } = makeService({ timeEntry: { findFirst: () => finishedEntry() } });
    const owner = { userId: 'owner', role: 'OWNER' };
    await service.updateEntry({
      organizationId: ORG,
      entryId: ENTRY,
      actor: owner,
      changes: { note: 'x' },
    });
    await service.deleteEntry({ organizationId: ORG, entryId: ENTRY, actor: admin });
  });
});

describe('time entry service: totals', () => {
  test('task totals count finished entries only', async () => {
    const { service, callsTo } = makeService({
      timeEntry: { aggregate: () => ({ _sum: { durationSeconds: 5400 }, _count: { _all: 3 } }) },
    });
    const summary = await service.getTaskSummary({ organizationId: ORG, taskId: TASK });
    assert.deepEqual(summary, { taskId: TASK, totalSeconds: 5400, entryCount: 3 });
    assert.deepEqual(callsTo('timeEntry.aggregate')[0].args.where, {
      taskId: TASK,
      endedAt: { not: null },
    });
  });

  test('a task without entries totals zero', async () => {
    const { service } = makeService();
    const summary = await service.getTaskSummary({ organizationId: ORG, taskId: TASK });
    assert.deepEqual(summary, { taskId: TASK, totalSeconds: 0, entryCount: 0 });
  });

  test('project totals add up the per-task totals', async () => {
    const { service } = makeService({
      timeEntry: {
        groupBy: () => [
          { taskId: 'task-a', _sum: { durationSeconds: 3600 }, _count: { _all: 2 } },
          { taskId: 'task-b', _sum: { durationSeconds: 900 }, _count: { _all: 1 } },
        ],
      },
    });
    const summary = await service.getProjectSummary({ organizationId: ORG, projectId: PROJECT });
    assert.equal(summary.totalSeconds, 4500);
    assert.equal(summary.entryCount, 3);
    assert.equal(summary.tasks.length, 2);
  });
});

describe('time entry request schemas', () => {
  const validManual = { startedAt: '2026-12-10T09:00:00Z', durationSeconds: 60 };

  test('accepts a valid manual entry and converts the start to a Date', () => {
    const result = manualEntrySchema.parse(validManual);
    assert.ok(result.startedAt instanceof Date);
  });

  for (const durationSeconds of [0, -60, 1.5, MAX_ENTRY_SECONDS + 1, '60']) {
    test(`rejects a duration of ${JSON.stringify(durationSeconds)}`, () => {
      assert.equal(manualEntrySchema.safeParse({ ...validManual, durationSeconds }).success, false);
    });
  }

  test('rejects malformed start times', () => {
    assert.equal(
      manualEntrySchema.safeParse({ ...validManual, startedAt: 'yesterday' }).success,
      false
    );
  });

  test('rejects client-supplied ownership or tenant fields', () => {
    assert.equal(manualEntrySchema.safeParse({ ...validManual, userId: 'bob' }).success, false);
    assert.equal(updateEntrySchema.safeParse({ organizationId: ORG }).success, false);
  });

  test('an update must change at least one field', () => {
    assert.equal(updateEntrySchema.safeParse({}).success, false);
  });

  test('route ids must be UUIDs', () => {
    assert.equal(
      taskParamsSchema.safeParse({ organizationId: ORG, taskId: '1 OR 1=1' }).success,
      false
    );
  });
});

describe('time entry controller', () => {
  test('the acting user and role come from the authenticated request', async () => {
    let received;
    const handlers = createTimeEntryHandlers({
      service: {
        startTimer: async (input) => {
          received = input;
          return { id: ENTRY };
        },
      },
    });
    const req = {
      user: { id: 'alice' },
      membership: { role: 'MEMBER' },
      validated: { params: { organizationId: ORG, taskId: TASK }, body: {} },
    };
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
      },
    };
    await handlers.startTimer(req, res, assert.fail);
    assert.deepEqual(received.actor, { userId: 'alice', role: 'MEMBER' });
    assert.equal(res.statusCode, 201);
  });

  test('service errors reach the shared error handler', async () => {
    const failure = Object.assign(new Error('Task not found'), { statusCode: 404 });
    const handlers = createTimeEntryHandlers({
      service: {
        getTaskSummary: async () => {
          throw failure;
        },
      },
    });
    let forwarded;
    await handlers.getTaskSummary({ validated: { params: {} } }, {}, (error) => {
      forwarded = error;
    });
    assert.equal(forwarded, failure);
  });
});
