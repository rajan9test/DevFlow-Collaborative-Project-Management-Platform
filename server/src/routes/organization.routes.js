import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { removeMember } from '../controllers/organization.controller.js';

const router = Router();

// DELETE /api/organizations/:organizationId/members/:userId
router.delete(
  '/:organizationId/members/:userId',
  requireAuth,
  removeMember
);

export default router;