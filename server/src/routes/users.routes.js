import { Router } from 'express';
import { prisma as defaultPrisma } from '../config/database.js';
import { createRequireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { deactivateAccountSchema } from '../validators/users.validators.js';
import { createUsersController } from '../controllers/users.controller.js';

/**
 * Authentication uses the shared middleware (docs/architecture/authentication-contract.md),
 * built with the same database client as the controller so tests can inject one.
 */
export function createUserRouter({ db = defaultPrisma } = {}) {
  const router = Router();
  const requireAuth = createRequireAuth({ db });
  const controller = createUsersController({ db });

  router.post(
    '/me/deactivate',
    requireAuth,
    validateRequest({ body: deactivateAccountSchema }),
    controller.deactivateMe
  );

  return router;
}

export default createUserRouter();
