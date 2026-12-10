import { prisma } from '../config/database.js';
import { AppError } from '../utils/app-error.js';

const ELEVATED_ORG_ROLES = new Set(['OWNER', 'ADMIN']);

/**
 * Soft-deletes a task inside an interactive database transaction with strict
 * organization/project tenant isolation and role/ownership authorization.
 *
 * Comments & Activity History Policy:
 * - Comments associated with the task are preserved (never hard-deleted) so
 *   historical discussions remain intact and auditable, while parent task
 *   queries exclude soft-deleted tasks (`deletedAt !== null`).
 * - Existing activity history is preserved intact, and if an activity delegate
 *   exists on the Prisma client, a `TASK_DELETED` audit event is recorded inside
 *   the same transaction.
 */
export async function deleteTask(
  { taskId, actorId, projectId = undefined, organizationId = undefined },
  db = prisma
) {
  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: {
        id: taskId,
        deletedAt: null,
        ...(projectId ? { projectId } : {})
      },
      include: {
        project: {
          select: {
            id: true,
            organizationId: true,
            status: true
          }
        }
      }
    });

    if (!task) {
      throw new AppError(404, 'Task not found', 'TASK_NOT_FOUND');
    }

    const tenantOrgId = task.project.organizationId;

    // Enforce explicit organization scope header/query when supplied
    if (organizationId && tenantOrgId !== organizationId) {
      throw new AppError(403, 'Task does not belong to the requested organization', 'TENANT_FORBIDDEN');
    }

    // Verify the authenticated actor belongs to the owning organization
    const membership = await tx.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: actorId,
          organizationId: tenantOrgId
        }
      }
    });

    if (!membership) {
      throw new AppError(403, 'You do not have access to this organization', 'TENANT_FORBIDDEN');
    }

    // Prevent mutations inside archived projects
    if (task.project.status === 'ARCHIVED') {
      throw new AppError(409, 'Cannot delete tasks in an archived project', 'PROJECT_ARCHIVED');
    }

    const normalizedRole = String(membership.role || '').toUpperCase();
    const isElevatedOrgMember = ELEVATED_ORG_ROLES.has(normalizedRole);
    const isTaskCreator = task.creatorId === actorId;

    if (!isElevatedOrgMember && !isTaskCreator) {
      throw new AppError(
        403,
        'Only an organization owner/admin or the task creator can delete this task',
        'FORBIDDEN'
      );
    }

    const deletedAt = new Date();

    // Guard update on deletedAt: null so concurrent delete requests cannot double-delete
    const updateResult = await tx.task.updateMany({
      where: {
        id: task.id,
        deletedAt: null
      },
      data: {
        deletedAt,
        deletedById: actorId
      }
    });

    if (updateResult.count !== 1) {
      throw new AppError(404, 'Task not found or already deleted', 'TASK_NOT_FOUND');
    }

    // Preserve comments (archive/hide if a comment table exists; never hard-delete)
    let commentsAffected = 0;
    if (typeof tx.comment?.updateMany === 'function') {
      const commentResult = await tx.comment.updateMany({
        where: { taskId: task.id, deletedAt: null },
        data: { deletedAt }
      });
      commentsAffected = commentResult.count ?? 0;
    }

    // Preserve activity history and append a TASK_DELETED audit event when supported
    let activityRecorded = false;
    if (typeof tx.activity?.create === 'function') {
      await tx.activity.create({
        data: {
          organizationId: tenantOrgId,
          projectId: task.projectId,
          taskId: task.id,
          actorId,
          action: 'TASK_DELETED',
          metadata: {
            title: task.title,
            previousStatus: task.status,
            deletedAt: deletedAt.toISOString()
          }
        }
      });
      activityRecorded = true;
    }

    return {
      id: task.id,
      projectId: task.projectId,
      organizationId: tenantOrgId,
      deletedAt: deletedAt.toISOString(),
      deletedById: actorId,
      commentsPolicy: 'PRESERVED',
      commentsArchivedCount: commentsAffected,
      activityHistoryPolicy: 'PRESERVED',
      activityRecorded
    };
  });
}
