import { prisma as defaultPrisma } from '../config/database.js';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'BLOCKED'];

export const ALLOWED_STATUS_TRANSITIONS = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['TODO', 'IN_REVIEW', 'BLOCKED', 'DONE'],
  IN_REVIEW: ['IN_PROGRESS', 'BLOCKED', 'DONE'],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
  DONE: ['IN_PROGRESS', 'IN_REVIEW'],
};

function createHttpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function isValidStatusTransition(fromStatus, toStatus) {
  if (fromStatus === toStatus) {
    return TASK_STATUSES.includes(toStatus);
  }
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  return Array.isArray(allowed) && allowed.includes(toStatus);
}

/**
 * Changes a task's status after verifying tenant membership and workflow rules.
 */
export async function changeTaskStatus({ taskId, projectId, status, userId, db = defaultPrisma }) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw createHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }

  if (!TASK_STATUSES.includes(status)) {
    throw createHttpError(400, 'INVALID_TASK_STATUS', `Unsupported task status: ${status}`);
  }

  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: { id: taskId, deletedAt: null, ...(projectId ? { projectId } : {}) },
      include: {
        project: {
          select: {
            id: true,
            organizationId: true,
            status: true,
          },
        },
      },
    });

    if (!task) {
      throw createHttpError(404, 'TASK_NOT_FOUND', 'Task not found');
    }

    const membership = await tx.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId: task.project.organizationId,
        },
      },
    });

    if (!membership) {
      throw createHttpError(403, 'FORBIDDEN', 'You do not have access to this task');
    }

    if (task.project.status === 'ARCHIVED') {
      throw createHttpError(409, 'PROJECT_ARCHIVED', 'Cannot change tasks in an archived project');
    }

    if (task.status === status) {
      return task;
    }

    if (!isValidStatusTransition(task.status, status)) {
      throw createHttpError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Cannot transition task from ${task.status} to ${status}`
      );
    }

    return tx.task.update({
      where: { id: taskId },
      data: { status },
    });
  });
}
