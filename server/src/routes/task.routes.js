import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { createDeleteTaskController } from '../controllers/task.controller.js';

const deleteTaskParamsSchema = z.object({
  taskId: z.string().uuid('taskId must be a valid UUID'),
  projectId: z.string().uuid('projectId must be a valid UUID').optional()
});

const deleteTaskQuerySchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID').optional()
});

const deleteTaskHeadersSchema = z
  .object({
    'x-organization-id': z.string().uuid('x-organization-id must be a valid UUID').optional()
  })
  .passthrough();

/**
 * Creates task routes. Supports passing a custom taskService for integration tests.
 */
export function createTaskRouter(taskService) {
  const router = Router({ mergeParams: true });
  const handleDelete = taskService
    ? createDeleteTaskController(taskService)
    : createDeleteTaskController();

  router.delete(
    '/:taskId',
    authenticate,
    validate({
      params: deleteTaskParamsSchema,
      query: deleteTaskQuerySchema,
      headers: deleteTaskHeadersSchema
    }),
    handleDelete
  );

  return router;
}

export default createTaskRouter();
