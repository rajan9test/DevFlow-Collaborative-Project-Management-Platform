import { prisma as defaultPrisma } from '../config/database.js';
import { sendSuccess } from '../utils/api-response.js';

const COMPLETED_STATUS = 'DONE';
const ACTIVE_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED'];
const DAY_MS = 24 * 60 * 60 * 1000;

function httpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function createAnalyticsController({ prisma = defaultPrisma, now = () => new Date() } = {}) {
  async function getOrganizationSummary(req, res, next) {
    try {
      const organizationId = req.validated?.params?.organizationId ?? req.params.organizationId;
      const userId = req.user?.id;
      if (!userId) throw httpError(401, 'UNAUTHENTICATED', 'Authentication required');

      const membership = await prisma.membership.findUnique({
        where: { userId_organizationId: { userId, organizationId } },
        select: { id: true },
      });
      // Conceal whether an organization exists when the caller is not a member.
      if (!membership) throw httpError(404, 'ORGANIZATION_NOT_FOUND', 'Organization not found');

      const current = now();
      const since = new Date(current.getTime() - 6 * DAY_MS);
      const taskWhere = { deletedAt: null, project: { organizationId } };
      const [projectCount, activeProjectCount, taskCount, completedTaskCount, overdueTaskCount, statusGroups, projectRows, auditEvents] = await Promise.all([
        prisma.project.count({ where: { organizationId } }),
        prisma.project.count({ where: { organizationId, status: 'ACTIVE' } }),
        prisma.task.count({ where: taskWhere }),
        prisma.task.count({ where: { ...taskWhere, status: COMPLETED_STATUS } }),
        prisma.task.count({ where: { ...taskWhere, dueDate: { lt: current }, status: { not: COMPLETED_STATUS } } }),
        prisma.task.groupBy({ by: ['status'], where: taskWhere, _count: { _all: true } }),
        prisma.project.findMany({
          where: { organizationId },
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          take: 8,
          select: { id: true, name: true, status: true },
        }),
        prisma.auditLog.findMany({
          where: { organizationId, entityType: 'TASK', createdAt: { gte: since } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 50,
          select: {
            id: true, action: true, entityId: true, metadata: true, createdAt: true,
            actor: { select: { name: true } },
          },
        }),
      ]);

      const activityByDay = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(since.getTime() + index * DAY_MS);
        return { date: date.toISOString().slice(0, 10), created: 0, completed: 0 };
      });
      const dayIndex = new Map(activityByDay.map((day, index) => [day.date, index]));
      for (const event of auditEvents) {
        const index = dayIndex.get(new Date(event.createdAt).toISOString().slice(0, 10));
        if (index === undefined) continue;
        if (event.action === 'TASK_CREATED') activityByDay[index].created += 1;
        if (event.action === 'STATUS_CHANGED' && event.metadata?.toStatus === COMPLETED_STATUS) {
          activityByDay[index].completed += 1;
        }
      }

      const countsByStatus = Object.fromEntries(statusGroups.map((group) => [group.status, group._count._all]));
      const projects = await Promise.all(projectRows.map(async (project) => {
        const counts = await prisma.task.groupBy({
          by: ['status'],
          where: { deletedAt: null, projectId: project.id },
          _count: { _all: true },
        });
        const totalTasks = counts.reduce((sum, group) => sum + group._count._all, 0);
        const doneTasks = counts.find((group) => group.status === COMPLETED_STATUS)?._count._all ?? 0;
        return { ...project, totalTasks, completedTasks: doneTasks, progress: totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0 };
      }));

      return sendSuccess(res, {
        message: 'Organization analytics retrieved successfully',
        data: {
          metrics: {
            projects: projectCount,
            activeProjects: activeProjectCount,
            tasks: taskCount,
            completedTasks: completedTaskCount,
            overdueTasks: overdueTaskCount,
          },
          taskStatuses: Object.entries(countsByStatus).map(([status, count]) => ({ status, count })),
          weeklyActivity: activityByDay,
          projects,
          recentActivity: auditEvents.slice(0, 8).map((event) => ({
            id: event.id,
            action: event.action,
            taskId: event.entityId,
            actorName: event.actor?.name ?? 'A teammate',
            createdAt: event.createdAt,
            metadata: event.metadata,
          })),
        },
      });
    } catch (error) {
      return next(error);
    }
  }

  return { getOrganizationSummary };
}

const handlers = createAnalyticsController();
export const getOrganizationSummary = handlers.getOrganizationSummary;
