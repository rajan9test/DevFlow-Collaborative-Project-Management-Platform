import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { authorizeRoles, ORG_ROLES } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate-request.js';
import { getProject, listProjects } from '../controllers/project.controller.js';
import {
  organizationParamsSchema,
  projectListQuerySchema,
  projectParamsSchema,
} from '../schemas/project.schema.js';

const router = Router({ mergeParams: true });

// The current database membership is checked for every request; never trust an org claim.
router.use(requireAuth, authorizeRoles([ORG_ROLES.OWNER, ORG_ROLES.ADMIN, ORG_ROLES.MEMBER]));

router.get(
  '/',
  validateRequest({ params: organizationParamsSchema, query: projectListQuerySchema }),
  listProjects
);

router.get(
  '/:projectId',
  validateRequest({ params: projectParamsSchema }),
  getProject
);

export default router;
