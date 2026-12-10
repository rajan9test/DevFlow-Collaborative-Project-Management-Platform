import { prisma as defaultPrisma } from '../config/database.js';
import { projectAccessWhere } from './project.service.js';
import { createHttpError } from '../utils/http-error.js';

const ELEVATED_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function listProjectTasks(
  { projectId, userId, skip = 0, take = 20 },
  db = defaultPrisma,
) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw createHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  if (!Number.isInteger(skip) || skip < 0 || !Number.isInteger(take) || take < 1 || take > 100) {
    throw createHttpError(400, 'INVALID_PAGINATION', 'Invalid pagination parameters');
  }

  const project = await db.project.findFirst({
    where: projectAccessWhere(projectId, userId),
    select: { id: true },
  });
  if (!project) {
    throw createHttpError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }

  const where = {
    projectId: project.id,
    deletedAt: null,
    project: { organization: { memberships: { some: { userId } } } },
  };
  const [items, total] = await Promise.all([
    db.task.findMany({
      where, skip, take,
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true, projectId: true, title: true, description: true,
        status: true, priority: true, dueDate: true,
        assignee: { select: { name: true } },
      },
    }),
    db.task.count({ where }),
  ]);
  return { items, total };
}

/**
 * Soft-delete a task after checking the task's persisted project organization and
 * the authenticated user's current membership in that organization.
 * Organization IDs supplied by clients are consistency checks only.
 */
export async function deleteTask(
  { taskId, actorId, projectId, organizationId },
  db = defaultPrisma,
) {
  if (typeof actorId !== 'string' || actorId.trim().length === 0) {
    throw httpError(401, 'Authentication required', 'UNAUTHENTICATED');
  }

  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: { id: taskId, deletedAt: null, ...(projectId ? { projectId } : {}) },
      include: { project: { select: { id: true, organizationId: true, status: true } } },
    });
    if (!task) throw httpError(404, 'Task not found', 'TASK_NOT_FOUND');

    const owningOrganizationId = task.project.organizationId;
    if (organizationId && organizationId !== owningOrganizationId) {
      throw httpError(403, 'Task does not belong to the requested organization', 'TENANT_FORBIDDEN');
    }
    const membership = await tx.membership.findUnique({
      where: { userId_organizationId: { userId: actorId, organizationId: owningOrganizationId } },
      select: { userId: true, organizationId: true, role: true },
    });
    if (!membership) throw httpError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
    if (task.project.status === 'ARCHIVED') {
      throw httpError(409, 'Cannot delete tasks in an archived project', 'PROJECT_ARCHIVED');
    }

    const role = String(membership.role || '').toUpperCase();
    if (!ELEVATED_ROLES.has(role) && task.creatorId !== actorId) {
      throw httpError(403,
        'Only an organization owner/admin or the task creator can delete this task',
        'FORBIDDEN');
    }

    const deletedAt = new Date();
    const update = await tx.task.updateMany({
      where: { id: task.id, deletedAt: null },
      data: { deletedAt, deletedById: actorId },
    });
    if (update.count !== 1) throw httpError(404, 'Task not found or already deleted', 'TASK_NOT_FOUND');

    return {
      id: task.id, projectId: task.projectId, organizationId: owningOrganizationId,
      deletedAt: deletedAt.toISOString(), deletedById: actorId,
    };
  });
}
