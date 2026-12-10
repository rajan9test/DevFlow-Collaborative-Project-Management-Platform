import { prisma as defaultPrisma } from '../config/database.js';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];

function serviceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function projectAccessWhere(userId, projectId) {
  return {
    ...(projectId ? { id: projectId } : {}),
    organization: { memberships: { some: { userId } } }
  };
}

export async function listProjectTasks({ db = defaultPrisma, userId, projectId, skip = 0, take = 100 }) {
  const project = await db.project.findFirst({ where: projectAccessWhere(userId, projectId), select: { id: true } });
  if (!project) throw serviceError('Project not found', 404);

  const [items, total] = await Promise.all([
    db.task.findMany({
      where: { projectId },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      skip, take,
      select: { id: true, projectId: true, title: true, description: true, status: true, priority: true, dueDate: true, assigneeId: true }
    }),
    db.task.count({ where: { projectId } })
  ]);
  return { items, total };
}

export async function updateTaskStatus({ db = defaultPrisma, userId, taskId, status }) {
  const task = await db.task.findFirst({
    where: { id: taskId, project: { organization: { memberships: { some: { userId } } } } },
    select: { id: true }
  });
  if (!task) throw serviceError('Task not found', 404);

  return db.task.update({
    where: { id: taskId }, data: { status },
    select: { id: true, projectId: true, title: true, description: true, status: true, priority: true, dueDate: true, assigneeId: true }
  });
}
