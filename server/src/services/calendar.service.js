
import { prisma as defaultPrisma } from '../config/database.js';
import { buildPaginationMeta } from '../utils/pagination.js';

const MAX_RANGE_DAYS = 90;

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function addDays(dateString, days) {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));

  return date.toISOString().slice(0, 10);
}

function getRangeDays(from, to) {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
  const [toYear, toMonth, toDay] = to.split('-').map(Number);

  const start = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const end = Date.UTC(toYear, toMonth - 1, toDay);

  return Math.floor((end - start) / 86400000) + 1;
}

/**
 * Converts midnight in a specified IANA timezone into a UTC Date.
 * This accounts for timezone offsets and daylight-saving changes.
 */
function getUtcBoundary(dateString, timeZone) {
  const [year, month, day] = dateString.split('-').map(Number);
  const target = Date.UTC(year, month - 1, day);

  let guess = target;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = formatter.formatToParts(new Date(guess));
    const values = {};

    for (const part of parts) {
      if (part.type !== 'literal') {
        values[part.type] = Number(part.value);
      }
    }

    const represented = Date.UTC(
      values.year,
      values.month - 1,
      values.day,
      values.hour,
      values.minute,
      values.second
    );

    const adjustment = target - represented;
    guess += adjustment;

    if (adjustment === 0) break;
  }

  return new Date(guess);
}

function compareEvents(a, b) {
  const dateDifference = new Date(a.date) - new Date(b.date);

  if (dateDifference !== 0) return dateDifference;

  const typeDifference = a.type.localeCompare(b.type);

  if (typeDifference !== 0) return typeDifference;

  return a.resourceId.localeCompare(b.resourceId);
}

export async function getCalendarEvents({
  userId,
  query,
  db = defaultPrisma,
}) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw httpError(401, 'Authentication required');
  }

  const { from, to, timezone, page = 1, limit = 20 } = query;

  if (getRangeDays(from, to) > MAX_RANGE_DAYS) {
    throw httpError(
      400,
      `Calendar date range cannot exceed ${MAX_RANGE_DAYS} days`
    );
  }

  const startAt = getUtcBoundary(from, timezone);
  const endAt = getUtcBoundary(addDays(to, 1), timezone);

  // Only fetch projects belonging to organizations where this user
  // currently has a membership in the database.
  const projects = await db.project.findMany({
    where: {
      organization: {
        memberships: {
          some: { userId },
        },
      },
    },
    select: {
      id: true,
      name: true,
      deadline: true,

      tasks: {
        where: {
          deletedAt: null,
          dueDate: {
            gte: startAt,
            lt: endAt,
          },
        },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
        },
      },

      milestones: {
        where: {
          dueDate: {
            gte: startAt,
            lt: endAt,
          },
        },
        select: {
          id: true,
          title: true,
          description: true,
          dueDate: true,
        },
      },
    },
  });

  const events = [];

  for (const project of projects) {
    if (
      project.deadline &&
      project.deadline >= startAt &&
      project.deadline < endAt
    ) {
      events.push({
        id: `PROJECT_DEADLINE:${project.id}`,
        type: 'PROJECT_DEADLINE',
        resourceId: project.id,
        projectId: project.id,
        projectName: project.name,
        title: project.name,
        date: project.deadline.toISOString(),
      });
    }

    for (const task of project.tasks) {
      events.push({
        id: `TASK_DUE_DATE:${task.id}`,
        type: 'TASK_DUE_DATE',
        resourceId: task.id,
        projectId: project.id,
        projectName: project.name,
        title: task.title,
        date: task.dueDate.toISOString(),
        status: task.status,
        priority: task.priority,
      });
    }

    for (const milestone of project.milestones) {
      events.push({
        id: `MILESTONE:${milestone.id}`,
        type: 'MILESTONE',
        resourceId: milestone.id,
        projectId: project.id,
        projectName: project.name,
        title: milestone.title,
        description: milestone.description,
        date: milestone.dueDate.toISOString(),
      });
    }
  }

  // Sort the combined event feed before applying pagination.
  events.sort(compareEvents);

  const total = events.length;
  const skip = (page - 1) * limit;
  const paginatedEvents = events.slice(skip, skip + limit);

  return {
    events: paginatedEvents,
    pagination: buildPaginationMeta({
      page,
      limit,
      total,
    }),
  };
}
