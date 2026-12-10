import { prisma as defaultPrisma } from '../config/database.js';

export const ORG_ROLES = Object.freeze({
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER',
});

const VALID_ROLES = new Set(Object.values(ORG_ROLES));

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Checks the authenticated user's current organization membership in the database.
 * Organization scope must come from a route parameter, never request body/query data
 * or a JWT organization claim. Mount requireAuth before this middleware.
 */
export function authorizeRoles(allowedRoles, { prisma = defaultPrisma } = {}) {
  const requestedRoles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  const roles = requestedRoles
    .filter((role) => typeof role === 'string')
    .map((role) => role.trim().toUpperCase());

  if (roles.length === 0 || roles.some((role) => !VALID_ROLES.has(role))) {
    throw new Error('authorizeRoles requires one or more valid roles: OWNER, ADMIN, MEMBER');
  }

  return async function roleGuard(req, _res, next) {
    const userId = req.user?.id;
    if (typeof userId !== 'string' || userId.trim().length === 0) {
      return next(httpError(401, 'Authentication required'));
    }

    const organizationId = req.params?.organizationId || req.params?.orgId;
    if (typeof organizationId !== 'string' || organizationId.trim().length === 0) {
      return next(httpError(400, 'Organization ID route parameter is required'));
    }

    try {
      // Never trust req.membership: fetch the current membership for this exact user/org pair.
      const membership = await prisma.membership.findUnique({
        where: {
          userId_organizationId: { userId, organizationId },
        },
        select: { id: true, userId: true, organizationId: true, role: true },
      });

      if (!membership) {
        return next(httpError(403, 'You are not a member of this organization'));
      }

      const role = String(membership.role || '').trim().toUpperCase();
      if (!roles.includes(role)) {
        return next(httpError(403, 'Insufficient organization role permissions'));
      }

      req.membership = { ...membership, role };
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
