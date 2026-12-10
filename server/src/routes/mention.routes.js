import { Router } from 'express';
import { prisma as defaultPrisma } from '../config/database.js';
import { createAuthenticate } from '../middleware/authenticate.js';
import { createAuthorizeOrganizationMember } from '../middleware/authorize-organization.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { createMentionService } from '../services/mention.service.js';
import { createMentionController } from '../controllers/mention.controller.js';
import { organizationParamSchema, parseMentionsBodySchema } from '../validators/mention.validator.js';

/**
 * Builds the organization-scoped mention router.
 * @param {{ prisma?: import('@prisma/client').PrismaClient }} [deps]
 */
export function createMentionRouter({ prisma = defaultPrisma } = {}) {
  const router = Router();
  const authenticate = createAuthenticate({ prisma });
  const authorizeOrganizationMember = createAuthorizeOrganizationMember({ prisma });
  const mentionService = createMentionService({ prisma });
  const { parseMentions } = createMentionController({ mentionService });

  router.post(
    '/:organizationId/mentions/parse',
    authenticate,
    validateParams(organizationParamSchema),
    authorizeOrganizationMember,
    validateBody(parseMentionsBodySchema),
    parseMentions
  );

  return router;
}

export default createMentionRouter();
