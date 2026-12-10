import { Router } from 'express';
import { z } from 'zod';
import {
  createOrganization,
  inviteTeammate,
  listMyOrganizations,
  listOrganizationMembersController,
  removeOrganizationMemberController,
} from '../controllers/organization.controller.js';
import { createUpdateMemberRole, updateMemberRole } from '../controllers/membership.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  memberRoleParamsSchema,
  updateMemberRoleBodySchema,
} from '../schemas/membership.schema.js';

const removeMemberParamsSchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID'),
  userId: z.string().uuid('userId must be a valid UUID'),
});

export function createOrganizationRouter({
  auth = requireAuth,
  validate = validateRequest,
  handler = updateMemberRole,
} = {}) {
  const router = Router();

  router.get('/', auth, listMyOrganizations);
  router.post(
    '/',
    auth,
    validate({ body: z.object({ name: z.string().trim().min(1).max(100) }).strict() }),
    createOrganization,
  );
  router.post(
    '/:organizationId/invitations',
    auth,
    validate({
      params: z.object({ organizationId: z.string().uuid() }),
      body: z.object({ email: z.string().trim().email().max(254) }).strict(),
    }),
    inviteTeammate,
  );

  router.get(
    '/:organizationId/members',
    auth,
    validate({ params: z.object({ organizationId: z.string().uuid() }) }),
    listOrganizationMembersController,
  );

  router.delete(
    '/:organizationId/members/:userId',
    auth,
    validate({ params: removeMemberParamsSchema }),
    removeOrganizationMemberController,
  );

  router.patch(
    '/:organizationId/members/:memberId/role',
    auth,
    validate({ params: memberRoleParamsSchema, body: updateMemberRoleBodySchema }),
    handler,
  );

  return router;
}

export default createOrganizationRouter();
