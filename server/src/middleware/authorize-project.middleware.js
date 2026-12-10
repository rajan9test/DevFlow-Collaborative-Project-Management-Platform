import { prisma } from '../config/database.js';

const unauthorized = (res) =>
  res.status(401).json({ success: false, message: 'Authentication required' });

const notFound = (res) =>
  res.status(404).json({ success: false, message: 'Project not found' });

/**
 * Restrict access to projects belonging to an organization the authenticated
 * user is a member of. Inaccessible projects deliberately return 404 to avoid
 * disclosing another tenant's project IDs.
 */
export function createAuthorizeProjectAccess({
  prismaClient = prisma,
  paramName = 'projectId',
} = {}) {
  return async function authorizeProjectAccess(req, res, next) {
    if (!req.user?.id) return unauthorized(res);

    const projectId = req.params?.[paramName];
    if (typeof projectId !== 'string' || projectId.trim().length === 0) {
      return notFound(res);
    }

    try {
      const project = await prismaClient.project.findFirst({
        where: {
          id: projectId,
          organization: {
            is: {
              memberships: {
                some: { userId: req.user.id },
              },
            },
          },
        },
        select: { id: true, organizationId: true },
      });

      if (!project) return notFound(res);

      req.project = project;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const authorizeProjectAccess = createAuthorizeProjectAccess();
