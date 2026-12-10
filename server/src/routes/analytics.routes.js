import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { organizationParamsSchema } from '../schemas/project.schema.js';
import { getOrganizationSummary } from '../controllers/analytics.controller.js';

const router = Router({ mergeParams: true });
router.get('/summary', requireAuth, validateRequest({ params: organizationParamsSchema }), getOrganizationSummary);
export default router;
