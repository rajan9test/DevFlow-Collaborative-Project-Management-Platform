import { Router } from 'express';
import { z } from 'zod';
import { getCurrentUser } from '../controllers/users.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';

const noFields = z.object({}).strict();

export function createUsersRouter(authenticate = requireAuth) {
  const router = Router();
  router.get(
    '/me',
    authenticate,
    validateRequest({ query: noFields, body: noFields.optional() }),
    getCurrentUser
  );
  return router;
}
