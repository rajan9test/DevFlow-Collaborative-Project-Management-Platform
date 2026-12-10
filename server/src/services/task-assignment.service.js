import { prisma as defaultPrisma } from '../config/database.js';

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Assign or unassign a task using the task's persisted project organization
 * as the tenant boundary. Both the acting user and assignee must be current,
 * active members of that organization.
 */
export async function assignTask(
  { taskId, projectId, actorId, assigneeId },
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
      select: {
        id: true,
        projectId: true,
        assigneeId: true,
        project: { select: { organizationId: true, status: true } },
      },
    });

    if (!task) {
      throw httpError(404, 'Task not found', 'TASK_NOT_FOUND');
    }

    if (task.project.status === 'ARCHIVED') {
      throw httpError(409, 'Cannot assign tasks in an archived project', 'PROJECT_ARCHIVED');
    }

    const organizationId = task.project.organizationId;
    const [actorMembership, assigneeMembership] = await Promise.all([
      tx.membership.findUnique({
        where: {
          userId_organizationId: { userId: actorId, organizationId },
        },
        select: { role: true },
      }),
      assigneeId !== null
        ? tx.membership.findUnique({
            where: {
              userId_organizationId: { userId: assigneeId, organizationId },
            },
            select: {
              userId: true,
              organizationId: true,
              user: { select: { name: true, isActive: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    if (!actorMembership) {
      throw httpError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
    }

    let assigneeSummary = null;
    if (assigneeId !== null) {
      if (!assigneeMembership || assigneeMembership.user?.isActive !== true) {
        throw httpError(
          422,
          'Assignee must be an active member of the task organization',
          'INVALID_ASSIGNEE',
        );
      }
      assigneeSummary = {
        name: assigneeMembership.user.name,
        isActive: assigneeMembership.user.isActive,
      };
    }

    const updated = await tx.task.update({
      where: { id: task.id },
      data: { assigneeId },
      select: {
        id: true,
        projectId: true,
        assigneeId: true,
        updatedAt: true,
      },
    });

    if (tx.auditLog?.create && task.assigneeId !== assigneeId) {
      await tx.auditLog.create({
        data: {
          organizationId,
          actorId,
          action: assigneeId === null ? 'TASK_UNASSIGNED' : 'TASK_ASSIGNED',
          entityType: 'TASK',
          entityId: task.id,
          metadata: assigneeSummary ? { assignee: assigneeSummary } : null,
        },
      });
    }

    return { ...updated, organizationId };
  }, { maxWait: 10000, timeout: 20000 });
}
