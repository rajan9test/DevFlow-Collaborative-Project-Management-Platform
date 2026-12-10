import { Prisma } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/database.js';
import { projectAccessWhere } from './project.service.js';
import { createHttpError } from '../utils/http-error.js';
import { TASK_STATUSES } from './task-status.service.js';

const ELEVATED_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function listProjectTasks(
  { projectId, userId, skip = 0, take = 20, statuses = [], sortBy = 'dueDate', sortOrder = 'asc' },
  db = defaultPrisma,
) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw createHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  if (!Number.isInteger(skip) || skip < 0 || !Number.isInteger(take) || take < 1 || take > 100) {
    throw createHttpError(400, 'INVALID_PAGINATION', 'Invalid pagination parameters');
  }

  const sortableFields = new Set(['createdAt', 'updatedAt', 'dueDate', 'priority', 'title', 'status']);
  if (!Array.isArray(statuses) || statuses.some((status) => !TASK_STATUSES.includes(status))) {
    throw createHttpError(400, 'INVALID_TASK_STATUS_FILTER', 'One or more task statuses are invalid');
  }
  if (!sortableFields.has(sortBy) || !['asc', 'desc'].includes(sortOrder)) {
    throw createHttpError(400, 'INVALID_TASK_SORT', 'Invalid task sort options');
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
    ...(statuses.length ? { status: { in: statuses } } : {}),
  };
  const taskQuery = sortBy === 'priority'
    ? db.$queryRaw(Prisma.sql\`
        SELECT
          task."id",
          task."projectId",
          task."title",
          task."description",
          task."status",
          task."priority",
          task."dueDate",
          task."creatorId",
          task."assigneeId",
          task."createdAt",
          task."updatedAt",
          CASE
            WHEN assignee."id" IS NULL THEN NULL
            ELSE jsonb_build_object('id', assignee."id", 'name', assignee."name")
          END AS "assignee"
        FROM "Task" AS task
        INNER JOIN "Project" AS project ON project."id" = task."projectId"
        INNER JOIN "Membership" AS membership
          ON membership."organizationId" = project."organizationId"
          AND membership."userId" = ${userId}
        LEFT JOIN "User" AS assignee ON assignee."id" = task."assigneeId"
        WHERE task."projectId" = ${project.id}
          AND task."deletedAt" IS NULL
          ${statuses.length ? Prisma.sql\`AND task."status" IN (${Prisma.join(statuses)})\` : Prisma.empty}
        ORDER BY CASE task."priority"
          WHEN 'URGENT' THEN 0
          WHEN 'HIGH' THEN 1
          WHEN 'MEDIUM' THEN 2
          WHEN 'LOW' THEN 3
          ELSE 4
        END ${sortOrder === 'desc' ? Prisma.raw('DESC') : Prisma.raw('ASC')},
        task."createdAt" ASC,
        task."id" ASC
        LIMIT ${take} OFFSET ${skip}
      \`)
    : db.task.findMany({
      where, skip, take,
      orderBy: [{ [sortBy]: sortOrder }, ...(sortBy === 'createdAt' ? [] : [{ createdAt: 'asc' }]), { id: 'asc' }],
      select: {
        id: true, projectId: true, title: true, description: true,
        status: true, priority: true, dueDate: true, creatorId: true, assigneeId: true,
        assignee: { select: { id: true, name: true } },
      },
    });
  const [items, total] = await Promise.all([taskQuery, db.task.count({ where })]);
  return { items, total };
}

export async function createTask(
  { projectId, userId, title, description = null, priority = 'MEDIUM', dueDate = null, assigneeId = null },
  db = defaultPrisma,
) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw createHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }

  return db.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: projectAccessWhere(projectId, userId),
      select: { id: true, organizationId: true, status: true },
    });
    if (!project) {
      throw createHttpError(404, 'PROJECT_NOT_FOUND', 'Project not found');
    }
    if (project.status === 'ARCHIVED') {
      throw createHttpError(409, 'PROJECT_ARCHIVED', 'Cannot create tasks in an archived project');
    }

    if (assigneeId) {
      const assigneeMembership = await tx.membership.findUnique({
        where: { userId_organizationId: { userId: assigneeId, organizationId: project.organizationId } },
        select: { user: { select: { isActive: true } } },
      });
      if (!assigneeMembership || assigneeMembership.user?.isActive !== true) {
        throw createHttpError(422, 'INVALID_ASSIGNEE', 'Assignee must be an active member of the project organization');
      }
    }

    const parsedDueDate = dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null;
    const task = await tx.task.create({
      data: {
        projectId: project.id,
        title: title.trim(),
        description: description?.trim() || null,
        status: 'TODO',
        priority,
        dueDate: parsedDueDate,
        creatorId: userId,
        assigneeId: assigneeId || null,
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        creatorId: true,
        assigneeId: true,
        assignee: { select: { id: true, name: true } },
      },
    });

    if (tx.auditLog?.create) {
      await tx.auditLog.create({
        data: {
          organizationId: project.organizationId,
          actorId: userId,
          action: 'TASK_CREATED',
          entityType: 'TASK',
          entityId: task.id,
        },
      });
    }

    return task;
  });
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
