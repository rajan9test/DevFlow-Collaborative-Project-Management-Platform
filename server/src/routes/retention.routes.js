import { Router } from 'express';
import { createRetentionController } from '../controllers/retention.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { authorizeRoles, ORG_ROLES } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  createLegalHoldBodySchema,
  holdParamsSchema,
  listHoldsQuerySchema,
  listRunsQuerySchema,
  organizationParamsSchema,
  triggerRetentionRunBodySchema,
} from '../schemas/retention.schema.js';

/**
 * Builds the organization-scoped /api/v1/organizations/:organizationId/retention router.
 */
export function createRetentionRouter({
  authMiddleware = requireAuth,
  adminRoleMiddleware = authorizeRoles([ORG_ROLES.OWNER, ORG_ROLES.ADMIN]),
  controller = createRetentionController(),
} = {}) {
  const router = Router({ mergeParams: true });

  router.get(
    '/policy',
    authMiddleware,
    validateRequest({ params: organizationParamsSchema }),
    adminRoleMiddleware,
    controller.getPolicy
  );

  router.get(
    '/runs',
    authMiddleware,
    validateRequest({ params: organizationParamsSchema, query: listRunsQuerySchema }),
    adminRoleMiddleware,
    controller.listRuns
  );

  router.post(
    '/runs',
    authMiddleware,
    validateRequest({ params: organizationParamsSchema, body: triggerRetentionRunBodySchema }),
    adminRoleMiddleware,
    controller.triggerRun
  );

  router.get(
    '/holds',
    authMiddleware,
    validateRequest({ params: organizationParamsSchema, query: listHoldsQuerySchema }),
    adminRoleMiddleware,
    controller.listHolds
  );

  router.post(
    '/holds',
    authMiddleware,
    validateRequest({ params: organizationParamsSchema, body: createLegalHoldBodySchema }),
    adminRoleMiddleware,
    controller.createHold
  );

  router.post(
    '/holds/:holdId/release',
    authMiddleware,
    validateRequest({ params: holdParamsSchema }),
    adminRoleMiddleware,
    controller.releaseHold
  );

  return router;
}

export default createRetentionRouter();
