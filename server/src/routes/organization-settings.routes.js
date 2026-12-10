import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createOrganizationController } from '../controllers/organization.controller.js';
import { createOrganizationService } from '../services/organization.service.js';
import { organizationIdParamSchema, updateOrganizationSchema } from '../schemas/organization.schema.js';

export function createOrganizationSettingsRouter({ prisma } = {}) {
  const router = Router();
  const service = prisma ? createOrganizationService(prisma) : undefined;
  const controller = createOrganizationController(service);

  router.get(
    '/:organizationId',
    requireAuth,
    validateRequest({ params: organizationIdParamSchema }),
    controller.get,
  );

  router.patch(
    '/:organizationId',
    requireAuth,
    validateRequest({ params: organizationIdParamSchema, body: updateOrganizationSchema }),
    controller.update,
  );

  return router;
}

export default createOrganizationSettingsRouter();
