import { prisma } from '../config/database.js';
import { httpError } from '../utils/http-error.js';

export async function listProjectTasks({
  projectId,
  userId,
  statuses,
  page,
  limit,
  sortBy,
  sortOrder,
  prismaClient = prisma
}) {
  const project = await prismaClient.project.findFirst({
    where: {
      id: projectId,
      organization: {
        memberships: {
          some: { userId }
        }
      }
    },
    select: { id: true }
  });

  if (!project) {
    throw httpError(404, 'Project not found');
  }

  const where = {
    projectId,
    ...(statuses.length ? { status: { in: statuses } } : {})
  };
  const skip = (page - 1) * limit;
  const taskQueries = [
    prismaClient.task.findMany({
      where,
      skip,
      take: limit,
      orderBy: [
        { [sortBy]: sortOrder },
        { id: 'asc' }
      ],
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        createdAt: true,
        updatedAt: true,
        assignee: {
          select: {
            id: true,
            name: true
          }
        }
      }
    }),
    prismaClient.task.count({ where })
  ];

  const [tasks, total] = await prismaClient.$transaction(taskQueries);

  return {
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      assignee: task.assignee
        ? {
            id: task.assignee.id,
            name: task.assignee.name
          }
        : null
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}
