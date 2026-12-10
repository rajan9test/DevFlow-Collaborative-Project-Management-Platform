import { prisma as defaultPrisma } from '../config/database.js';
import { ORG_ROLES } from '../middleware/role.middleware.js';
import { MAX_ENTRY_SECONDS } from '../schemas/time-entry.schema.js';
import { createPaginatedResult } from '../utils/pagination.js';

const OVERLAP_CONSTRAINT = 'TimeEntry_no_overlap';
const MANAGER_ROLES = new Set([ORG_ROLES.OWNER, ORG_ROLES.ADMIN]);

const ENTRY_FIELDS = {
  id: true,
  taskId: true,
  userId: true,
  startedAt: true,
  endedAt: true,
  durationSeconds: true,
  note: true,
  createdAt: true,
  updatedAt: true,
};

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Prisma has no error code for exclusion violations (Postgres 23P01), but its
// message names the violated constraint.
function isOverlapError(error) {
  return String(error?.message ?? '').includes(OVERLAP_CONSTRAINT);
}

function addSeconds(date, seconds) {
  return new Date(date.getTime() + seconds * 1000);
}

/**
 * Time tracking rules. Every lookup is scoped through task -> project -> organization,
 * and the organization comes from the route after authorizeRoles has confirmed
 * membership, so records of other tenants resolve to 404.
 */
export function createTimeEntryService({ db = defaultPrisma, now = () => new Date() } = {}) {
  async function requireTask(organizationId, taskId) {
    const task = await db.task.findFirst({
      where: { id: taskId, project: { organizationId } },
      select: { id: true },
    });
    if (!task) throw httpError(404, 'Task not found');
  }

  async function requireEntry(organizationId, entryId) {
    const entry = await db.timeEntry.findFirst({
      where: { id: entryId, task: { project: { organizationId } } },
      select: ENTRY_FIELDS,
    });
    if (!entry) throw httpError(404, 'Time entry not found');
    return entry;
  }

  // Authors manage their own entries; organization owners and admins manage any.
  function assertCanManage(entry, actor) {
    if (entry.userId !== actor.userId && !MANAGER_ROLES.has(actor.role)) {
      throw httpError(403, 'You can only change your own time entries');
    }
  }

  // The database is the final guard against overlaps, including concurrent requests.
  async function writeEntry(operation, overlapMessage) {
    try {
      return await operation();
    } catch (error) {
      if (isOverlapError(error)) throw httpError(409, overlapMessage);
      throw error;
    }
  }

  async function startTimer({ organizationId, taskId, actor, note }) {
    await requireTask(organizationId, taskId);

    const running = await db.timeEntry.findFirst({
      where: { userId: actor.userId, endedAt: null },
      select: { id: true },
    });
    if (running) throw httpError(409, 'You already have a running timer');

    return writeEntry(
      () =>
        db.timeEntry.create({
          data: { taskId, userId: actor.userId, startedAt: now(), note },
          select: ENTRY_FIELDS,
        }),
      'You already have a running timer'
    );
  }

  async function stopTimer({ organizationId, entryId, actor }) {
    const entry = await requireEntry(organizationId, entryId);
    assertCanManage(entry, actor);
    if (entry.endedAt) throw httpError(409, 'Timer is already stopped');

    const endedAt = now();
    const durationSeconds = Math.max(
      0,
      Math.floor((endedAt.getTime() - entry.startedAt.getTime()) / 1000)
    );
    if (durationSeconds > MAX_ENTRY_SECONDS) {
      throw httpError(
        400,
        'Timer ran longer than 24 hours; update the entry with the actual duration instead'
      );
    }

    // Conditional update so two concurrent stops cannot both succeed.
    const { count } = await db.timeEntry.updateMany({
      where: { id: entry.id, endedAt: null },
      data: { endedAt, durationSeconds },
    });
    if (count === 0) throw httpError(409, 'Timer is already stopped');

    return db.timeEntry.findUnique({ where: { id: entry.id }, select: ENTRY_FIELDS });
  }

  async function createManualEntry({
    organizationId,
    taskId,
    actor,
    startedAt,
    durationSeconds,
    note,
  }) {
    await requireTask(organizationId, taskId);

    const endedAt = addSeconds(startedAt, durationSeconds);
    if (endedAt > now()) throw httpError(400, 'Time entries cannot end in the future');

    return writeEntry(
      () =>
        db.timeEntry.create({
          data: { taskId, userId: actor.userId, startedAt, endedAt, durationSeconds, note },
          select: ENTRY_FIELDS,
        }),
      'Time entry overlaps another entry for this user'
    );
  }

  async function updateEntry({ organizationId, entryId, actor, changes }) {
    const entry = await requireEntry(organizationId, entryId);
    assertCanManage(entry, actor);

    const data = {};
    if (changes.note !== undefined) data.note = changes.note;

    if (changes.startedAt !== undefined || changes.durationSeconds !== undefined) {
      const startedAt = changes.startedAt ?? entry.startedAt;
      const durationSeconds = changes.durationSeconds ?? entry.durationSeconds;
      data.startedAt = startedAt;

      if (durationSeconds === null) {
        // Running timer: only its start moves; stopping sets the end.
        if (startedAt > now()) throw httpError(400, 'Start time cannot be in the future');
      } else {
        // Setting a duration on a running timer also finishes it.
        const endedAt = addSeconds(startedAt, durationSeconds);
        if (endedAt > now()) throw httpError(400, 'Time entries cannot end in the future');
        data.endedAt = endedAt;
        data.durationSeconds = durationSeconds;
      }
    }

    return writeEntry(
      () => db.timeEntry.update({ where: { id: entry.id }, data, select: ENTRY_FIELDS }),
      'Time entry overlaps another entry for this user'
    );
  }

  async function deleteEntry({ organizationId, entryId, actor }) {
    const entry = await requireEntry(organizationId, entryId);
    assertCanManage(entry, actor);

    const { count } = await db.timeEntry.deleteMany({ where: { id: entry.id } });
    if (count === 0) throw httpError(404, 'Time entry not found');
  }

  async function listTaskEntries({ organizationId, taskId, pagination }) {
    await requireTask(organizationId, taskId);

    const where = { taskId };
    const [items, total] = await Promise.all([
      db.timeEntry.findMany({
        where,
        orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
        skip: pagination.skip,
        take: pagination.take,
        select: ENTRY_FIELDS,
      }),
      db.timeEntry.count({ where }),
    ]);

    return createPaginatedResult(items, { page: pagination.page, limit: pagination.limit, total });
  }

  // Totals count finished entries only; a running timer has no duration yet.
  async function getTaskSummary({ organizationId, taskId }) {
    await requireTask(organizationId, taskId);

    const result = await db.timeEntry.aggregate({
      where: { taskId, endedAt: { not: null } },
      _sum: { durationSeconds: true },
      _count: { _all: true },
    });

    return {
      taskId,
      totalSeconds: result._sum.durationSeconds ?? 0,
      entryCount: result._count._all,
    };
  }

  async function getProjectSummary({ organizationId, projectId }) {
    const project = await db.project.findFirst({
      where: { id: projectId, organizationId },
      select: { id: true },
    });
    if (!project) throw httpError(404, 'Project not found');

    const groups = await db.timeEntry.groupBy({
      by: ['taskId'],
      where: { endedAt: { not: null }, task: { projectId } },
      _sum: { durationSeconds: true },
      _count: { _all: true },
      orderBy: { taskId: 'asc' },
    });

    const tasks = groups.map((group) => ({
      taskId: group.taskId,
      totalSeconds: group._sum.durationSeconds ?? 0,
      entryCount: group._count._all,
    }));

    return {
      projectId,
      totalSeconds: tasks.reduce((sum, task) => sum + task.totalSeconds, 0),
      entryCount: tasks.reduce((sum, task) => sum + task.entryCount, 0),
      tasks,
    };
  }

  return {
    startTimer,
    stopTimer,
    createManualEntry,
    updateEntry,
    deleteEntry,
    listTaskEntries,
    getTaskSummary,
    getProjectSummary,
  };
}

export const timeEntryService = createTimeEntryService();
