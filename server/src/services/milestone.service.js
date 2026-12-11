import { prisma as defaultPrisma } from '../config/database.js';
import { projectAccessWhere } from './project.service.js';
import { createHttpError } from '../utils/http-error.js';

function assertActor(userId) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw createHttpError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
}

async function findAuthorizedProject(tx, { projectId, userId, write = false }) {
  const project = await tx.project.findFirst({
    where: projectAccessWhere(projectId, userId),
    select: {
      id: true,
      organization: {
        select: {
          memberships: {
            where: { userId },
            select: { role: true },
            take: 1,
          },
        },
      },
      members: {
        where: { userId },
        select: { role: true },
        take: 1,
      },
    },
  });

  if (!project) {
    throw createHttpError(404, 'PROJECT_NOT_FOUND', 'Project not found');
  }

  if (write) {
    const organizationRole = project.organization.memberships[0]?.role;
    const projectRole = project.members[0]?.role;
    if (!['OWNER', 'ADMIN'].includes(organizationRole) && projectRole !== 'MANAGER') {
      throw createHttpError(
        403,
        'FORBIDDEN',
        'Only organization OWNER/ADMIN or the project manager can manage milestones'
      );
    }
  }

  return project;
}

function handleTransactionConflict(error) {
  if (error?.code === 'P2034') {
    throw createHttpError(
      409,
      'MILESTONE_UPDATE_CONFLICT',
      'Project permissions or milestone details changed concurrently; retry the request'
    );
  }
  throw error;
}

export function createMilestoneService(prisma = defaultPrisma) {
  async function listProjectMilestones({ projectId, userId, skip = 0, take = 20 }) {
    assertActor(userId);

    return prisma.$transaction(async (tx) => {
      const project = await findAuthorizedProject(tx, { projectId, userId });
      const where = { projectId: project.id };
      const [items, total] = await Promise.all([
        tx.milestone.findMany({
          where,
          skip,
          take,
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
        }),
        tx.milestone.count({ where }),
      ]);
      return { items, total };
    });
  }

  async function getMilestone({ projectId, milestoneId, userId }) {
    assertActor(userId);
    const milestone = await prisma.milestone.findFirst({
      where: {
        id: milestoneId,
        projectId,
        project: {
          organization: { memberships: { some: { userId } } },
        },
      },
    });
    if (!milestone) {
      throw createHttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone not found');
    }
    return milestone;
  }

  async function createMilestone({ projectId, userId, data }) {
    assertActor(userId);
    try {
      return await prisma.$transaction(
        async (tx) => {
          const project = await findAuthorizedProject(tx, { projectId, userId, write: true });
          return tx.milestone.create({
            data: {
              projectId: project.id,
              title: data.title,
              description: data.description ?? null,
              dueDate: new Date(`${data.dueDate}T00:00:00.000Z`),
              status: data.status ?? 'UPCOMING',
            },
          });
        },
        { isolationLevel: 'Serializable' }
      );
    } catch (error) {
      handleTransactionConflict(error);
    }
  }

  async function updateMilestone({ projectId, milestoneId, userId, updates }) {
    assertActor(userId);
    try {
      return await prisma.$transaction(
        async (tx) => {
          const project = await findAuthorizedProject(tx, { projectId, userId, write: true });
          const existing = await tx.milestone.findFirst({
            where: { id: milestoneId, projectId: project.id },
            select: { id: true },
          });
          if (!existing) {
            throw createHttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone not found');
          }

          const data = { ...updates };
          if (data.dueDate !== undefined) {
            data.dueDate = new Date(`${data.dueDate}T00:00:00.000Z`);
          }
          return tx.milestone.update({
            where: { id: existing.id },
            data,
          });
        },
        { isolationLevel: 'Serializable' }
      );
    } catch (error) {
      handleTransactionConflict(error);
    }
  }

  async function deleteMilestone({ projectId, milestoneId, userId }) {
    assertActor(userId);
    try {
      return await prisma.$transaction(
        async (tx) => {
          const project = await findAuthorizedProject(tx, { projectId, userId, write: true });
          const existing = await tx.milestone.findFirst({
            where: { id: milestoneId, projectId: project.id },
            select: { id: true },
          });
          if (!existing) {
            throw createHttpError(404, 'MILESTONE_NOT_FOUND', 'Milestone not found');
          }
          await tx.milestone.delete({ where: { id: existing.id } });
          return { id: existing.id, projectId: project.id };
        },
        { isolationLevel: 'Serializable' }
      );
    } catch (error) {
      handleTransactionConflict(error);
    }
  }

  return {
    listProjectMilestones,
    getMilestone,
    createMilestone,
    updateMilestone,
    deleteMilestone,
  };
}
