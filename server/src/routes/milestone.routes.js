import { Router } from 'express';
import { createMilestoneController } from '../controllers/milestone.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  createMilestoneBodySchema,
  milestoneListQuerySchema,
  milestoneParamsSchema,
  milestoneProjectParamsSchema,
  updateMilestoneBodySchema,
} from '../schemas/milestone.schema.js';

export function createMilestoneRouter({ service, authenticate = requireAuth } = {}) {
  const router = Router({ mergeParams: true });
  const controller = createMilestoneController(service);

  router.get(
    '/',
    authenticate,
    validateRequest({ params: milestoneProjectParamsSchema, query: milestoneListQuerySchema }),
    controller.list
  );
  router.post(
    '/',
    authenticate,
    validateRequest({ params: milestoneProjectParamsSchema, body: createMilestoneBodySchema }),
    controller.create
  );
  router.get(
    '/:milestoneId',
    authenticate,
    validateRequest({ params: milestoneParamsSchema }),
    controller.get
  );
  router.patch(
    '/:milestoneId',
    authenticate,
    validateRequest({ params: milestoneParamsSchema, body: updateMilestoneBodySchema }),
    controller.update
  );
  router.delete(
    '/:milestoneId',
    authenticate,
    validateRequest({ params: milestoneParamsSchema }),
    controller.remove
  );

  return router;
}

export default createMilestoneRouter();
