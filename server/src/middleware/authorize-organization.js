import { prisma as defaultPrisma } from '../config/database.js';
import { AppError } from '../utils/app-error.js';

/**
 * Creates middleware that verifies the authenticated user holds membership in :organizationId.
 * Rejects cross-tenant token claims and non-members with 403 Forbidden.
 * @param {{ prisma?: import('@prisma/client').PrismaClient }} [deps]
 */
export function createAuthorizeOrganizationMember({ prisma = defaultPrisma } = {}) {
  return async function authorizeOrganizationMember(req, _res, next) {
    try {
      if (!req.user?.id) {
        throw new AppError('Authentication required', 401);
      }

      const { organizationId } = req.params;
      if (!organizationId) {
        throw new AppError('Organization context is required', 400);
      }

      // If the JWT itself was scoped to a specific organization, prevent cross-org reuse.
      if (req.user.tokenOrganizationId && req.user.tokenOrganizationId !== organizationId) {
        throw new AppError('You do not have access to this organization', 403);
      }

      const membership = await prisma.membership.findUnique({
        where: {
          userId_organizationId: {
            userId: req.user.id,
            organizationId
          }
        },
        select: {
          id: true,
          organizationId: true,
          role: true
        }
      });

      if (!membership) {
        throw new AppError('You do not have access to this organization', 403);
      }

      req.organizationContext = {
        organizationId: membership.organizationId,
        membershipId: membership.id,
        role: membership.role
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const authorizeOrganizationMember = createAuthorizeOrganizationMember();
