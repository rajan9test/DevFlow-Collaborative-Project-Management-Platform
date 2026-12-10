import { prisma as defaultPrisma } from '../config/database.js';
import { AppError } from '../utils/app-error.js';
import { getJwtSecret, verifyJwt } from '../utils/jwt.js';

/**
 * Creates middleware that verifies Bearer JWT authentication and attaches the server-verified user.
 * @param {{ prisma?: import('@prisma/client').PrismaClient }} [deps]
 */
export function createAuthenticate({ prisma = defaultPrisma } = {}) {
  return async function authenticate(req, _res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (typeof authHeader !== 'string') {
        throw new AppError('Authentication required', 401);
      }

      const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
      if (!match) {
        throw new AppError('Invalid authorization header format', 401);
      }

      const token = match[1];
      const payload = verifyJwt(token, getJwtSecret());
      const userId = payload.sub ?? payload.userId;
      if (typeof userId !== 'string' || !userId.trim()) {
        throw new AppError('Invalid authentication token subject', 401);
      }

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          username: true
        }
      });

      if (!user) {
        throw new AppError('Authenticated user not found', 401);
      }

      req.user = {
        id: user.id,
        name: user.name,
        username: user.username,
        tokenOrganizationId: typeof payload.organizationId === 'string' ? payload.organizationId : null
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const authenticate = createAuthenticate();
