import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { authorizeRoles, ORG_ROLES } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createMentionController } from '../controllers/mention.controller.js';
import { createMentionService } from '../services/mention.service.js';
import { organizationParamSchema, parseMentionsBodySchema } from '../schemas/mention.schema.js';

export function createMentionRouter({ prisma } = {}) {
  const router = Router();
  const membershipGuard = authorizeRoles(
    [ORG_ROLES.OWNER, ORG_ROLES.ADMIN, ORG_ROLES.MEMBER],
    prisma ? { prisma } : undefined,
  );
  const service = prisma ? createMentionService({ prisma }) : undefined;
  const controller = createMentionController(service ? { service } : undefined);

  router.post(
    '/:organizationId/mentions/parse',
    requireAuth,
    validateRequest({ params: organizationParamSchema, body: parseMentionsBodySchema }),
    membershipGuard,
    controller,
  );

  return router;
}

export default createMentionRouter();
