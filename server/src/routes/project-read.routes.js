import { Router } from 'express';
import { z } from 'zod';
import { createProjectReadController } from '../controllers/project-read.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';

const projectParamsSchema = z.object({ projectId: z.string().uuid() }).strict();

export function createProjectReadRouter({
  service,
  authenticate = requireAuth,
} = {}) {
  const router = Router();
  const controller = createProjectReadController(service);

  router.get(
    '/:projectId',
    authenticate,
    validateRequest({ params: projectParamsSchema }),
    controller.get,
  );

  return router;
}

export default createProjectReadRouter();
