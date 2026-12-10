import { prisma as defaultPrisma } from '../config/database.js';

const ELEVATED_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Soft-delete a task after checking the task's persisted project organization and
 * the authenticated user's current membership in that organization.
 *
 * Organization IDs supplied by clients are treated only as consistency checks;
 * they never establish tenant access. The authorization decision always uses
 * the task -> project -> organization relation loaded from the database.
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
      where: {
        id: taskId,
        deletedAt: null,
        ...(projectId ? { projectId } : {}),
      },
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
      throw httpError(404, 'Task not found', 'TASK_NOT_FOUND');
    }

    const owningOrganizationId = task.project.organizationId;

    if (organizationId && organizationId !== owningOrganizationId) {
      throw httpError(403, 'Task does not belong to the requested organization', 'TENANT_FORBIDDEN');
    }

    const membership = await tx.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: actorId,
          organizationId: owningOrganizationId,
        },
      },
      select: {
        userId: true,
        organizationId: true,
        role: true,
      },
    });

    if (!membership) {
      throw httpError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
    }

    if (task.project.status === 'ARCHIVED') {
      throw httpError(409, 'Cannot delete tasks in an archived project', 'PROJECT_ARCHIVED');
    }

    const role = String(membership.role || '').toUpperCase();
    const isOwnerOrAdmin = ELEVATED_ROLES.has(role);
    const isCreator = task.creatorId === actorId;

    if (!isOwnerOrAdmin && !isCreator) {
      throw httpError(
        403,
        'Only an organization owner/admin or the task creator can delete this task',
        'FORBIDDEN',
      );
    }

    const deletedAt = new Date();
    const update = await tx.task.updateMany({
      where: {
        id: task.id,
        deletedAt: null,
      },
      data: {
        deletedAt,
        deletedById: actorId,
      },
    });

    // The conditional update makes repeated/concurrent deletes idempotently fail.
    if (update.count !== 1) {
      throw httpError(404, 'Task not found or already deleted', 'TASK_NOT_FOUND');
    }

    return {
      id: task.id,
      projectId: task.projectId,
      organizationId: owningOrganizationId,
      deletedAt: deletedAt.toISOString(),
      deletedById: actorId,
    };
  });
}
