import { prisma as defaultPrisma } from '../config/database.js';
import { parsePagination, createPaginatedResult } from '../utils/pagination.js';
import { sendSuccess } from '../utils/api-response.js';

const VALID_STATUSES = new Set(['ACTIVE', 'ARCHIVED', 'ON_HOLD', 'COMPLETED']);

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function createProjectController({ prisma = defaultPrisma } = {}) {
  async function listProjects(req, res, next) {
    try {
      const organizationId = req.validated?.params?.organizationId ?? req.params.organizationId;
      const query = req.validated?.query ?? req.query;
      const status = query.status?.trim().toUpperCase();
      if (status && !VALID_STATUSES.has(status)) {
        throw httpError(400, `Invalid status. Allowed values: ${[...VALID_STATUSES].join(', ')}`);
      }

      const pagination = parsePagination(query);
      const where = { organizationId, ...(status ? { status } : {}) };
      const [items, total] = await Promise.all([
        prisma.project.findMany({
          where,
          skip: pagination.skip,
          take: pagination.take,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            name: true,
            description: true,
            status: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
        prisma.project.count({ where }),
      ]);

      return sendSuccess(res, {
        message: 'Projects retrieved successfully',
        data: createPaginatedResult(items, {
          page: pagination.page,
          limit: pagination.limit,
          total,
        }),
      });
    } catch (error) {
      return next(error);
    }
  }

  async function getProject(req, res, next) {
    try {
      const { organizationId, projectId } = req.validated?.params ?? req.params;
      const project = await prisma.project.findFirst({
        where: { id: projectId, organizationId },
        select: {
          id: true,
          name: true,
          description: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      if (!project) throw httpError(404, 'Project not found');
      return sendSuccess(res, {
        message: 'Project retrieved successfully',
        data: project,
      });
    } catch (error) {
      return next(error);
    }
  }

  return { listProjects, getProject };
}

const handlers = createProjectController();
export const listProjects = handlers.listProjects;
export const getProject = handlers.getProject;
