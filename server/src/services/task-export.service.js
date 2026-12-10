
import { prisma as defaultPrisma } from '../config/database.js';
import {
  ALLOWED_EXPORT_FIELDS,
} from '../schemas/task-export.schema.js';

const BATCH_SIZE = 100;

const EXPORT_ROLES = new Set([
  'OWNER',
  'ADMIN',
  'MEMBER',
]);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

// Verify project access using database membership.
export async function authorizeTaskExport(
  { projectId, actorId },
  db = defaultPrisma,
) {
  if (!actorId) {
    throw httpError(
      401,
      'Authentication required',
      'UNAUTHENTICATED',
    );
  }

  const project = await db.project.findFirst({
    where: {
      id: projectId,
      organization: {
        memberships: {
          some: {
            userId: actorId,
          },
        },
      },
    },
    select: {
      id: true,
      organizationId: true,
      status: true,
    },
  });

  if (!project) {
    throw httpError(
      404,
      'Project not found',
      'PROJECT_NOT_FOUND',
    );
  }

  const membership = await db.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: actorId,
        organizationId: project.organizationId,
      },
    },
    select: {
      role: true,
    },
  });

  const role = String(
    membership?.role || '',
  ).trim().toUpperCase();

  if (!membership || !EXPORT_ROLES.has(role)) {
    throw httpError(
      403,
      'You do not have export permission',
      'FORBIDDEN',
    );
  }

  return project;
}

// Fetch authorized task data in bounded batches.
export async function* fetchTaskExportBatches(
  { projectId, actorId, fields, status, priority, assigneeId },
  db = defaultPrisma,
) {
  if (
    !Array.isArray(fields) ||
    fields.length === 0 ||
    fields.some(
      (field) => !ALLOWED_EXPORT_FIELDS.includes(field),
    )
  ) {
    throw httpError(
      400,
      'Invalid export fields',
      'INVALID_FIELDS',
    );
  }

  const select = { id: true };

  for (const field of fields) {
    select[field] = true;
  }

  let lastId;

  while (true) {
    const project = await authorizeTaskExport(
      { projectId, actorId },
      db,
    );

    const tasks = await db.task.findMany({
      where: {
        projectId: project.id,
        deletedAt: null,

        project: {
          organizationId: project.organizationId,
          organization: {
            memberships: {
              some: {
                userId: actorId,
                role: {
                  in: [...EXPORT_ROLES],
                },
              },
            },
          },
        },

        ...(status ? { status } : {}),
        ...(priority ? { priority } : {}),
        ...(assigneeId ? { assigneeId } : {}),
        ...(lastId ? { id: { gt: lastId } } : {}),
      },

      select,

      orderBy: {
        id: 'asc',
      },

      take: BATCH_SIZE,
    });

    if (tasks.length === 0) {
      break;
    }

    lastId = tasks[tasks.length - 1].id;

    yield tasks.map((task) =>
      fields.map((field) => task[field]),
    );

    if (tasks.length < BATCH_SIZE) {
      break;
    }
  }
}
