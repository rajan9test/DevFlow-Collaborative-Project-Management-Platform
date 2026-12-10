import { Router } from 'express';
import { z } from 'zod';
import { getProjectTasks, patchTaskStatus } from '../controllers/task.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { TASK_STATUSES } from '../services/task.service.js';

const router = Router();
const id = z.string().uuid('Must be a valid UUID');

router.get('/projects/:projectId/tasks', requireAuth, validateRequest({
  params: z.object({ projectId: id }), query: z.object({ page: z.string().optional(), limit: z.string().optional() })
}), getProjectTasks);

router.patch('/tasks/:taskId/status', requireAuth, validateRequest({
  params: z.object({ taskId: id }), body: z.object({ status: z.enum(TASK_STATUSES) })
}), patchTaskStatus);

export default router;
