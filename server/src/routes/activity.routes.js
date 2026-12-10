import express from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { getActivities } from '../controllers/activity.controller.js';

const router = express.Router();
router.get('/:projectId/activities', requireAuth, getActivities);
export default router;
