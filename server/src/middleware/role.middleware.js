import { prisma as defaultPrisma } from '../config/database.js';

export const ORG_ROLES = Object.freeze({
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER'
});

const VALID_ROLES = new Set(Object.values(ORG_ROLES));

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function extractOrganizationId(req) {
  return (
    req.params?.organizationId ||
    req.params?.orgId ||
    req.body?.organizationId ||
    req.query?.organizationId ||
    null
  );
}

export function authorizeRoles(allowedRoles, options = {}) {
  const rolesArray = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  const normalizedAllowed = rolesArray
    .filter((r) => typeof r === 'string')
    .map((r) => r.trim().toUpperCase());

  if (normalizedAllowed.length === 0 || normalizedAllowed.some((r) => !VALID_ROLES.has(r))) {
    throw new Error('authorizeRoles requires at least one valid role: OWNER, ADMIN, MEMBER');
  }

  const db = options.prisma || defaultPrisma;

  return async function roleGuard(req, _res, next) {
    try {
      const userId = req.user?.id || req.user?.userId;
      if (!userId) {
        return next(createHttpError(401, 'Authentication required'));
      }

      const organizationId = extractOrganizationId(req);
      if (!organizationId || typeof organizationId !== 'string') {
        return next(createHttpError(400, 'Organization ID is required'));
      }

      let membership = req.membership;
      if (!membership || membership.userId !== userId || membership.organizationId !== organizationId) {
        membership = await db.membership.findUnique({
          where: {
            userId_organizationId: {
              userId,
              organizationId
            }
          },
          select: {
            id: true,
            userId: true,
            organizationId: true,
            role: true
          }
        });
      }

      if (!membership) {
        return next(createHttpError(403, 'You are not a member of this organization'));
      }

      const userRole = String(membership.role || '').trim().toUpperCase();
      if (!normalizedAllowed.includes(userRole)) {
        return next(createHttpError(403, 'Insufficient role permissions'));
      }

      req.membership = {
        ...membership,
        role: userRole
      };

      return next();
    } catch (_err) {
      return next(createHttpError(500, 'Failed to verify role authorization'));
    }
  };
}