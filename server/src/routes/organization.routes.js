import { Router } from 'express';
import { listMyOrganizations } from '../controllers/organization.controller.js';
import { requireAuth } from '../middleware/require-auth.js';

const router = Router();

router.get('/', requireAuth, listMyOrganizations);

export default router;
