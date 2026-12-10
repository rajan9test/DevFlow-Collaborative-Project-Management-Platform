import { Router } from 'express';
import { listMyOrganizations, removeOrganizationMemberController } from '../controllers/organization.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { z } from 'zod';

const router = Router();

router.get('/', requireAuth, listMyOrganizations);

const removeMemberParamsSchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID'),
  userId: z.string().uuid('userId must be a valid UUID'),
});

router.delete(
  '/:organizationId/members/:userId',
  requireAuth,
  validateRequest({ params: removeMemberParamsSchema }),
  removeOrganizationMemberController,
);

export default router;
