import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { taskImportController } from '../controllers/task-import.controller.js';
import { IMPORT_LIMITS } from '../services/task-import.service.js';

const paramsSchema = z.object({
  projectId: z.string().uuid('Project ID must be a valid UUID'),
});

const mappingSchema = z.record(z.string());
const importBodySchema = z.object({
  csvText: z
    .string()
    .min(1, 'File content is required')
    .max(
      IMPORT_LIMITS.maxCsvChars,
      `File content must be ${IMPORT_LIMITS.maxCsvChars.toLocaleString('en-US')} characters or fewer`
    ),
  mapping: mappingSchema.default({}),
}).strict();

const commitBodySchema = importBodySchema.extend({
  confirm: z.boolean().optional(),
  idempotencyKey: z.string().uuid(),
}).strict();

const router = Router();

router.post(
  '/projects/:projectId/imports/preview',
  requireAuth,
  validateRequest({ params: paramsSchema, body: importBodySchema }),
  taskImportController.preview
);

router.post(
  '/projects/:projectId/imports/commit',
  requireAuth,
  validateRequest({ params: paramsSchema, body: commitBodySchema }),
  taskImportController.commit
);

export default router;
