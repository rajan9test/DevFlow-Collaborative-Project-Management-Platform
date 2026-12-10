
import { Router } from 'express';

import { requireAuth } from '../middleware/require-auth.js';

import {
  validateRequest,
} from '../middleware/validate-request.js';

import {
  exportParamsSchema,
  exportQuerySchema,
} from '../schemas/task-export.schema.js';

import {
  taskExportController,
} from '../controllers/task-export.controller.js';

const router = Router({ mergeParams: true });

router.get(
  '/export',
  requireAuth,
  validateRequest({
    params: exportParamsSchema,
    query: exportQuerySchema,
  }),
  taskExportController,
);

export default router;
