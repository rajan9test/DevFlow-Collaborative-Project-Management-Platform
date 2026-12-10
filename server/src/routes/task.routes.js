import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { getProjectTasks } from '../controllers/task.controller.js';

export const listTasksSchema = z.object({
  params: z.object({
    projectId: z.string().uuid('projectId must be a valid UUID')
  }).strict(),
  query: z.object({
    status: z.string().optional(),
    page: z.coerce.number().int().safe().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sortBy: z.enum(['createdAt', 'updatedAt', 'dueDate', 'priority', 'title', 'status']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc')
  }).strict().superRefine((query, context) => {
    if (!Number.isSafeInteger((query.page - 1) * query.limit)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['page'],
        message: 'page and limit produce an unsafe offset'
      });
    }
    if (query.status === undefined) return;
    const statuses = query.status.split(',').map((status) => status.trim());
    if (statuses.some((status) => !status)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'status values must be non-empty'
      });
    }
  }).transform((query) => ({
    ...query,
    statuses: query.status
      ? [...new Set(query.status.split(',').map((status) => status.trim()))]
      : []
  }))
});

const router = Router({ mergeParams: true });
router.get('/', authenticate, validate(listTasksSchema), getProjectTasks);

export default router;
